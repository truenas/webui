import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, signal, inject, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, maxLength, required,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioComponent,
  TnRadioGroupComponent,
} from '@truenas/ui-components';
import { forkJoin, Observable, of } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { IpmiChassisIdentifyState, IpmiIpAddressSource } from 'app/enums/ipmi.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { Role } from 'app/enums/role.enum';
import { helptextIpmi } from 'app/helptext/network/ipmi/ipmi';
import { Ipmi, IpmiQueryParams, IpmiUpdate, toIpmiChannels, toIpmiUpdateArgs } from 'app/interfaces/ipmi.interface';
import { RadioOption } from 'app/interfaces/option.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import {
  SidePanelFooterMenu,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { RedirectService } from 'app/services/redirect.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { AppState } from 'app/store';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';

interface IpmiFormModel {
  apply_remote: boolean;
  dhcp: boolean;
  ipaddress: string;
  gateway: string;
  netmask: string;
  vlan_id_enable: boolean;
  vlan_id: number | null;
  password: string;
}

@Component({
  selector: 'ix-ipmi-form',
  templateUrl: './ipmi-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class IpmiFormComponent extends IxFormHostForm<boolean, IpmiFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private redirect = inject(RedirectService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private snackbar = inject(SnackbarService);
  private systemGeneralService = inject(SystemGeneralService);
  private store$ = inject<Store<AppState>>(Store);
  private destroyRef = inject(DestroyRef);

  /** IPMI channel id to edit, supplied by the `<tn-side-panel>` host (`FormSidePanelService.open`). */
  readonly editIpmiId = input<number | undefined>(undefined);

  readonly requiredRoles = [Role.IpmiWrite];
  protected readonly InputType = InputType;

  protected readonly remoteControllerOptions = signal<RadioOption[] | null>(null);

  protected isFlashing = signal(false);
  protected isFlashingLoading = signal(false);

  queryParams: IpmiQueryParams | undefined;
  protected ipmiId: number | undefined;

  readonly helptext = helptextIpmi;

  private readonly model = signal<IpmiFormModel>({
    apply_remote: false,
    dhcp: false,
    ipaddress: '',
    gateway: '',
    netmask: '',
    vlan_id_enable: false,
    vlan_id: null,
    password: '',
  });

  protected readonly vlanEnabled = computed(() => this.model().vlan_id_enable);

  /** DHCP disables the static address fields, which leaves them out of the payload. */
  protected readonly form = form(this.model, (path) => {
    for (const addressField of [path.ipaddress, path.gateway, path.netmask]) {
      disabled(addressField, { when: ({ valueOf }) => valueOf(path.dhcp) });
      validateIpAddress(addressField, { version: 4 });
    }
    hidden(path.vlan_id, { when: () => !this.vlanEnabled() });
    required(path.vlan_id);
    maxLength(path.password, 20, { message: this.translate.instant(helptextIpmi.passwordLengthError) });
    this.serverErrors.apply(path);
  });

  private readonly managementIp = computed(() => this.model().ipaddress);
  private readonly isManageButtonDisabled = computed(() => {
    const ipAddress = this.managementIp();
    return !ipAddress || ipAddress === '0.0.0.0' || this.form.ipaddress().invalid();
  });

  /** Secondary actions rendered in the side-panel footer's overflow (three-dots) menu. */
  readonly footerMenu = computed<SidePanelFooterMenu>(() => ({
    label: T('IPMI Actions'),
    testId: 'ipmi-actions',
    items: [
      {
        label: T('Manage'),
        testId: 'manage-ipmi',
        disabled: () => this.isManageButtonDisabled() || this.isBusy(),
        onClick: () => this.openManageWindow(),
      },
      {
        label: this.isFlashing() ? T('Stop Flashing') : T('Flash Identify Light'),
        testId: 'toggle-identify-light',
        requiredRoles: this.requiredRoles,
        icon: 'lightbulb-on-outline',
        iconLibrary: 'mdi',
        disabled: () => this.isFlashingLoading(),
        onClick: () => this.toggleFlashing(),
      },
    ],
  }));

  ngOnInit(): void {
    this.ipmiId = this.editIpmiId();
    this.loadFormData();

    if (this.ipmiId) {
      this.setIdIpmi();
    }
  }

  private setIdIpmi(): void {
    this.queryParams = [{
      'query-filters': [['id', '=', this.ipmiId]],
    }];
  }

  toggleFlashing(): void {
    const applyRemote = this.model().apply_remote;

    this.isFlashingLoading.set(true);
    this.api.call('ipmi.chassis.identify', [{
      verb: this.isFlashing() ? OnOff.Off : OnOff.On,
      ...(applyRemote && { apply_remote: true }),
    }])
      .pipe(this.errorHandler.withErrorHandler(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.snackbar.success(
            this.isFlashing()
              ? this.translate.instant('Identify light is now off.')
              : this.translate.instant('Identify light is now flashing.'),
          );
          this.isFlashing.set(!this.isFlashing());
          this.isFlashingLoading.set(false);
        },
        error: () => {
          this.isFlashingLoading.set(false);
        },
      });
  }

  openManageWindow(): void {
    this.redirect.openWindow(`https://${this.managementIp()}`);
  }

  private loadFormData(): void {
    this.loadFormConfig(
      forkJoin([
        this.api.call('ipmi.lan.query', this.queryParams).pipe(map(toIpmiChannels)),
        this.loadFlashingStatus(),
      ]).pipe(
        // Failover data decides whether the remote-controller selector exists at all, so it is part
        // of the load rather than a follow-up: the record is carried past it to the patch below.
        switchMap(([ipmiData]) => this.loadFailoverData().pipe(map(() => ipmiData[0]))),
      ),
      (ipmi) => this.setFormValues(ipmi),
    );
  }

  private createControllerOptions(node: string): void {
    const currentControllerLabel = (node === 'A') ? '1' : '2';
    const failoverControllerLabel = (node === 'A') ? '2' : '1';
    this.remoteControllerOptions.set([
      {
        label: this.translate.instant('Active: TrueNAS Controller {id}', { id: currentControllerLabel }),
        value: false,
      },
      {
        label: this.translate.instant('Standby: TrueNAS Controller {id}', { id: failoverControllerLabel }),
        value: true,
      },
    ]);
  }

  private setFormValues(ipmi: Ipmi): void {
    this.model.update((model) => ({
      ...model,
      dhcp: ipmi.ip_address_source === IpmiIpAddressSource.UseDhcp,
      ipaddress: ipmi.ip_address || '',
      netmask: ipmi.subnet_mask || '',
      gateway: ipmi.default_gateway_ip_address || '',
      vlan_id: ipmi.vlan_id || null,
      vlan_id_enable: Boolean(ipmi.vlan_id_enable),
    }));
  }

  /** Unticking Enable VLAN clears VLAN ID, so ticking it again starts from an empty field. */
  protected onVlanToggled(isEnabled: boolean): void {
    if (!isEnabled) {
      this.form.vlan_id().value.set(null);
    }
  }

  /** The radio group's `change` output is untyped; its values are the booleans of the controller options. */
  protected onRemoteControllerChanged(value: unknown): void {
    const isUsingRemote = value === true;
    let queryParams = this.queryParams;
    if (queryParams?.length && isUsingRemote) {
      queryParams = [{
        ...queryParams[0],
        'ipmi-options': { 'query-remote': isUsingRemote },
      }];
    }

    const chassisInfoParams = isUsingRemote ? { 'query-remote': true } : {};

    // Re-entrant by design: switching controllers replaces whatever the last load was, and
    // routes the swap through the same loading/failure gating as the initial one.
    this.loadFormConfig(
      forkJoin([
        this.api.call('ipmi.lan.query', queryParams).pipe(map(toIpmiChannels)),
        this.api.call('ipmi.chassis.info', [chassisInfoParams]),
      ]),
      ([dataIpmi, chassisInfo]) => {
        this.setFormValues(dataIpmi[0]);
        this.isFlashing.set(chassisInfo.chassis_identify_state !== IpmiChassisIdentifyState.Off);
      },
    );
  }

  protected handleSubmit = (): SubmitResult => {
    const values = activeValue(this.form);
    const updateParams: IpmiUpdate = {
      dhcp: values.dhcp,
      gateway: values.gateway,
      ipaddress: values.ipaddress,
      netmask: values.netmask,
      vlan: values.vlan_id_enable ? values.vlan_id : null,
      password: values.password,
      apply_remote: values.apply_remote,
    };

    if (!updateParams.apply_remote) {
      delete updateParams.apply_remote;
    }
    if (!updateParams.password) {
      delete updateParams.password;
    }

    return {
      request$: this.api.call('ipmi.lan.update', [this.ipmiId, toIpmiUpdateArgs(updateParams)]),
      successMessage: this.translate.instant('Successfully saved IPMI settings.'),
    };
  };

  private loadFlashingStatus(): Observable<unknown> {
    return this.api.call('ipmi.chassis.info').pipe(
      tap((ipmiStatus) => {
        this.isFlashing.set(ipmiStatus.chassis_identify_state !== IpmiChassisIdentifyState.Off);
      }),
      takeUntilDestroyed(this.destroyRef),
    );
  }

  /** The `HA` entitlement alone decides HA; product type must not pre-gate it. */
  private loadFailoverData(): Observable<unknown> {
    return this.store$.select(selectIsHaLicensed).pipe(
      switchMap((isHaLicensed) => {
        if (!isHaLicensed) {
          return of(null);
        }

        return this.api.call('failover.node').pipe(
          tap((node) => this.createControllerOptions(node)),
        );
      }),
    );
  }
}
