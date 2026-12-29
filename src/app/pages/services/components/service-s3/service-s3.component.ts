import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  combineLatest, map, of, shareReplay,
} from 'rxjs';
import { PremiumFeatureDirective } from 'app/directives/premium-feature/premium-feature.directive';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { DatasetPreset } from 'app/enums/dataset.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import {
  S3AuditMode,
  S3AuditOverflow,
  S3LogLevel,
  S3TlsVersion,
  s3AuditAll,
  s3AuditModeLabels,
  s3AuditOverflowLabels,
  s3LogLevelLabels,
  s3TlsVersionLabels,
} from 'app/enums/s3.enum';
import { choicesToOptions, idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSharingS3 } from 'app/helptext/sharing';
import { DatasetCreate } from 'app/interfaces/dataset.interface';
import { S3AuditMask, S3Config, S3Listener } from 'app/interfaces/s3.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { IxCheckboxComponent } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.component';
import {
  ExplorerCreateDatasetComponent,
} from 'app/modules/forms/ix-forms/components/ix-explorer/explorer-create-dataset/explorer-create-dataset.component';
import { IxExplorerComponent } from 'app/modules/forms/ix-forms/components/ix-explorer/ix-explorer.component';
import { IxFieldsetComponent } from 'app/modules/forms/ix-forms/components/ix-fieldset/ix-fieldset.component';
import { IxInputComponent } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.component';
import { IxListItemComponent } from 'app/modules/forms/ix-forms/components/ix-list/ix-list-item/ix-list-item.component';
import { IxListComponent } from 'app/modules/forms/ix-forms/components/ix-list/ix-list.component';
import { IxSelectComponent } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.component';
import {
  WithManageCertificatesLinkComponent,
} from 'app/modules/forms/ix-forms/components/with-manage-certificates-link/with-manage-certificates-link.component';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { portRangeValidator, rangeValidator } from 'app/modules/forms/ix-forms/validators/range-validation/range-validation';
import { ModalHeaderComponent } from 'app/modules/slide-ins/components/modal-header/modal-header.component';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { createS3GrantFormGroup, S3GrantFormGroup, toS3Grants } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-form-group';
import { S3GrantsListComponent } from 'app/pages/sharing/s3/s3-grants-list/s3-grants-list.component';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { AppState } from 'app/store';

type ListenerFormGroup = FormGroup<{
  address: FormControl<string>;
  port: FormControl<number>;
  tls: FormControl<boolean>;
}>;

const defaultPort = 9000;

@Component({
  selector: 'ix-service-s3',
  templateUrl: './service-s3.component.html',
  styleUrls: ['./service-s3.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ModalHeaderComponent,
    MatCard,
    MatCardContent,
    ReactiveFormsModule,
    IxFieldsetComponent,
    IxInputComponent,
    IxSelectComponent,
    IxCheckboxComponent,
    IxListComponent,
    IxListItemComponent,
    IxExplorerComponent,
    ExplorerCreateDatasetComponent,
    WithManageCertificatesLinkComponent,
    S3GrantsListComponent,
    FormActionsComponent,
    PremiumFeatureDirective,
    RequiresRolesDirective,
    MatButton,
    TestDirective,
    TranslateModule,
  ],
})
export class ServiceS3Component implements OnInit {
  private api = inject(ApiService);
  private fb = inject(NonNullableFormBuilder);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private formErrorHandler = inject(FormErrorHandlerService);
  private snackbar = inject(SnackbarService);
  private systemGeneralService = inject(SystemGeneralService);
  private filesystemService = inject(FilesystemService);
  private validatorsService = inject(IxValidatorsService);
  private store$ = inject(Store<AppState>);
  private entitlements = inject(EntitlementsService);
  private destroyRef = inject(DestroyRef);
  slideInRef = inject<SlideInRef<undefined, boolean>>(SlideInRef);

