import {
  ChangeDetectionStrategy, Component, OnInit, inject, computed, effect, signal, untracked,
} from '@angular/core';
import { disabled, form } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent, TnSelectOption,
} from '@truenas/ui-components';
import { combineLatest, take, tap } from 'rxjs';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { WebSharePasskey, webSharePasskeyLabels } from 'app/enums/webshare-passkey.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextServiceWebshare } from 'app/helptext/services/components/service-webshare';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { EntitlementsService } from 'app/services/entitlements.service';

/** The form's own value shape rather than the `webshare.update` payload, which `search` can drift from. */
interface WebShareFormModel {
  search: boolean;
  passkey: WebSharePasskey;
  mcp_enabled: boolean;
  mcp_allowed_groups: string[];
  mcp_allow_write: boolean;
}

const defaultModel: WebShareFormModel = {
  search: false,
  passkey: WebSharePasskey.Disabled,
  mcp_enabled: false,
  mcp_allowed_groups: [],
  mcp_allow_write: false,
};

/** Grants Webshare access on its own, so it is always a valid MCP group. */
const webshareGroup = 'truenas_webshare';

@Component({
  selector: 'ix-service-webshare',
  templateUrl: './service-webshare.component.html',
  styleUrls: ['./service-webshare.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceWebshareComponent extends IxFormHostForm<boolean, WebShareFormModel> implements OnInit {
  readonly requiredRoles = [Role.SharingWebshareWrite, Role.SharingWrite];

  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private truenasConnectService = inject(TruenasConnectService);
  private entitlements = inject(EntitlementsService);
  private serverErrors = inject(SignalFormErrors);
  private truesearchStatus = inject(TruesearchStatusService);

  private readonly model = signal<WebShareFormModel>({ ...defaultModel });

  readonly helptext = helptextServiceWebshare;
  readonly passkeyOptions = mapToOptions(webSharePasskeyLabels, this.translate);

  /**
   * Middleware only accepts MCP groups that also grant Webshare access: `truenas_webshare` or one of
   * the Directory Service login `groups`. Those are fixed while this form is open, so only valid
   * choices are offered. Saved MCP groups are kept as options too, so they still display.
   */
  protected readonly mcpGroupOptions = signal<TnSelectOption<string>[]>(this.toGroupOptions([webshareGroup]));

  protected readonly isMcpEnabled = computed(() => this.model().mcp_enabled);

  /**
   * With no Directory Service login groups, `truenas_webshare` is the only valid MCP group, so the
   * picker would offer a single choice. It is hidden then, and enabling MCP prefills that group.
   */
  protected readonly hasMcpGroupChoice = computed(() => this.mcpGroupOptions().length > 1);

  /**
   * TrueSearch depends on TrueNAS Connect, so it can only be enabled while Connect is
   * configured. Backed by the shared `tn_connect.config` signal, this reacts immediately
   * when Connect is disabled without requiring a page refresh.
   */
  protected readonly isTruenasConnectConfigured = computed(
    () => this.truenasConnectService.config()?.status === TruenasConnectStatus.Configured,
  );

  /**
   * A Connect connection is not a substitute for the entitlement: the two are separate
   * conditions and WebShare search needs both, because WebShare itself runs through Connect.
   * (SMB Spotlight, by contrast, needs only the entitlement — see service-smb.) Reads
   * `undefined` until entitlements load, which
   * leaves the control locked rather than briefly offering a feature that may be denied.
   */
  protected readonly isTrueSearchEntitled = this.entitlements.entitled(EntitlementFeature.TrueSearch);

  protected readonly canUseTrueSearch = computed(
    () => Boolean(this.isTrueSearchEntitled()) && this.isTruenasConnectConfigured(),
  );

  /**
   * The MCP settings stay in the payload (`allValues`) while MCP is off, so saving does not wipe them;
   * disabling them only keeps the required group list from blocking a save that does not enable MCP.
   */
  protected readonly form = form(this.model, (path) => {
    disabled(path.search, { when: () => !this.canUseTrueSearch() });
    disabled(path.mcp_allowed_groups, { when: () => !this.isMcpEnabled() });
    requiredList(path.mcp_allowed_groups);
    disabled(path.mcp_allow_write, { when: () => !this.isMcpEnabled() });
    this.serverErrors.apply(path);
  });

  /**
   * Names the condition that is actually missing. Checked against `false` rather than
   * falsiness so the licensing hint is not shown while entitlements are still loading.
   */
  protected readonly trueSearchHint = computed(() => {
    if (this.isTrueSearchEntitled() === false) {
      return T('TrueSearch is not included in this system\'s license.');
    }
    if (!this.isTruenasConnectConfigured()) {
      return T('TrueSearch requires TrueNAS Connect to be configured.');
    }
    return '';
  });

  constructor() {
    super();
    // The schema locks the TrueSearch toggle while it is not both entitled and Connect-configured;
    // this also forces it off then, so it cannot be submitted as `true`.
    effect(() => {
      if (!this.canUseTrueSearch()) {
        untracked(() => this.model.update((model) => ({ ...model, search: false })));
      }
    });

    // Enabling MCP with no group picked prefills `truenas_webshare`. Keyed on the flag alone, so it
    // fires when MCP is switched on, not whenever the group list empties while it is on.
    effect(() => {
      if (this.isMcpEnabled()) {
        untracked(() => this.prefillMcpGroup());
      }
    });
  }

  ngOnInit(): void {
    // Waits for a real entitlement answer, as service-smb does: `webshare.config` can resolve
    // before entitlements do, and `loadFormConfig` patches only once, so a server-enabled
    // TrueSearch would otherwise be patched off and submitted as `false` on the next save.
    this.loadFormConfig(combineLatest([
      this.api.call('webshare.config'),
      this.entitlements.entitled$(EntitlementFeature.TrueSearch).pipe(take(1)),
    ]), ([config, isEntitled]) => {
      this.mcpGroupOptions.set(this.toGroupOptions([webshareGroup, ...config.groups, ...config.mcp_allowed_groups]));
      this.model.set(patchModelValue({ ...defaultModel }, {
        // The guard effect may already have locked the toggle off. Gate the loaded value too,
        // otherwise a stale `search: true` would be restored while unavailable and then submitted.
        search: config.search && isEntitled && this.isTruenasConnectConfigured(),
        // `webshare.config` spells it as the wire literal; the model holds the UI's enum of the same values.
        passkey: config.passkey as WebSharePasskey,
        mcp_enabled: config.mcp_enabled,
        mcp_allowed_groups: config.mcp_allowed_groups,
        mcp_allow_write: config.mcp_allow_write,
      }));
      // Now rather than from the effect, so a prefill lands before the form takes its baseline.
      if (config.mcp_enabled) {
        this.prefillMcpGroup();
      }
    });
  }

  // `allValues` is the whole model, disabled fields included, so `search` still reaches the API (as
  // false) while the TrueNAS Connect guard locks it.
  protected handleSubmit = ({ allValues }: FormSubmitEvent<WebShareFormModel>): SubmitResult => ({
    request$: this.api.call('webshare.update', [allValues]).pipe(
      // The badges on the Shares dashboard hide or show with the search setting.
      tap(() => this.truesearchStatus.reloadSettings()),
    ),
    successMessage: this.translate.instant(serviceConfigSavedMessage),
  });

  private prefillMcpGroup(): void {
    if (!this.model().mcp_allowed_groups.length) {
      this.model.update((model) => ({ ...model, mcp_allowed_groups: [webshareGroup] }));
    }
  }

  private toGroupOptions(groups: string[]): TnSelectOption<string>[] {
    return [...new Set(groups)].map((group) => ({ label: group, value: group }));
  }
}
