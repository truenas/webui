import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl, FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatTooltip } from '@angular/material/tooltip';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  filter, map, merge, Observable, of, switchMap,
} from 'rxjs';
import { PremiumFeatureDirective } from 'app/directives/premium-feature/premium-feature.directive';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import {
  S3AuditMode,
  S3AuditOverflow,
  S3BucketLayout,
  S3MultipartEtag,
  S3ObjectLockMode,
  S3ObjectOwnership,
  S3PermissionsModel,
  S3Versioning,
  s3AuditAll,
  s3AuditModeLabels,
  s3AuditOverflowLabels,
  s3BucketLayoutLabels,
  s3MultipartEtagLabels,
  s3ObjectLockModeLabels,
  s3ObjectOwnershipLabels,
  s3PermissionsModelLabels,
  s3VersioningLabels,
} from 'app/enums/s3.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSharingS3 } from 'app/helptext/sharing';
import { SelectOption } from 'app/interfaces/option.interface';
import { S3AuditMask, S3Bucket, S3BucketCreate } from 'app/interfaces/s3.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { IxCheckboxComponent } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.component';
import { IxChipsComponent } from 'app/modules/forms/ix-forms/components/ix-chips/ix-chips.component';
import { IxExplorerComponent } from 'app/modules/forms/ix-forms/components/ix-explorer/ix-explorer.component';
import { IxFieldsetComponent } from 'app/modules/forms/ix-forms/components/ix-fieldset/ix-fieldset.component';
import { IxInputComponent } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.component';
import { IxRadioGroupComponent } from 'app/modules/forms/ix-forms/components/ix-radio-group/ix-radio-group.component';
import { IxSelectComponent } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.component';
import { IxUserPickerComponent } from 'app/modules/forms/ix-forms/components/ix-user-picker/ix-user-picker.component';
import { WarningComponent } from 'app/modules/forms/ix-forms/components/warning/warning.component';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { ModalHeaderComponent } from 'app/modules/slide-ins/components/modal-header/modal-header.component';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { S3BucketRecoverFormComponent } from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { createS3GrantFormGroup, S3GrantFormGroup, toS3Grants } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-form-group';
import { S3GrantsListComponent } from 'app/pages/sharing/s3/s3-grants-list/s3-grants-list.component';
import { s3BucketNamePattern } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import {
  createS3UserPickerProvider, s3UserFormPreset,
} from 'app/pages/sharing/s3/utils/s3-user-picker.utils';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

@Component({
  selector: 'ix-s3-bucket-form',
  templateUrl: './s3-bucket-form.component.html',
  styleUrls: ['./s3-bucket-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ModalHeaderComponent,
    MatCard,
    MatCardContent,
    ReactiveFormsModule,
    IxFieldsetComponent,
    IxInputComponent,
    IxRadioGroupComponent,
    IxExplorerComponent,
    IxUserPickerComponent,
    IxCheckboxComponent,
    IxSelectComponent,
    IxChipsComponent,
    S3GrantsListComponent,
    FormActionsComponent,
    PremiumFeatureDirective,
    RequiresRolesDirective,
    MatButton,
    MatTooltip,
    WarningComponent,
    TestDirective,
    TranslateModule,
  ],
})
export class S3BucketFormComponent implements OnInit {
  private api = inject(ApiService);
  private dialog = inject(DialogService);
  private errorHandler = inject(ErrorHandlerService);
  private fb = inject(NonNullableFormBuilder);
  private translate = inject(TranslateService);
  private formErrorHandler = inject(FormErrorHandlerService);
  private snackbar = inject(SnackbarService);
  private datasetService = inject(DatasetService);
  private validatorsService = inject(IxValidatorsService);
  private store$ = inject(Store<AppState>);
  private entitlements = inject(EntitlementsService);
  private destroyRef = inject(DestroyRef);
  private slideIn = inject(SlideIn);
  slideInRef = inject<SlideInRef<S3Bucket | undefined, boolean>>(SlideInRef);

