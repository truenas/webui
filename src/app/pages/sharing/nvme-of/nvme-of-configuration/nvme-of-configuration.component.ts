import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { disabled, form } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioComponent,
  TnRadioGroupComponent, TnTooltipDirective,
} from '@truenas/ui-components';
import { finalize, forkJoin, take } from 'rxjs';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { Option } from 'app/interfaces/option.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { CopyButtonComponent } from 'app/modules/buttons/copy-button/copy-button.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { LicensedFeatureComponent } from 'app/modules/forms/licensed-feature/licensed-feature.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import {
  activeValue, patchModelValue, toFormModel,
} from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState } from 'app/store';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { selectService } from 'app/store/services/services.selectors';

interface NvmeOfConfigurationModel {
  basenqn: string;
  ana: boolean;
  rdma: boolean;
  kernel: boolean;
}

@Component({
  selector: 'ix-nvme-of-configuration',
  templateUrl: './nvme-of-configuration.component.html',
  styleUrls: ['./nvme-of-configuration.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    signalFormImports,
    TnTooltipDirective,
    LicensedFeatureComponent,
    CopyButtonComponent,
  ],
  providers: [SignalFormErrors],
})
export class NvmeOfConfigurationComponent extends IxFormHostForm<boolean, NvmeOfConfigurationModel> implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private entitlements = inject(EntitlementsService);
  private errorHandler = inject(ErrorHandlerService);
  private translate = inject(TranslateService);
  private nvmeOfService = inject(NvmeOfService);
  private destroyRef = inject(DestroyRef);
  private store$ = inject<Store<AppState>>(Store);
  private authService = inject(AuthService);

  readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  /** Initial config fetch only — the submit lifecycle is owned by the inner `<ix-form>`. */
  protected readonly isLoadingConfig = signal(false);

  protected readonly isHaLicensed = toSignal(this.store$.select(selectIsHaLicensed));
  protected readonly hasSpdk = this.entitlements.entitled(EntitlementFeature.NvmeOfSpdk);
  protected readonly service = toSignal(this.store$.select(selectService(ServiceName.NvmeOf)));

  /**
   * Why a field is locked, kept apart from the field's `disabled()`: a read-only user gets every field
   * disabled too, and the license key / "stop the service" hints must not claim a reason that isn't
   * the real one.
   */
  protected readonly isAnaUnavailable = signal(false);
  protected readonly isRdmaUnavailable = signal(false);
  protected readonly isKernelLocked = signal(false);
  private readonly canEdit = signal(true);

  private readonly model = signal<NvmeOfConfigurationModel>({
    basenqn: '',
    ana: false,
    rdma: false,
    kernel: true,
  });

  /** Disabled fields stay out of the payload, so a capability the system lacks is never sent. */
  protected readonly form = form(this.model, (path) => {
    disabled(path, { when: () => !this.canEdit() });
    disabled(path.rdma, { when: () => this.isRdmaUnavailable() });
    disabled(path.ana, { when: () => this.isAnaUnavailable() });
    disabled(path.kernel, { when: () => this.isKernelLocked() });
    this.serverErrors.apply(path);
  });

  protected readonly helptext = helptextNvmeOf;

  protected readonly implementationOptions: Option<boolean>[] = [
    {
      label: this.translate.instant('Linux Kernel'),
      value: true,
    },
    {
      label: this.translate.instant('SPDK (userspace)'),
      value: false,
    },
  ];

  ngOnInit(): void {
    this.loadConfiguration();
  }

  private loadConfiguration(): void {
    this.isLoadingConfig.set(true);

    forkJoin([
      this.api.call('nvmet.global.config'),
      this.nvmeOfService.isRdmaCapable(),
      this.authService.hasRole(this.requiredRoles).pipe(take(1)),
    ]).pipe(
      this.errorHandler.withErrorHandler(),
      finalize(() => this.isLoadingConfig.set(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(([config, isRdmaCapable, canEdit]) => {
      this.model.set(patchModelValue(this.model(), toFormModel(config)));
      this.form().reset();

      this.isRdmaUnavailable.set(!isRdmaCapable);
      this.isAnaUnavailable.set(!this.isHaLicensed());
      this.isKernelLocked.set(this.service()?.state === ServiceStatus.Running);
      this.canEdit.set(canEdit);
    });
  }

  // Ignores the event: this form sends a full config every time, so `changedValues` (and the
  // `initialFormSnapshot` that would make it meaningful) buys nothing. `isEdit` is likewise fixed
  // via `[isEditMode]="true"` — a global config is never a create.
  protected handleSubmit = (): SubmitResult => {
    // `activeValue` (not the event's raw values) so fields disabled by the loaded system
    // capabilities — RDMA, ANA, Implementation — stay out of the payload.
    const { kernel, ...rest } = activeValue(this.form);
    const payload = this.hasSpdk() ? { ...rest, kernel } : rest;

    return {
      request$: this.api.call('nvmet.global.update', [payload]),
      successMessage: this.translate.instant('Global configuration updated.'),
    };
  };
}