  protected readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;
  protected readonly isFormLoading = signal(false);
  /**
   * Auditing needs a license. Mirrors the middleware check (`system.license` is set).
   */
  /**
   * Auditing is a licensed feature, decided by middleware's entitlement engine rather than by
   * the chassis: `S3_AUDIT` is a key-only rule, so an appliance and a community system with the
   * same key are both entitled. Read strictly — a map without the key is a middleware that
   * cannot enforce it either.
   */
  protected readonly hasAudit = this.entitlements.entitledStrictly(EntitlementFeature.S3Audit);
  protected readonly S3AuditMode = S3AuditMode;

  form = this.fb.group({
    require_tls: [true],
    tls_min_version: [S3TlsVersion.Tls12, Validators.required],
    listeners: this.fb.array<ListenerFormGroup>([]),
    certificate: [null as number | null],
    servers: [1, [Validators.required, rangeValidator(1, 12)]],
    region: [''],
    log_level: [S3LogLevel.Notice, Validators.required],
    // Optional: empty refuses S3 protocol CreateBucket requests. Held as a mount point (see the template);
    // the /mnt root itself is the one selection the picker offers that is not a dataset.
    managed_root_dataset: ['', [
      this.validatorsService.customValidator(
        (control) => !control.value || String(control.value).startsWith(`${mntPath}/`),
        this.translate.instant('Select a pool or dataset. The /mnt directory itself is not a dataset.'),
      ),
    ]],
    global_grants: this.fb.array<S3GrantFormGroup>([]),
    default_audit_mode: [S3AuditMode.None],
    default_audit_actions: [[] as string[]],
    default_audit_overflow: [S3AuditOverflow.Drop],
  });

  /** Datasets only: the managed root must be one, not a plain directory. */
  protected readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({ datasetsOnly: true });
  protected readonly createDatasetProps: Omit<DatasetCreate, 'name'> = { share_type: DatasetPreset.Generic };

  /**
   * Loaded once and shared between the form population and the listener address options.
   */
  private readonly config$ = this.api.call('s3.config').pipe(shareReplay({ bufferSize: 1, refCount: false }));

  protected readonly certificates$ = this.systemGeneralService.getCertificates().pipe(idNameArrayToOptions());
  protected readonly logLevelOptions$ = of(mapToOptions(s3LogLevelLabels, this.translate));
  protected readonly tlsVersionOptions$ = of(mapToOptions(s3TlsVersionLabels, this.translate));
  protected readonly auditOverflowOptions$ = of(mapToOptions(s3AuditOverflowLabels, this.translate));
  protected readonly auditActionOptions$ = this.api.call('sharing.s3.audit_choices').pipe(choicesToOptions());

  /**
   * The service default has no "inherit" to fall back on: an empty mask audits nothing.
   */
  protected readonly auditModeOptions$ = of(
    mapToOptions(s3AuditModeLabels, this.translate).filter((option) => option.value !== S3AuditMode.Inherit),
  );

  /**
   * Addresses currently configured stay selectable even if they are no longer offered, so an
   * existing listener is not silently dropped from the form.
   */
  protected readonly addressOptions$ = combineLatest([
    this.api.call('s3.bindip_choices').pipe(choicesToOptions()),
    this.config$,
  ]).pipe(
    map(([options, config]) => {
      return [
        ...new Set<string>([
          ...config.listeners.map((listener) => listener.address),
          ...options.map((option) => String(option.value)),
        ]),
      ].map((value) => ({ label: value, value }));
    }),
  );

  constructor() {
    this.slideInRef.requireConfirmationWhen(() => of(this.form.dirty));

    this.form.controls.require_tls.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((requireTls) => this.updateListenersTls(requireTls));
  }