  protected readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;

  protected readonly existingBucket = this.slideInRef.getData();
  protected readonly isNew = !this.existingBucket;

  /**
   * Whether middleware would refuse a return to OFF: it gates the *transition*, so the stored value
   * decides, not what the form currently shows. A bucket that arrived versioned can move between
   * Enabled and Suspended but never back, since its stored versions would go unreachable.
   * `sharing.s3.force_disable_versioning` is the deliberate way through, offered below the select.
   */
  private readonly versioningIsOneWay = !!this.existingBucket && this.existingBucket.versioning !== S3Versioning.Off;

  /**
   * Object lock is latched on the dataset root and middleware refuses to lower it — "Object lock
   * cannot be disabled once enabled". So a bucket that arrived locked shows the box ticked and held,
   * rather than letting it be unticked into a save that can only fail.
   */
  protected readonly objectLockIsLatched = !!this.existingBucket?.object_lock;

  /**
   * Whether to show the destructive way out of versioning. Shown on a locked bucket too, disabled:
   * middleware refuses those, and an absent button cannot say why.
   */
  protected readonly canForceDisableVersioning = this.versioningIsOneWay;
  protected readonly isLoading = signal(false);
  protected readonly isAdvancedMode = signal(false);
  /**
   * Both are licensed features, decided by middleware's entitlement engine rather than by the
   * chassis: key-only rules, so an appliance and a community system with the same key are both
   * entitled. Read strictly — a map without the key is a middleware that cannot enforce them
   * either, and offering them unlocked would be the worse half of that guess.
   */
  protected readonly hasAudit = this.entitlements.entitledStrictly(EntitlementFeature.S3Audit);
  protected readonly hasVersioning = this.entitlements.entitledStrictly(EntitlementFeature.S3Versioning);

  /**
   * Every dataset on the system. The bucket's dataset is created on submit and must not exist yet.
   */
  private readonly existingDatasets = signal<string[]>([]);

  /**
   * Datasets holding a deleted bucket, which `sharing.s3.recoverable_buckets` finds by reading a backup off every
   * dataset no bucket uses. Too much to do on every open, so it is asked only once a name lands on an existing
   * dataset; null until then.
   */
  private readonly recoverableDatasets = signal<Set<string> | null>(null);
  private isScanningForDeletedBuckets = false;

  readonly treeNodeProvider = this.datasetService.getDatasetNodeProvider();
  protected readonly ownerProvider = createS3UserPickerProvider();
  protected readonly userFormPreset = s3UserFormPreset;

  protected readonly layoutOptions$ = of(mapToOptions(s3BucketLayoutLabels, this.translate));

  private readonly permissionsModelBaseOptions = mapToOptions(s3PermissionsModelLabels, this.translate);
  protected readonly objectOwnershipOptions$ = of(mapToOptions(s3ObjectOwnershipLabels, this.translate));
  /** Off is offered but refused on a bucket that already has versioning, the way Multiprotocol is under object lock. */
  protected readonly versioningOptions$ = of(mapToOptions(s3VersioningLabels, this.translate).map((option) => ({
    ...option,
    disabled: this.versioningIsOneWay && option.value === S3Versioning.Off,
  })));

  protected readonly multipartEtagOptions$ = of(mapToOptions(s3MultipartEtagLabels, this.translate));
  protected readonly objectLockModeOptions$ = of(mapToOptions(s3ObjectLockModeLabels, this.translate));
  protected readonly auditModeOptions$ = of(mapToOptions(s3AuditModeLabels, this.translate));
  protected readonly auditOverflowOptions$ = of(mapToOptions(s3AuditOverflowLabels, this.translate));
  protected readonly auditActionOptions$ = this.api.call('sharing.s3.audit_choices').pipe(choicesToOptions());

