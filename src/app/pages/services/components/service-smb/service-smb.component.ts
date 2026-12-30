import { AsyncPipe } from '@angular/common';
import {
  Component, OnInit, ChangeDetectionStrategy, signal, inject, computed, effect, DestroyRef, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach, disabled, form, maxLength, required, validate,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallParams } from '@truenas/api-client';
import {
  TnCheckboxComponent, TnChipInputComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent,
  TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import {
  catchError, combineLatest, of, take, tap,
} from 'rxjs';
import { map } from 'rxjs/operators';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import { SmbEncryption, smbEncryptionLabels } from 'app/enums/smb-encryption.enum';
import { SmbMinProtocol, smbMinProtocolLabels } from 'app/enums/smb-min-protocol.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextServiceSmb } from 'app/helptext/services/components/service-smb';
import { smbSearchSpotlight } from 'app/interfaces/smb-config.interface';
import { SmbSharePurpose } from 'app/interfaces/smb-share.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import {
  advancedModeFooterAction, advancedModeSettingLabels, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';

interface BindIp {
  bindIp: string;
}

/**
 * The form's own value shape, which is deliberately NOT the `smb.update` payload: `bindip` is a
 * list of `{ bindIp }` rows and `spotlight_search` stands in for `search_protocols`
 * (both reshaped in {@link ServiceSmbComponent.handleSubmit}).
 */
interface SmbFormModel {
  netbiosname: string;
  netbiosalias: string[];
  workgroup: string;
  description: string;
  minimum_protocol: SmbMinProtocol;
  ntlmv1_auth: boolean;
  unixcharset: string;
  debug: boolean;
  syslog: boolean;
  localmaster: boolean;
  guest: string;
  filemask: string;
  dirmask: string;
  admin_group: string;
  bindip: BindIp[];
  encryption: SmbEncryption;
  spotlight_search: boolean;
  stateful_failover: boolean;
}

const defaultModel: SmbFormModel = {
  netbiosname: '',
  netbiosalias: [],
  workgroup: '',
  description: '',
  minimum_protocol: SmbMinProtocol.Smb2,
  ntlmv1_auth: false,
  unixcharset: '',
  debug: false,
  syslog: false,
  localmaster: false,
  guest: 'nobody',
  filemask: '',
  dirmask: '',
  admin_group: '',
  bindip: [],
  encryption: SmbEncryption.Default,
  spotlight_search: false,
  stateful_failover: false,
};

type SmbConfigUpdate = NonNullable<CallParams<WebUiApiDirectory, 'smb.update'>[0]>;

@Component({
  selector: 'ix-service-smb',
  templateUrl: './service-smb.component.html',
  styleUrls: ['./service-smb.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TnChipInputComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    IxFormComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceSmbComponent extends IxFormHostForm<boolean, SmbFormModel> implements OnInit {
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);
  private store$ = inject(Store);
  private destroyRef = inject(DestroyRef);
  private truesearchStatus = inject(TruesearchStatusService);

  protected hasIncompatibleShares = signal(false);

  private readonly model = signal<SmbFormModel>({ ...defaultModel });

  protected isSmb1Enabled = computed(() => this.model().minimum_protocol === SmbMinProtocol.Smb1);
  protected readonly minimumProtocolOptions = mapToOptions(smbMinProtocolLabels, this.translate);

  protected isHaLicensed = toSignal(this.store$.select(selectIsHaLicensed), { initialValue: false });

  private readonly hasTrueSearch = this.entitlements.entitled(EntitlementFeature.TrueSearch);

  // Entitlement alone by design (NAS-143012). Middleware validates `search_protocols` against
  // `truesearch.unavailable_reasons` (boot-pool placement + the TRUESEARCH entitlement) and never
  // against TrueNAS Connect, so SMB Spotlight needs no Connect check. The WebShare `search`
  // toggle does, because WebShare itself is a Connect feature — see service-webshare.
  protected isSpotlightEnabled = computed(() => Boolean(this.hasTrueSearch()));

  /** `=== false` so the licensing notice is not shown while entitlements are still loading. */
  protected shouldShowSpotlightNotice = computed(() => this.hasTrueSearch() === false);

  protected isStatefulFailoverEnabled = computed(() => {
    return this.isHaLicensed() && !this.hasIncompatibleShares() && !this.isSmb1Enabled();
  });

  /** Without the TRUESEARCH entitlement the Spotlight checkbox is unchecked as well as disabled. */
  constructor() {
    super();

    effect(() => {
      if (!this.isSpotlightEnabled() && untracked(() => this.model().spotlight_search)) {
        this.model.update((model) => ({ ...model, spotlight_search: false }));
      }
    });
  }

  protected readonly isAdvancedMode = signal(false);

  /**
   * Spotlight follows the TRUESEARCH entitlement; Stateful Failover needs an HA license, no
   * incompatible shares and SMB1 off. Both are disabled rather than hidden, and both are still sent:
   * the payload is built from the whole model, as it was from `getRawValue()`.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.netbiosname);
    maxLength(path.netbiosname, 15);
    validate(path.netbiosalias, ({ value }) => {
      return (value() ?? []).every((alias) => alias.length <= 15)
        ? undefined
        : { kind: 'aliasLength', message: this.translate.instant('Aliases must be 15 characters or less.') };
    });
    required(path.workgroup);
    required(path.minimum_protocol);
    maxLength(path.admin_group, 120);
    applyEach(path.bindip, (row) => required(row.bindIp));
    disabled(path.spotlight_search, { when: () => !this.isSpotlightEnabled() });
    disabled(path.stateful_failover, { when: () => !this.isStatefulFailoverEnabled() });
    this.serverErrors.apply(path);
  });

  readonly requiredRoles = [Role.SharingSmbWrite];

  /** The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode, {
    labels: advancedModeSettingLabels,
    // Keeps the `data-test` value the in-body toggle shipped with, so integration selectors
    // targeting this form don't break on the move into the panel footer.
    testId: 'toggle-advanced-settings',
  });

  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  readonly helptext = helptextServiceSmb;
  readonly tooltips = {
    netbiosname: helptextServiceSmb.netbiosnameTooltip,
    netbiosalias: helptextServiceSmb.netbiosaliasTooltip,
    workgroup: helptextServiceSmb.workgroupTooltip,
    description: helptextServiceSmb.descriptionTooltip,
    minimum_protocol: helptextServiceSmb.minimumProtocolTooltip,
    ntlmv1_auth: helptextServiceSmb.ntlmv1AuthTooltip,
    unixcharset: helptextServiceSmb.unixcharsetTooltip,
    debug: helptextServiceSmb.debugTooltip,
    syslog: helptextServiceSmb.syslogTooltip,
    localmaster: helptextServiceSmb.localmasterTooltip,
    guest: helptextServiceSmb.guestTooltip,
    filemask: helptextServiceSmb.filemaskTooltip,
    dirmask: helptextServiceSmb.dirmaskTooltip,
    admin_group: helptextServiceSmb.adminGroupTooltip,
    bindip: helptextServiceSmb.bindipTooltip,
    spotlight_search: helptextServiceSmb.spotlightSearchTooltip,
    stateful_failover: helptextServiceSmb.statefulFailoverTooltip,
  };

  readonly unixCharsetOptions$ = this.api.call('smb.unixcharset_choices').pipe(choicesToOptions());

  /**
   * The addresses the saved config binds to, captured by the gated `smb.config` load. Folded into
   * the choice list below because `smb.bindip_choices` only offers addresses the system currently
   * has: one the config still binds to but that has since gone away would otherwise be missing from
   * the options and silently dropped from the select.
   */
  private readonly configuredBindIps = signal<string[]>([]);

  private readonly availableBindIps = toSignal(
    this.api.call('smb.bindip_choices').pipe(
      choicesToOptions(),
      map((options) => options.map((option) => `${option.value}`)),
      // Fails soft, like the other choice streams: `toSignal` latches an error and re-throws it on
      // every read, and this one is read from `bindIpAddressOptions()` during template evaluation —
      // so an uncaught failure would take down the whole form render instead of emptying one
      // select. The configured addresses still reach the options through `configuredBindIps`.
      catchError(() => of([] as string[])),
    ),
    { initialValue: [] as string[] },
  );

  protected readonly bindIpAddressOptions = computed(() => {
    return [...new Set([...this.configuredBindIps(), ...this.availableBindIps()])]
      .map((value) => ({ label: value, value }));
  });

  readonly encryptionOptions = mapToOptions(smbEncryptionLabels, this.translate);

  ngOnInit(): void {
    this.api.query('sharing.smb.query').pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (shares) => {
        // Typed by the wire's literals, so a regenerated directory that renames either one fails to compile
        // rather than quietly never matching.
        const incompatiblePurposes: WebUiQueryEntity<'sharing.smb.query'>['purpose'][] = [
          SmbSharePurpose.MultiProtocolShare,
          SmbSharePurpose.LegacyShare,
        ];
        const hasIncompatible = shares.some((share) => incompatiblePurposes.includes(share.purpose));
        this.hasIncompatibleShares.set(hasIncompatible);
      },
    });

    // Waits for a real entitlement answer so a server-side-enabled Spotlight is never dropped
    // merely because `smb.config` resolved before entitlements did.
    this.loadFormConfig(combineLatest([
      this.api.call('smb.config'),
      this.entitlements.entitled$(EntitlementFeature.TrueSearch).pipe(take(1)),
    ]), ([config, hasTrueSearch]) => {
      const searchProtocolEnabled = Boolean(config.search_protocols?.includes(smbSearchSpotlight));
      // `smb.config` spells these as the wire literals; the controls hold the UI's enums of the same values.
      const minimumProtocol = config.minimum_protocol as SmbMinProtocol;
      // Set whole from the config, so `loadFormConfig` can replay it on retry without duplicating rows.
      this.configuredBindIps.set(config.bindip);
      this.model.set(patchModelValue({ ...defaultModel }, {
        ...config,
        minimum_protocol: minimumProtocol,
        encryption: config.encryption as SmbEncryption,
        // A stale `true` must not be restored (and later submitted) without the entitlement.
        spotlight_search: searchProtocolEnabled && hasTrueSearch,
        bindip: config.bindip.map((ip) => ({ bindIp: ip })),
      }));
    });
  }

  addBindIp(): void {
    this.model.update((model) => ({ ...model, bindip: [...model.bindip, { bindIp: '' }] }));
  }

  removeBindIp(index: number): void {
    this.model.update((model) => ({ ...model, bindip: model.bindip.filter((_, i) => i !== index) }));
  }


  // Built from `allValues` (the whole model), not `changedValues`, so the disabled fields —
  // `spotlight_search` / `stateful_failover` — still reach the API.
  protected handleSubmit = ({ allValues }: FormSubmitEvent<SmbFormModel>): SubmitResult => {
    const { spotlight_search: spotlightSearch, bindip, ...formValues } = allValues;
    const values: SmbConfigUpdate = {
      ...formValues,
      // Picked from `smb.unixcharset_choices`, so always one of the names middleware accepts.
      unixcharset: formValues.unixcharset as SmbConfigUpdate['unixcharset'],
      search_protocols: spotlightSearch ? [smbSearchSpotlight] : [],
      bindip: bindip.map((value) => value.bindIp),
    };

    return {
      request$: this.api.call('smb.update', [values]).pipe(
        // The badges on the Shares dashboard hide or show with the search setting.
        tap(() => this.truesearchStatus.reloadSettings()),
      ),
      successMessage: this.translate.instant(serviceConfigSavedMessage),
    };
  };
}