  ngOnInit(): void {
    this.isFormLoading.set(true);
    this.config$.pipe(
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (config) => {
        this.setConfigForEdit(config);
        this.isFormLoading.set(false);
      },
      error: () => this.isFormLoading.set(false),
    });
  }

  protected addListener(listener?: S3Listener): void {
    const requireTls = this.form.controls.require_tls.value;
    this.form.controls.listeners.push(this.fb.group({
      address: [listener?.address ?? '', Validators.required],
      port: [listener?.port ?? defaultPort, [Validators.required, portRangeValidator()]],
      tls: [{ value: requireTls || (listener?.tls ?? true), disabled: requireTls }],
    }));
  }

  protected removeListener(index: number): void {
    this.form.controls.listeners.removeAt(index);
  }

  protected onSubmit(): void {
    const values = this.form.getRawValue();
    const update = {
      require_tls: values.require_tls,
      tls_min_version: values.tls_min_version,
      listeners: values.listeners,
      certificate: values.certificate,
      servers: values.servers,
      region: values.region,
      log_level: values.log_level,
      managed_root_dataset: this.toDatasetName(values.managed_root_dataset),
      global_grants: toS3Grants(this.form.controls.global_grants.controls),
      // Omitted rather than sent as the form's defaults when the appliance has no key:
      // middleware rejects audit settings it is not entitled to, and the controls the user saw
      // were inert, so nothing on screen was theirs to send. Only an outright denial omits it:
      // `undefined` is the map still loading, and the fields are live on screen meanwhile.
      ...(this.hasAudit() !== false
        ? {
            default_audit: this.formToAuditMask(values.default_audit_mode, values.default_audit_actions),
            default_audit_overflow: values.default_audit_overflow,
          }
        : {}),
    };

    this.isFormLoading.set(true);
    this.api.call('s3.update', [update]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.isFormLoading.set(false);
        this.snackbar.success(this.translate.instant('Service configuration saved'));
        this.slideInRef.close({ response: true });
      },
      error: (error: unknown) => {
        this.isFormLoading.set(false);
        this.formErrorHandler.handleValidationErrors(error, this.form);
      },
    });
  }

  /**
   * Middleware refuses a plaintext listener while TLS is required, so turning the requirement on turns TLS on for
   * every row and locks it. Turning it off unlocks the rows and leaves their values as they are.
   */
  private updateListenersTls(requireTls: boolean): void {
    this.form.controls.listeners.controls.forEach(({ controls: { tls } }) => {
      if (requireTls) {
        tls.setValue(true);
        tls.disable();
      } else {
        tls.enable();
      }
    });
  }

  private setConfigForEdit(config: S3Config): void {
    // Set before the listeners are added: `addListener` turns TLS on for a row while TLS is required.
    this.form.controls.require_tls.setValue(config.require_tls);
    config.listeners.forEach((listener) => this.addListener(listener));
    config.global_grants.forEach((grant) => this.form.controls.global_grants.push(createS3GrantFormGroup(grant)));
    const [auditMode, auditActions] = this.auditMaskToForm(config.default_audit);
    this.form.patchValue({
      tls_min_version: config.tls_min_version,
      certificate: config.certificate,
      servers: config.servers,
      region: config.region,
      log_level: config.log_level,
      managed_root_dataset: this.toMountPoint(config.managed_root_dataset),
      default_audit_mode: auditMode,
      default_audit_actions: auditActions,
      default_audit_overflow: config.default_audit_overflow,
    });
  }

  /** Middleware stores a dataset name (`tank/s3`); the picker works in mount points (`/mnt/tank/s3`). */
  private toMountPoint(datasetName: string): string {
    return datasetName ? `${mntPath}/${datasetName}` : '';
  }

  private toDatasetName(mountPoint: string): string {
    return mountPoint.replace(new RegExp(`^${mntPath}/?`), '');
  }

  private auditMaskToForm(mask: S3AuditMask): [S3AuditMode, string[]] {
    if (mask === s3AuditAll) {
      return [S3AuditMode.All, []];
    }
    if (!mask.length) {
      return [S3AuditMode.None, []];
    }
    return [S3AuditMode.Selected, mask];
  }

  private formToAuditMask(mode: S3AuditMode, actions: string[]): S3AuditMask {
    switch (mode) {
      case S3AuditMode.All:
        return s3AuditAll;
      case S3AuditMode.Selected:
        return actions;
      default:
        return [];
    }
  }
}