  protected readonly S3AuditMode = S3AuditMode;

  /**
   * The explorer offers the /mnt root as a node. A dataset name never starts with a slash, so that is the one
   * selection to refuse.
   */
  private readonly datasetPickerValidators = [
    Validators.required,
    this.validatorsService.customValidator(
      (control) => !String(control.value ?? '').startsWith('/'),
      this.translate.instant('Select a pool or dataset. The /mnt directory itself is not a dataset.'),
    ),
  ];

  form = this.fb.group({
    // Create-time only: middleware refuses to change it later.
    layout: [S3BucketLayout.Bucket],
    name: ['', [
      Validators.required,
      Validators.minLength(3),
      Validators.maxLength(63),
      Validators.pattern(s3BucketNamePattern),
      // Two messages for one clash: a deleted bucket's dataset is worth recovering rather than renaming around.
      // Both are about the dataset a new bucket creates, so an existing dataset's bucket name is free of them.
      this.validatorsService.customValidator(
        (control) => {
          const dataset = this.bucketDatasetOf(control);
          return !this.createsDataset(control)
            || !this.existingDatasets().includes(dataset)
            || this.isRecoverable(dataset);
        },
        this.translate.instant('A dataset with this name already exists under the selected parent dataset.'),
      ),
      this.validatorsService.customValidator(
        (control) => !this.createsDataset(control) || !this.isRecoverable(this.bucketDatasetOf(control)),
        this.translate.instant(helptextSharingS3.deletedBucketNameError),
      ),
    ]],
    // Exactly one of these two is enabled while adding, by layout: a disabled control is not validated.
    parent_dataset: ['', this.datasetPickerValidators],
    dataset: [{ value: '', disabled: true }, this.datasetPickerValidators],
    owner: ['', Validators.required],
    enabled: [true],
    // The middleware defaults: S3 with Bucket Owner Enforced ownership, the pairing under which
    // the grants are the whole of the access control and a grantee needs no permissions on the dataset.
    // The right defaults for a form that hides both in basic mode.
    permissions_model: [S3PermissionsModel.S3],
    object_ownership: [S3ObjectOwnership.BucketOwnerEnforced],
    grants: this.fb.array<S3GrantFormGroup>([]),
    versioning: [S3Versioning.Off],
    snapshot_versions: [[] as string[]],
    snapshot_versions_max: [64, [Validators.required, Validators.min(1)]],
    object_lock: [false],
    object_lock_default_mode: [null as S3ObjectLockMode | null],
    object_lock_default_days: [null as number | null, [Validators.min(1), Validators.max(36500)]],
    multipart_etag: [S3MultipartEtag.Minted],
    audit_mode: [S3AuditMode.Inherit],
    audit_actions: [[] as string[]],
    audit_overflow: [null as S3AuditOverflow | null],
  });

  /**
   * The dataset is the bucket's identity and cannot change after creation, so it is shown read-only.
   */
  protected readonly datasetControl = new FormControl({ value: this.existingBucket?.dataset ?? '', disabled: true });

