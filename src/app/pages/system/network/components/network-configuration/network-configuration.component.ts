import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { disabled, form, hidden, required } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnChipInputComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnRadioComponent, TnRadioGroupComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { map } from 'rxjs';
import { NetworkActivityType } from 'app/enums/network-activity-type.enum';
import { Role } from 'app/enums/role.enum';
import { arrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextNetworkConfiguration } from 'app/helptext/network/configuration/configuration';
import {
  NetworkConfiguration, NetworkConfigurationActivity, toNetworkConfiguration,
} from 'app/interfaces/network-configuration.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppState } from 'app/store';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { systemInfoUpdated } from 'app/store/system-info/system-info.actions';

/**
 * Additional options available in UI.
 */
enum SpecificActivityType {
  AllowSpecific = 'ALLOW_SPECIFIC',
  DenySpecific = 'DENY_SPECIFIC',
}

// eslint-disable-next-line @typescript-eslint/naming-convention
export const UiNetworkActivityType = { ...NetworkActivityType, ...SpecificActivityType };
export type UiNetworkActivityType = NetworkActivityType | SpecificActivityType;

interface NetworkConfigurationFormModel {
  hostname: string;
  hostname_b: string | null;
  hostname_virtual: string | null;
  inherit_dhcp: boolean;
  domain: string;
  domains: string[];
  netbios: boolean;
  mdns: boolean;
  wsd: boolean;
  nameserver1: string;
  nameserver2: string;
  nameserver3: string;
  ipv4gateway: string;
  ipv6gateway: string;
  outbound_network_activity: UiNetworkActivityType;
  outbound_network_value: string[];
  httpproxy: string;
  hosts: string[];
}

