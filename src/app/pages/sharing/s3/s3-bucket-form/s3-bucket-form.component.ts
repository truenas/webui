import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl, FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators,
} from '@angular/forms';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnBannerActionDirective, TnBannerComponent, TnButtonComponent, TnCheckboxComponent, TnChipInputComponent,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioGroupComponent, TnSelectComponent,
  TnTestIdDirective, TnTooltipDirective,
  type TnSelectOption, TnFilePickerComponent,
} from '@truenas/ui-components';
import {
  filter, map, merge, Observable, startWith, switchMap,
} from 'rxjs';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import {
  PremiumFeatureDirective,
} from 'app/directives/premium-feature/premium-feature.directive';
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
import {
  S3AuditMask, S3Bucket, S3BucketCreate, toS3Bucket, toS3BucketCreateArgs, toS3BucketUpdateArgs,
} from 'app/interfaces/s3.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  advancedModeOptionLabels, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { S3BucketRecoverFormComponent } from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { createS3GrantFormGroup, S3GrantFormGroup, toS3Grants } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-form-group';
import { S3GrantsListComponent } from 'app/pages/sharing/s3/s3-grants-list/s3-grants-list.component';
import { s3BucketNamePattern } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import { s3UserDirectoryOptions, s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

@Component({
  selector: 'ix-s3-bucket-form',
  templateUrl: './s3-bucket-form.component.html',
  styleUrls: ['./s3-bucket-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    PremiumFeatureDirective,
    RequiresRolesDirective,
    ReactiveFormsModule,
    TnBannerComponent,
    TnBannerActionDirective,
    TnButtonComponent,
    TnTooltipDirective,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    TnSelectComponent,
    IxUserComboboxComponent,
    S3GrantsListComponent,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class S3BucketFormComponent extends IxFormHostForm implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialog = inject(DialogService);
  private snackbar = inject(SnackbarService);
  private errorHandler = inject(ErrorHandlerService);
  private fb = inject(NonNullableFormBuilder);
  private translate = inject(TranslateService);
  private entitlements = inject(EntitlementsService);
  private datasetService = inject(DatasetService);
  private validatorsService = inject(IxValidatorsService);
  private formPanel = inject(FormSidePanelService);
  private store$ = inject(Store<AppState>);
  private destroyRef = inject(DestroyRef);

  /** Bucket being edited; absent when adding. Supplied by the `<tn-side-panel>` host. */
  readonly bucket = input<S3Bucket | undefined>(undefined);

  readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly helptext = helptextSharingS3;
  protected readonly InputType = InputType;

  protected readonly isNew = computed(() => !this.bucket());
  protected readonly isAdvancedMode = signal(false);

  /**
   * Auditing and versioning are licensed features, decided by middleware's entitlement engine
   * rather than by the chassis — `S3_AUDIT` and `S3_VERSIONING` are key-only rules, so an
   * appliance and a community system with the same key are both entitled.
   *
   * Object lock rides on versioning: it is implemented with it, and middleware refuses to turn
   * versioning on without the key, so a bucket cannot be locked without it either.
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
  /**
   * `pool.filesystem_choices` names datasets relative to no root (`tank/child`), so the pickers browse from an
   * empty root rather than /mnt: under /mnt the picker clamps `tank` to /mnt and never opens a pool.
   */
  protected readonly rootNodes = [emptyRootNode];
  protected readonly ownerDirectoryOptions = s3UserDirectoryOptions;
  protected readonly userFormPreset = s3UserFormPreset;

  protected readonly layoutOptions = mapToOptions(s3BucketLayoutLabels, this.translate);

  private readonly permissionsModelBaseOptions = mapToOptions(s3PermissionsModelLabels, this.translate);
  protected readonly objectOwnershipOptions = mapToOptions(s3ObjectOwnershipLabels, this.translate);
  private readonly versioningBaseOptions = mapToOptions(s3VersioningLabels, this.translate);
  protected readonly multipartEtagOptions = mapToOptions(s3MultipartEtagLabels, this.translate);
  protected readonly objectLockModeOptions: TnSelectOption<S3ObjectLockMode | null>[] = [
    { label: this.translate.instant('No default rule'), value: null },
    ...mapToOptions(s3ObjectLockModeLabels, this.translate),
  ];

  protected readonly auditModeOptions = mapToOptions(s3AuditModeLabels, this.translate);
  protected readonly auditOverflowOptions: TnSelectOption<S3AuditOverflow | null>[] = [
    { label: this.translate.instant('Use service default'), value: null },
    ...mapToOptions(s3AuditOverflowLabels, this.translate),
  ];

  protected readonly auditActionOptions = toSignal(
    this.api.call('sharing.s3.audit_choices').pipe(choicesToOptions()),
    { initialValue: [] },
  );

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
    // Every validator on a field that is only rendered in some state is gated on that state: a
    // stale error on a hidden control would disable Save with nothing on screen to fix.
    snapshot_versions_max: [64, [
      this.validatorsService.validateOnCondition(
        (control) => !!(control.parent?.get('snapshot_versions')?.value as string[] | undefined)?.length,
        Validators.compose([Validators.required, Validators.min(1)]),
      ),
    ]],
    object_lock: [false],
    object_lock_default_mode: [null as S3ObjectLockMode | null],
    object_lock_default_days: [null as number | null, [
      // A default retention rule needs both a mode and a period, and only exists while object lock is on:
      // the payload ignores the mode otherwise.
      this.validatorsService.validateOnCondition(
        (control) => !!control.parent?.get('object_lock')?.value
          && !!control.parent?.get('object_lock_default_mode')?.value,
        Validators.compose([Validators.required, Validators.min(1), Validators.max(36500)]),
      ),
    ]],
    multipart_etag: [S3MultipartEtag.Minted],
    audit_mode: [S3AuditMode.Inherit],
    audit_actions: [[] as string[]],
    audit_overflow: [null as S3AuditOverflow | null],
  });

  /**
   * The dataset is the bucket's identity and cannot change after creation, so it is shown read-only.
   */
  protected readonly datasetControl = new FormControl({ value: '', disabled: true });

  /**
   * `getRawValue()` rather than the emitted value: a disabled control is omitted from
   * `valueChanges`, and controls here are disabled to hold a one-way field (object lock) rather
   * than to drop it. Reading the emitted value would make `isObjectLockOn()` go false the moment
   * the latch disabled the box, and the sections that depend on it would follow.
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
    if (!this.isNew()) {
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
    if (!this.isNew()) {
      return null;
    }
    const { parent_dataset: parent, name } = this.formValue();
    const dataset = `${parent}/${name}`;
    return parent && name && this.isRecoverable(dataset) ? dataset : null;
  });

  /**
   * Hands the panel over to the recover form, scoped to that dataset. Swapped in place, so the opener's
   * `onSuccess` reloads its list once the bucket is back, as it would after a create.
   */
  protected recoverDeletedBucket(dataset: string): void {
    this.formPanel.swap(S3BucketRecoverFormComponent, {
      title: this.translate.instant('Recover S3 Bucket'),
      saveLabel: T('Recover'),
      inputs: { dataset },
    });
  }

  protected readonly isMultiprotocol = computed(() => {
    return this.formValue().permissions_model === S3PermissionsModel.Multiprotocol;
  });

  /**
   * Object lock drives versioning (checking it turns versioning on) and is ruled out only by the
   * Multiprotocol model, where another protocol could rewrite a locked object. It deliberately ignores
   * the versioning entitlement: turning false clears the control, but a bucket that already has object
   * lock must keep it, because middleware latches it on the dataset and gates only the transition.
   */
  protected readonly canUseObjectLock = computed(() => !this.isMultiprotocol());

  /**
   * Multiprotocol first, though both can be true at once: it is the reason `canUseObjectLock`
   * actually cleared and disabled the control, and the one the user can do something about.
   */
  protected readonly objectLockHint = computed(() => {
    if (this.objectLockIsLatched()) {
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

  /**
   * The deliberate way out of versioning, offered beside the option it unlocks.
   *
   * `sharing.s3.update` refuses a return to OFF because the versions the bucket has accumulated
   * cannot survive it, so middleware exposes this separately and the confirmation asks for the
   * destruction explicitly rather than for a yes. It applies at once, independently of this form:
   * the bucket is already saved, and there is nothing here to submit it with.
   */
  protected forceDisableVersioning(): void {
    const bucket = this.bucket();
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
        // of anything else would send that, re-enabling versioning on the bucket whose history this
        // just destroyed. Nothing is left to submit here: the change has already been applied.
        this.closed.emit(true);
      },
      // Shown rather than swallowed: middleware also refuses a bucket whose dataset root carries
      // the object-lock latch even when the row does not say so, and that reason is worth reading.
      error: (error: unknown) => this.errorHandler.showErrorModal(error),
    });
  }

  protected readonly isObjectLockOn = computed(() => !!this.formValue().object_lock);

  /** Whether any snapshot is selected: the listing limit applies to a selection and renders only beside one. */
  protected readonly hasSnapshotVersions = computed(() => !!this.formValue().snapshot_versions.length);

  /** Multiprotocol cannot be picked while object lock is on, for the same reason. */
  protected readonly permissionsModelOptions = computed<TnSelectOption<S3PermissionsModel>[]>(() => {
    return this.permissionsModelBaseOptions.map((option) => ({
      ...option,
      disabled: this.isObjectLockOn() && option.value === S3PermissionsModel.Multiprotocol,
    }));
  });

  /**
   * Whether middleware would refuse a return to OFF: it gates the *transition*, so the stored value
   * decides, not what the form currently shows. A bucket that arrived versioned can move between
   * Enabled and Suspended but never back, since its stored versions would go unreachable.
   * `sharing.s3.force_disable_versioning` is the deliberate way through, and it lives in the list.
   */
  private readonly versioningIsOneWay = computed(() => {
    const stored = this.bucket()?.versioning;
    return !!stored && stored !== S3Versioning.Off;
  });

  /**
   * Object lock is latched on the dataset root and middleware refuses to lower it — "Object lock
   * cannot be disabled once enabled". So a bucket that arrived locked shows the box ticked and
   * held, rather than letting it be unticked into a save that can only fail.
   *
   * Held at the view rather than by disabling the FormControl: a disabled control drops out of
   * `valueChanges`, which `isObjectLockOn()` reads, and the section below it would then behave as
   * though object lock were off.
   */
  protected readonly objectLockIsLatched = computed(() => !!this.bucket()?.object_lock);

  /**
   * Whether to show the destructive way out of versioning, beside the option it unlocks.
   *
   * Shown on a locked bucket too, disabled — middleware refuses those, and an absent button
   * cannot say why. The reason belongs where someone looks for the action.
   */
  protected readonly canForceDisableVersioning = computed(() => this.versioningIsOneWay());

  /** Off is offered but refused on such a bucket, the way Multiprotocol is under object lock. */
  protected readonly versioningOptions = computed<TnSelectOption<S3Versioning>[]>(() => {
    return this.versioningBaseOptions.map((option) => ({
      ...option,
      disabled: this.versioningIsOneWay() && option.value === S3Versioning.Off,
    }));
  });

  protected readonly versioningHint = computed(() => {
    // The latch first: "kept enabled while object lock is on" would suggest that turning the lock
    // off frees it, and a latched lock can never be turned off.
    if (this.objectLockIsLatched()) {
      return this.translate.instant(this.helptext.versioningOneWayLockedHint);
    }
    if (this.isObjectLockOn()) {
      return this.translate.instant(this.helptext.versioningLockedHint);
    }
    if (!this.versioningIsOneWay()) {
      return '';
    }
    // Said in the form rather than left to the save: the select is where someone goes to turn it
    // off, and middleware's refusal would otherwise be the first they hear of it.
    return this.translate.instant(this.bucket()?.object_lock
      ? this.helptext.versioningOneWayLockedHint
      : this.helptext.versioningOneWayHint);
  });

  protected readonly objectOwnershipHint = computed(() => {
    return this.isMultiprotocol() ? this.translate.instant(this.helptext.objectOwnershipMultiprotocolHint) : '';
  });

  /** Controls that only render in advanced mode. */
  private readonly advancedControls = [
    'permissions_model', 'object_ownership', 'grants', 'versioning', 'snapshot_versions', 'snapshot_versions_max',
    'multipart_etag', 'audit_mode', 'audit_actions', 'audit_overflow',
  ] as const;

  private readonly formStatus = toSignal(this.form.statusChanges.pipe(startWith(this.form.status)));

  /**
   * Whether any advanced field currently fails validation. Save is gated on the whole form, so
   * switching to basic mode with one of these invalid would leave Save disabled with nothing on
   * screen to fix; the toggle stays disabled until the field is corrected instead.
   */
  protected readonly hasInvalidAdvancedField = computed(() => {
    this.formStatus();
    return this.advancedControls.some((name) => this.form.controls[name].invalid);
  });

  /**
   * The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). Same shape as
   * `advancedModeFooterAction`, plus the guard above.
   */
  private readonly advancedToggle = computed<SidePanelFooterAction[]>(() => [{
    label: this.isAdvancedMode() ? advancedModeOptionLabels.basic : advancedModeOptionLabels.advanced,
    ariaLabel: this.isAdvancedMode() ? advancedModeOptionLabels.showBasic : advancedModeOptionLabels.showAdvanced,
    testId: 'toggle-advanced-options',
    disabled: () => this.isAdvancedMode() && this.hasInvalidAdvancedField(),
    onClick: () => this.isAdvancedMode.update((isAdvanced) => !isAdvanced),
  }]);

  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  ngOnInit(): void {
    const bucket = this.bucket();
    if (bucket) {
      this.setBucketForEdit(bucket);
    } else {
      this.setupExistingDatasetCheck();
    }
    this.setupObjectLockDependency();
    this.setupObjectOwnershipDependency();
    if (!bucket) {
      this.setupLayoutDependency();
    }
  }

  protected handleSubmit = (_: FormSubmitEvent): SubmitResult => {
    const payload = this.buildPayload();
    const bucket = this.bucket();

    const saveBucket$ = (options: PathConflictOptions): Observable<S3Bucket> => {
      if (bucket) {
        const { dataset, layout, ...update } = payload;
        return this.api.call('sharing.s3.update', [bucket.id, toS3BucketUpdateArgs(update), options])
          .pipe(map(toS3Bucket));
      }
      return this.api.call('sharing.s3.create', [toS3BucketCreateArgs(payload), options]).pipe(map(toS3Bucket));
    };

    // Only an enabled bucket is a consumer of its dataset, which an existing bucket cannot change.
    const dataset = bucket ? bucket.dataset : payload.dataset;
    const options$ = this.pathConflicts.confirmConflictsWhen(
      Boolean(payload.enabled && dataset),
      () => this.api.call('sharing.s3.path_compatibility_checks', [[dataset]]),
    );
    const request$ = options$.pipe(switchMap((options) => saveBucket$(options)));

    return {
      request$,
      successMessage: this.isNew()
        ? this.translate.instant('S3 bucket created')
        : this.translate.instant('S3 bucket updated'),
      onSuccess: () => {
        this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.S3 }));
      },
    };
  };

  private setupExistingDatasetCheck(): void {
    this.api.call('pool.filesystem_choices').pipe(takeUntilDestroyed(this.destroyRef)).subscribe((datasets) => {
      this.existingDatasets.set(datasets);
      this.form.controls.name.updateValueAndValidity();
      this.scanForDeletedBucketOnClash();
    });

    // The check spans two fields, so a parent change has to re-run the name's validators.
    this.form.controls.parent_dataset.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.name.updateValueAndValidity();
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
    return this.isNew() && nameControl.parent?.get('layout')?.value !== S3BucketLayout.Dataset;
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
      controls.name.updateValueAndValidity();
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
    this.datasetControl.setValue(bucket.dataset);
    this.form.controls.parent_dataset.disable();
  }

  private setupObjectLockDependency(): void {
    this.syncObjectLockAvailability();
    this.syncVersioningLock(this.form.controls.object_lock.value);
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncObjectLockAvailability();
    });
    // Turning object lock on leaves the default retention mode alone. No default rule is middleware's
    // default and what backup software such as Veeam expects, since it sets retention per object itself;
    // a Compliance rule picked for the user would make every new object undeletable for its period.
    this.form.controls.object_lock.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((objectLock) => {
      this.syncVersioningLock(objectLock);
    });
    // The gated validators above read sibling controls, so the switches they depend on re-run them.
    merge(
      this.form.controls.object_lock.valueChanges,
      this.form.controls.object_lock_default_mode.valueChanges,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.object_lock_default_days.updateValueAndValidity();
    });
    this.form.controls.snapshot_versions.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.snapshot_versions_max.updateValueAndValidity();
    });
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

  private syncObjectLockAvailability(): void {
    const control = this.form.controls.object_lock;
    // Latched buckets keep the box ticked and inert: middleware refuses to lower object lock, so
    // offering the untick would only produce a save that fails.
    if (this.objectLockIsLatched()) {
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
      this.form.controls.object_lock_default_days.updateValueAndValidity();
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
      // The listing limit only applies beside a selection; without one the field is hidden and its
      // validators are off, so send the value the bucket already has rather than whatever was left behind.
      snapshot_versions_max: values.snapshot_versions.length
        ? values.snapshot_versions_max
        : (this.bucket()?.snapshot_versions_max ?? 64),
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
