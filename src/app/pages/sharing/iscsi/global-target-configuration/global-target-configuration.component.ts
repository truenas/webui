import {
  ChangeDetectionStrategy, Component, OnInit, signal, inject, DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, required, validate,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnChipInputComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { RdmaProtocolName, ServiceName } from 'app/enums/service-name.enum';
import { helptextIscsi } from 'app/helptext/sharing';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { LicensedFeatureComponent } from 'app/modules/forms/licensed-feature/licensed-feature.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppState } from 'app/store';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

interface GlobalTargetConfigurationModel {
  basename: string;
  isns_servers: string[];
  pool_avail_threshold: number | null;
  listen_port: number | null;
  alua: boolean;
  iser: boolean;
}

const basenamePattern = /^[a-z0-9.:-]+$/;

@Component({
  selector: 'ix-global-target-configuration',
  templateUrl: './global-target-configuration.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnChipInputComponent,
    TnCheckboxComponent,
    LicensedFeatureComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class GlobalTargetConfigurationComponent
  extends IxFormHostForm<boolean, GlobalTargetConfigurationModel> implements OnInit {
  private api = inject(ApiService);
  private store$ = inject<Store<AppState>>(Store);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);
  private destroyRef = inject(DestroyRef);

  protected readonly InputType = InputType;

  /** ALUA only exists on an HA system: hidden, and so left out of the payload, everywhere else. */
  protected readonly isHaSystem = toSignal(this.store$.select(selectIsHaLicensed), { initialValue: false });

  /**
   * `rdma.capable_protocols` already accounts for the RDMA entitlement, so it decides this alone. `null` until
   * it answers: iSER stays editable meanwhile, as it did before the check came back.
   */
  private readonly hasRdmaSupport = signal<boolean | null>(null);

  /** The saved base name: only a changed one has to match the pattern, so a legacy name can be kept. */
  private readonly originalBasename = signal<string | null>(null);

  private readonly model = signal<GlobalTargetConfigurationModel>({
    basename: '',
    isns_servers: [],
    pool_avail_threshold: null,
    listen_port: null,
    alua: false,
    iser: false,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.basename);
    validate(path.basename, ({ value }) => {
      const basename = value();
      if (!basename || basename === this.originalBasename() || basenamePattern.test(basename)) {
        return null;
      }
      return {
        kind: 'pattern',
        message: this.translate.instant('Only lowercase alphanumeric characters and . : - are allowed.'),
      };
    });
    required(path.listen_port);
    hidden(path.alua, { when: () => !this.isHaSystem() });
    // The update payload must not carry `iser` on systems without RDMA support.
    disabled(path.iser, { when: () => this.hasRdmaSupport() === false });
    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    basename: helptextIscsi.config.basenameTooltip,
    isns_servers: helptextIscsi.config.isnsServersTooltip,
    pool_avail_threshold: helptextIscsi.config.alertThreshold,
    alua: helptextIscsi.config.aluaTooltip,
    iser: helptextIscsi.config.iserTooltip,
  };

  readonly requiredRoles = [Role.SharingIscsiGlobalWrite];

  ngOnInit(): void {
    this.api.call('rdma.capable_protocols').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((capableProtocols) => {
      this.hasRdmaSupport.set(capableProtocols.includes(RdmaProtocolName.Iser));
    });

    this.loadFormConfig(this.api.call('iscsi.global.config'), (config) => {
      this.originalBasename.set(config.basename);
      this.model.set({
        basename: config.basename ?? '',
        isns_servers: [...(config.isns_servers ?? [])],
        pool_avail_threshold: config.pool_avail_threshold ?? null,
        listen_port: config.listen_port ?? null,
        alua: Boolean(config.alua),
        iser: Boolean(config.iser),
      });
    });
  }

  protected handleSubmit = (): SubmitResult => ({
    request$: this.api.call('iscsi.global.update', [activeValue(this.form)]),
    successMessage: this.translate.instant('Settings saved.'),
    onSuccess: () => {
      this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Iscsi }));
    },
  });
}