@Component({
  selector: 'ix-network-configuration',
  templateUrl: './network-configuration.component.html',
  styleUrls: ['./network-configuration.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnChipInputComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class NetworkConfigurationComponent extends IxFormHostForm<boolean, NetworkConfigurationFormModel>
  implements OnInit {
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.NetworkGeneralWrite];
  protected readonly helptext = helptextNetworkConfiguration;

  // The `HA` entitlement alone decides the controller hostnames. Product type used to wrap this check, which
  // is redundant — an HA licence implies HA — and wrong now that product type follows hardware: an HA pair
  // on non-appliance hardware would never reach the inner check.
  protected readonly isHaLicensed = toSignal(this.store$.select(selectIsHaLicensed), { initialValue: false });

  private readonly model = signal<NetworkConfigurationFormModel>({
    hostname: '',
    hostname_b: null,
    hostname_virtual: null,
    inherit_dhcp: false,
    domain: '',
    domains: [],
    netbios: false,
    mdns: false,
    wsd: false,
    nameserver1: '',
    nameserver2: '',
    nameserver3: '',
    ipv4gateway: '',
    ipv6gateway: '',
    outbound_network_activity: UiNetworkActivityType.Deny,
    outbound_network_value: [],
    httpproxy: '',
    hosts: [],
  });

  protected readonly isSpecificActivity = computed(() => {
    return ![NetworkActivityType.Allow, NetworkActivityType.Deny].includes(
      this.model().outbound_network_activity as NetworkActivityType,
    );
  });

  /**
   * Without an HA licence the controller hostnames are hidden, which keeps them out of the payload: middleware
   * only reports them on HA-capable systems.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.hostname);
    hidden(path.hostname_b, { when: () => !this.isHaLicensed() });
    hidden(path.hostname_virtual, { when: () => !this.isHaLicensed() });
    disabled(path.domain, { when: ({ valueOf }) => valueOf(path.inherit_dhcp) });
    validateIpAddress(path.ipv4gateway, { version: 4 });
    validateIpAddress(path.ipv6gateway, { version: 6 });
    hidden(path.outbound_network_value, { when: () => !this.isSpecificActivity() });
    this.serverErrors.apply(path);
  });

  // tn-radio has no per-option tooltip, so the per-option help is combined into a single
  // field-level tooltip. Kept as plain text (the form-field pipes this string into both the
  // tooltip's innerHTML AND the trigger's aria-label, so markup would leak to screen readers);
  // the tooltip's `white-space: pre-line` renders the blank-line separators. Pre-translated for
  // the same reason the labels below are.
  protected readonly outboundActivityTooltip = [
    helptextNetworkConfiguration.outboundNetworkActivity.allow,
    helptextNetworkConfiguration.outboundNetworkActivity.deny,
    helptextNetworkConfiguration.outboundNetworkActivity.allowSpecific,
    {
      label: helptextNetworkConfiguration.outboundNetworkActivity.denySpecific.placeholder,
      tooltip: helptextNetworkConfiguration.outboundNetworkActivity.denySpecific.tooltip,
    },
  ].map(({ label, tooltip }) => `${this.translate.instant(label)}: ${this.translate.instant(tooltip)}`)
    .join('\n\n');

  // Mismatch between enum and label is expected.
  // We will send empty list of services when Allow All or Deny All is selected.
  // I.e. selecting 'Allow All' will send Deny [], effectively allowing all services.
  // Labels are pre-translated because tn-radio does not translate its [label] input.
  protected readonly outboundActivityOptions = [
    {
      label: this.translate.instant(helptextNetworkConfiguration.outboundNetworkActivity.allow.label),
      value: UiNetworkActivityType.Deny,
    },
    {
      label: this.translate.instant(helptextNetworkConfiguration.outboundNetworkActivity.deny.label),
      value: UiNetworkActivityType.Allow,
    },
    {
      label: this.translate.instant(helptextNetworkConfiguration.outboundNetworkActivity.allowSpecific.label),
      value: UiNetworkActivityType.AllowSpecific,
    },
    {
      label: this.translate.instant(helptextNetworkConfiguration.outboundNetworkActivity.denySpecific.placeholder),
      value: UiNetworkActivityType.DenySpecific,
    },
  ];

  protected readonly outboundServiceOptions = toSignal(
    this.api.call('network.configuration.activity_choices').pipe(arrayToOptions()),
    { initialValue: [] },
  );

  ngOnInit(): void {
    this.loadFormConfig(
      this.api.call('network.configuration.config').pipe(map(toNetworkConfiguration)),
      (config: NetworkConfiguration) => this.model.set(this.configToModel(config)),
    );
  }

  private configToModel(config: NetworkConfiguration): NetworkConfigurationFormModel {
    let outboundActivity: UiNetworkActivityType = UiNetworkActivityType.Allow;
    let outboundValue: string[] = [];
    if (config.activity) {
      if (config.activity.activities.length === 0) {
        outboundActivity = config.activity.type;
      } else {
        outboundActivity = config.activity.type === NetworkActivityType.Allow
          ? UiNetworkActivityType.AllowSpecific
          : UiNetworkActivityType.DenySpecific;
        outboundValue = config.activity.activities;
      }
    }

    return {
      hostname: config.hostname,
      hostname_b: config.hostname_b ?? null,
      hostname_virtual: config.hostname_virtual ?? null,
      inherit_dhcp: config.domain === '',
      domain: config.domain,
      domains: config.domains,
      nameserver1: config.nameserver1 || config.state.nameserver1,
      nameserver2: config.nameserver2 || config.state.nameserver2,
      nameserver3: config.nameserver3 || config.state.nameserver3,
      ipv4gateway: config.ipv4gateway || config.state.ipv4gateway,
      ipv6gateway: config.ipv6gateway || config.state.ipv6gateway,
      outbound_network_activity: outboundActivity,
      outbound_network_value: outboundValue,
      httpproxy: config.httpproxy,
      hosts: config.hosts,
      netbios: config.service_announcement.netbios,
      mdns: config.service_announcement.mdns,
      wsd: config.service_announcement.wsd,
    };
  }

  protected handleSubmit = (): SubmitResult => {
    const {
      netbios, mdns, wsd, inherit_dhcp: inheritDhcp,
      outbound_network_activity: outboundActivity, outbound_network_value: outboundValue,
      ...values
    } = activeValue(this.form);

    let activity: NetworkConfigurationActivity;
    if (outboundActivity === UiNetworkActivityType.Allow || outboundActivity === UiNetworkActivityType.Deny) {
      activity = { type: outboundActivity, activities: [] };
    } else {
      activity = {
        type: outboundActivity === SpecificActivityType.AllowSpecific
          ? NetworkActivityType.Allow
          : NetworkActivityType.Deny,
        activities: outboundValue,
      };
    }

    const params = {
      ...values,
      // Disabled while it is inherited, and then sent empty.
      ...(inheritDhcp ? { domain: '' } : {}),
      activity,
      service_announcement: {
        netbios: netbios as false,
        mdns: mdns as true,
        wsd: wsd as true,
      },
    };

    return {
      request$: this.api.call('network.configuration.update', [params]),
      successMessage: this.translate.instant('Network settings updated.'),
      onSuccess: () => this.store$.dispatch(systemInfoUpdated()),
    };
  };
}