  /**
   * `getRawValue()` rather than the emitted value: a disabled control is omitted from
   * `valueChanges`, and object lock is disabled to hold a latched bucket rather than to drop it.
   * Reading the emitted value would make `isObjectLockOn()` go false the moment the latch disabled
   * the box, and the sections that depend on it would follow.
   */
  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    { initialValue: this.form.getRawValue() },
  );

  /**
   * Serving an existing dataset read-only rather than creating a bucket dataset. Picked when adding and fixed
   * after; an edited bucket reads it from its stored layout. Rules out versioning, object lock and snapshot
   * versions, which middleware refuses on such a bucket.
   */
  protected readonly isExistingDataset = computed(() => this.formValue().layout === S3BucketLayout.Dataset);

  protected readonly datasetHint = computed(() => {
    if (!this.isNew) {
      return '';
    }
    const { parent_dataset: parent, name } = this.formValue();
    if (!parent || !name) {
      return '';
    }
    return this.translate.instant('Bucket dataset: {dataset}', { dataset: `${parent}/${name}` });
  });

  /** The dataset a new bucket would be created on, when it holds a deleted bucket that can be recovered instead. */
  protected readonly deletedBucketDataset = computed(() => {
    if (!this.isNew) {
      return null;
    }
    const { parent_dataset: parent, name } = this.formValue();
    const dataset = `${parent}/${name}`;
    return parent && name && this.isRecoverable(dataset) ? dataset : null;
  });

  /**
   * Opens the recover form over this one, scoped to that dataset. A recovery closes this form as a success, so the
   * opener reloads its list as it would after a create; a cancel comes back here with what was typed.
   */
  protected recoverDeletedBucket(dataset: string): void {
    this.slideIn.open(S3BucketRecoverFormComponent, { data: dataset }).pipe(
      filter((response) => !!response.response),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.slideInRef.close({ response: true }));
  }

  /**
   * Object lock is a primary option (backup targets), so it drives versioning rather than depending
   * on it: checking it switches versioning on and keeps it there. The one thing that rules it out is
   * the Multiprotocol permissions model, under which another protocol could rewrite a locked object.
   */
  protected readonly isMultiprotocol = computed(() => {
    return this.formValue().permissions_model === S3PermissionsModel.Multiprotocol;
  });

  protected readonly canUseObjectLock = computed(() => !this.isMultiprotocol());

  protected readonly objectOwnershipHint = computed(() => {
    return this.isMultiprotocol() ? this.translate.instant(this.helptext.objectOwnershipMultiprotocolHint) : '';
  });

  /**
   * Multiprotocol first, though both can be true at once: it is the reason `canUseObjectLock`
   * actually cleared and disabled the control, and the one the user can do something about.
   */
  protected readonly objectLockHint = computed(() => {
    if (this.objectLockIsLatched) {
      return this.translate.instant(this.helptext.objectLockLatchedHint);
    }
    // Said while the box is ticked but not yet saved: this is the last moment it can be undone.
    if (this.isObjectLockOn()) {
      return this.translate.instant(this.helptext.objectLockPermanentWarning);
    }
    if (this.isMultiprotocol()) {
      return this.translate.instant(this.helptext.objectLockMultiprotocolHint);
    }
    return this.hasVersioning() === false
      ? this.translate.instant(this.helptext.objectLockVersioningHint)
      : '';
  });

  protected readonly isObjectLockOn = computed(() => !!this.formValue().object_lock);

  /** Whether any snapshot is selected: the listing limit applies to a selection and renders only beside one. */
  protected readonly hasSnapshotVersions = computed(() => !!this.formValue().snapshot_versions.length);

  /** Multiprotocol cannot be picked while object lock is on, for the same reason. */
  protected readonly permissionsModelOptions$: Observable<SelectOption<S3PermissionsModel>[]> = toObservable(
    this.isObjectLockOn,
  ).pipe(
    map((isObjectLockOn) => this.permissionsModelBaseOptions.map((option) => ({
      ...option,
      disabled: isObjectLockOn && option.value === S3PermissionsModel.Multiprotocol,
    }))),
  );

  protected readonly versioningHint = computed(() => {
    // The latch first: "kept enabled while object lock is on" would suggest that turning the lock
    // off frees it, and a latched lock can never be turned off.
    if (this.objectLockIsLatched) {
      return this.translate.instant(this.helptext.versioningOneWayLockedHint);
    }
    if (this.isObjectLockOn()) {
      return this.translate.instant(this.helptext.versioningLockedHint);
    }
    // Said in the form rather than left to the save: the select is where someone goes to turn it
    // off, and middleware's refusal would otherwise be the first they hear of it.
    return this.versioningIsOneWay ? this.translate.instant(this.helptext.versioningOneWayHint) : '';
  });

  /**
   * The deliberate way out of versioning, offered beside the option it unlocks.
   *
   * `sharing.s3.update` refuses a return to OFF because the versions the bucket has accumulated
   * cannot survive it, so middleware exposes this separately and the confirmation asks for the
   * destruction explicitly rather than for a yes. It applies at once, independently of this form.
   */
  protected forceDisableVersioning(): void {
    const bucket = this.existingBucket;
    if (!bucket) {
      return;
    }

    this.dialog.confirm({
      title: this.translate.instant('Force disable versioning on "{name}"?', { name: bucket.name }),
      message: this.translate.instant(this.helptext.forceDisableVersioningMessage),
      confirmationCheckboxText: this.translate.instant(this.helptext.forceDisableVersioningConfirm),
      buttonText: this.translate.instant('Force Disable'),
      buttonColor: 'warn',
    }).pipe(
      filter(Boolean),
      switchMap(() => this.api.call('sharing.s3.force_disable_versioning', [bucket.id])),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.snackbar.success(this.translate.instant(this.helptext.forceDisableVersioningSuccess));
        // Closed as a success, which is what makes the opener reload. Its row is what the next Edit
        // opens with, so leaving it stale would bring back `versioning: Enabled` — and a later Save
        // of anything else would send that, re-enabling versioning on the bucket just forced off.
        this.slideInRef.close({ response: true });
      },
      // Shown rather than swallowed: middleware also refuses a bucket whose dataset root carries
      // the object-lock latch even when the row does not say so, and that reason is worth reading.
      error: (error: unknown) => this.errorHandler.showErrorModal(error),
    });
  }

  get title(): string {
    return this.isNew
      ? this.translate.instant('Add S3 Bucket')
      : this.translate.instant('Edit S3 Bucket');
  }

  constructor() {
    this.slideInRef.requireConfirmationWhen(() => of(this.form.dirty));
  }

  ngOnInit(): void {
    if (this.existingBucket) {
      this.setBucketForEdit(this.existingBucket);
    } else {
      this.setupExistingDatasetCheck();
      this.setupLayoutDependency();
    }
    this.setupObjectLockDependency();
    this.setupObjectOwnershipDependency();
  }

  private setupExistingDatasetCheck(): void {
    this.api.call('pool.filesystem_choices').pipe(takeUntilDestroyed(this.destroyRef)).subscribe((datasets) => {
      this.existingDatasets.set(datasets);
      this.revalidateName();
      this.scanForDeletedBucketOnClash();
    });

    // The check spans two fields, so a parent change has to re-run the name's validators.
    this.form.controls.parent_dataset.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.revalidateName();
    });

    merge(
      this.form.controls.name.valueChanges,
      this.form.controls.parent_dataset.valueChanges,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.scanForDeletedBucketOnClash());
  }

  /** Asks once, on the first clash. A failed scan only costs the offer, so it falls back to the plain message. */
  private scanForDeletedBucketOnClash(): void {
    if (this.recoverableDatasets() || this.isScanningForDeletedBuckets) {
      return;
    }
    const nameControl = this.form.controls.name;
    if (!this.createsDataset(nameControl) || !this.existingDatasets().includes(this.bucketDatasetOf(nameControl))) {
      return;
    }

    this.isScanningForDeletedBuckets = true;
    this.api.call('sharing.s3.recoverable_buckets').pipe(
      map((buckets) => new Set(buckets.map((bucket) => bucket.dataset))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (datasets) => {
        this.recoverableDatasets.set(datasets);
        this.form.controls.name.updateValueAndValidity();
      },
      error: () => this.recoverableDatasets.set(new Set()),
    });
  }

  /**
   * Re-runs the name's clash checks after a sibling changed. Skipped while the name is untouched: it is still empty,
   * so the checks cannot change its validity, and the status event would make `ix-errors` mark it touched and show
   * "Name is required" before anyone typed.
   */
  private revalidateName(): void {
    const name = this.form.controls.name;
    if (name.dirty || name.touched) {
      name.updateValueAndValidity();
    }
  }

  private bucketDatasetOf(nameControl: AbstractControl): string {
    return `${String(nameControl.parent?.get('parent_dataset')?.value ?? '')}/${String(nameControl.value ?? '')}`;
  }

  private isRecoverable(dataset: string): boolean {
    return !!this.recoverableDatasets()?.has(dataset);
  }

  /**
   * Whether submitting creates the bucket's dataset from the parent and the name, which is what the name's
   * clash checks are about. Read off the sibling control rather than `isExistingDataset()`: validators run while
   * the value is changing, before the signal has caught up.
   */
  private createsDataset(nameControl: AbstractControl): boolean {
    return this.isNew && nameControl.parent?.get('layout')?.value !== S3BucketLayout.Dataset;
  }

  /** What the permissions model was before an existing dataset switched it, restored when switching back. */
  private permissionsModelBeforeExistingDataset: S3PermissionsModel | null = null;

  /**
   * Swaps the dataset picker for the layout, and steers the fields middleware treats differently on an existing
   * dataset. Multiprotocol is middleware's own default there, since SMB or NFS users own the filesystem
   * permissions; it also clears object lock, through `syncObjectLockAvailability`. Versioning and snapshot
   * versions are cleared outright: middleware refuses them on such a bucket, and their sections are hidden.
   */
  private setupLayoutDependency(): void {
    this.form.controls.layout.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((layout) => {
      const controls = this.form.controls;
      if (layout === S3BucketLayout.Dataset) {
        controls.parent_dataset.disable();
        controls.dataset.enable();
        this.permissionsModelBeforeExistingDataset = controls.permissions_model.value;
        controls.permissions_model.setValue(S3PermissionsModel.Multiprotocol);
        controls.versioning.setValue(S3Versioning.Off);
        controls.snapshot_versions.setValue([]);
      } else {
        controls.dataset.disable();
        controls.parent_dataset.enable();
        if (this.permissionsModelBeforeExistingDataset !== null) {
          controls.permissions_model.setValue(this.permissionsModelBeforeExistingDataset);
          this.permissionsModelBeforeExistingDataset = null;
        }
      }
      this.revalidateName();
    });
  }

  protected toggleAdvancedMode(): void {
    this.isAdvancedMode.set(!this.isAdvancedMode());
  }

  protected onSubmit(): void {
    const payload = this.buildPayload();

    let request$: Observable<S3Bucket>;
    if (this.existingBucket) {
      const { dataset, layout, ...update } = payload;
      request$ = this.api.call('sharing.s3.update', [this.existingBucket.id, update]);
    } else {
      request$ = this.api.call('sharing.s3.create', [payload]);
    }

    this.isLoading.set(true);
    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.snackbar.success(
          this.isNew
            ? this.translate.instant('S3 bucket created')
            : this.translate.instant('S3 bucket updated'),
        );
        this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.S3 }));
        this.isLoading.set(false);
        this.slideInRef.close({ response: true });
      },
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.formErrorHandler.handleValidationErrors(error, this.form);
      },
    });
  }

  private setBucketForEdit(bucket: S3Bucket): void {
    const [auditMode, auditActions] = this.auditMaskToForm(bucket.audit);
    // The rows are built from the grants above; patching them again would write a listed grant's
    // actions over the row's `Custom` choice.
    const { grants, ...rest } = bucket;
    grants.forEach((grant) => this.form.controls.grants.push(createS3GrantFormGroup(grant)));
    this.form.patchValue({
      ...rest,
      audit_mode: auditMode,
      audit_actions: auditActions,
      audit_overflow: bucket.audit_overflow,
    });
    this.form.controls.parent_dataset.disable();
  }

  private setupObjectLockDependency(): void {
    this.syncObjectLockAvailability();
    this.syncVersioningLock(this.form.controls.object_lock.value);
    this.syncHiddenControls();
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncObjectLockAvailability();
    });
    // Turning object lock on leaves the default retention mode alone. No default rule is middleware's
    // default and what backup software such as Veeam expects, since it sets retention per object itself;
    // a Compliance rule picked for the user would make every new object undeletable for its period.
    this.form.controls.object_lock.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((objectLock) => {
      this.syncVersioningLock(objectLock);
    });
    merge(
      this.form.controls.object_lock.valueChanges,
      this.form.controls.object_lock_default_mode.valueChanges,
      this.form.controls.snapshot_versions.valueChanges,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncHiddenControls();
    });
  }

  /** What versioning was set to before object lock forced it on, restored when object lock is released. */
  private versioningBeforeLock: S3Versioning | null = null;

  /**
   * Object lock requires versioning, so the select is set to Enabled and held there while it is on.
   * Releasing it puts the previous choice back, so a check-then-uncheck in basic mode (where the
   * select is not even rendered) is a no-op rather than a silent switch to versioning.
   */
  private syncVersioningLock(objectLock: boolean): void {
    const versioning = this.form.controls.versioning;
    if (objectLock) {
      if (versioning.value !== S3Versioning.Enabled) {
        this.versioningBeforeLock = versioning.value;
        versioning.setValue(S3Versioning.Enabled);
      }
      versioning.disable({ emitEvent: false });
    } else if (versioning.disabled) {
      versioning.enable({ emitEvent: false });
      if (this.versioningBeforeLock !== null) {
        versioning.setValue(this.versioningBeforeLock);
        this.versioningBeforeLock = null;
      }
    }
  }

  /**
   * The retention period and the snapshot listing limit only render in some states. A hidden control
   * is disabled rather than left to its validators: `[required]` on the rendered input attaches
   * Angular's own validator, whose stale error would otherwise keep Save disabled with nothing on
   * screen to fix. A disabled control is excluded from validity regardless.
   */
  private syncHiddenControls(): void {
    const {
      snapshot_versions: snapshotVersions, object_lock: objectLock, object_lock_default_mode: defaultMode,
    } = this.form.controls;
    this.setEnabled(this.form.controls.snapshot_versions_max, !!snapshotVersions.value.length);
    this.setEnabled(this.form.controls.object_lock_default_days, !!objectLock.value && !!defaultMode.value);
  }

  private setEnabled(control: FormControl<unknown>, enabled: boolean): void {
    if (enabled && control.disabled) {
      control.enable();
    } else if (!enabled && control.enabled) {
      control.disable();
    }
  }

  /**
   * Middleware folds a Multiprotocol bucket to Object Writer ownership whatever it is given — the
   * other protocols' users own the filesystem permissions, so only the caller's own account may act,
   * and such a bucket supports no S3 ACLs under any value. The select shows that rather than offering
   * a choice middleware would overrule: it is set to Object Writer and held there while Multiprotocol
   * is selected, and the previous choice comes back when the model changes again.
   */
  private setupObjectOwnershipDependency(): void {
    this.syncObjectOwnership(this.form.controls.permissions_model.value);
    this.form.controls.permissions_model.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((model) => {
      this.syncObjectOwnership(model);
    });
  }

  /** What ownership was set to before Multiprotocol folded it, restored when the model changes back. */
  private ownershipBeforeMultiprotocol: S3ObjectOwnership | null = null;

  private syncObjectOwnership(model: S3PermissionsModel): void {
    const ownership = this.form.controls.object_ownership;
    if (model === S3PermissionsModel.Multiprotocol) {
      if (ownership.value !== S3ObjectOwnership.ObjectWriter) {
        this.ownershipBeforeMultiprotocol = ownership.value;
        ownership.setValue(S3ObjectOwnership.ObjectWriter);
      }
      ownership.disable({ emitEvent: false });
    } else if (ownership.disabled) {
      ownership.enable({ emitEvent: false });
      if (this.ownershipBeforeMultiprotocol !== null) {
        ownership.setValue(this.ownershipBeforeMultiprotocol);
        this.ownershipBeforeMultiprotocol = null;
      }
    }
  }

  private syncObjectLockAvailability(): void {
    const control = this.form.controls.object_lock;
    // Latched buckets keep the box ticked and inert: middleware refuses to lower object lock, so
    // offering the untick would only produce a save that fails.
    if (this.objectLockIsLatched) {
      if (control.enabled) {
        control.disable({ emitEvent: false });
      }
      return;
    }
    if (this.canUseObjectLock()) {
      if (control.disabled) {
        control.enable({ emitEvent: false });
      }
    } else if (control.enabled) {
      control.setValue(false, { emitEvent: false });
      control.disable({ emitEvent: false });
      // Cleared silently above, so the dependants have to be updated by hand for the same reason.
      this.syncVersioningLock(false);
      this.syncHiddenControls();
    }
  }

  private buildPayload(): S3BucketCreate {
    const values = this.form.getRawValue();
    const objectLock = values.object_lock;
    const hasDefaultRule = objectLock && values.object_lock_default_mode !== null;

    const payload: S3BucketCreate = {
      name: values.name,
      layout: values.layout,
      dataset: values.layout === S3BucketLayout.Dataset
        ? values.dataset
        : `${values.parent_dataset}/${values.name}`,
      owner: values.owner,
      enabled: values.enabled,
      permissions_model: values.permissions_model,
      object_ownership: values.object_ownership,
      grants: toS3Grants(this.form.controls.grants.controls),
      versioning: values.versioning,
      // Independent of `versioning` since NAS-143800: a bucket that was never versioned can still
      // serve its dataset's ZFS snapshots as read-only versions, and needs no entitlement to.
      snapshot_versions: values.snapshot_versions,
      // The listing limit only applies beside a selection; without one the field is hidden and disabled,
      // so send the value the bucket already has rather than whatever was left behind.
      snapshot_versions_max: values.snapshot_versions.length
        ? values.snapshot_versions_max
        : (this.existingBucket?.snapshot_versions_max ?? 64),
      multipart_etag: values.multipart_etag,
      object_lock: objectLock,
      object_lock_default_mode: hasDefaultRule ? values.object_lock_default_mode : null,
      object_lock_default_days: hasDefaultRule ? values.object_lock_default_days : null,
    };

    // Omitted rather than sent as the form's defaults when the appliance has no key:
    // middleware rejects audit settings it is not entitled to, and the controls the user saw
    // were inert, so nothing on screen was theirs to send. Only an outright denial omits it:
    // `undefined` is the map still loading, and the fields are live on screen meanwhile, so
    // dropping them then would silently discard what the user typed.
    if (this.hasAudit() !== false) {
      payload.audit = this.formToAuditMask(values.audit_mode, values.audit_actions);
      payload.audit_overflow = values.audit_overflow;
    }

    return payload;
  }

  private auditMaskToForm(mask: S3AuditMask | null): [S3AuditMode, string[]] {
    if (mask === null) {
      return [S3AuditMode.Inherit, []];
    }
    if (mask === s3AuditAll) {
      return [S3AuditMode.All, []];
    }
    if (!mask.length) {
      return [S3AuditMode.None, []];
    }
    return [S3AuditMode.Selected, mask];
  }

  private formToAuditMask(mode: S3AuditMode, actions: string[]): S3AuditMask | null {
    switch (mode) {
      case S3AuditMode.All:
        return s3AuditAll;
      case S3AuditMode.None:
        return [];
      case S3AuditMode.Selected:
        return actions;
      default:
        return null;
    }
  }
}
