import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach, disabled, form, hidden, max, maxLength, min, minLength, pattern, required, SchemaPath, validate,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnBannerActionDirective, TnBannerComponent, TnButtonComponent, TnCheckboxComponent, TnChipInputComponent,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioGroupComponent, TnSelectComponent,
  TnTestIdDirective, TnTooltipDirective,
  type TnSelectOption, TnFilePickerComponent,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import {
  filter, map, Observable, switchMap,
} from 'rxjs';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import {
  PremiumFeatureDirective,
} from 'app/directives/premium-feature/premium-feature.directive';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import {
  S3AuditMode,
  S3AuditOverflow,
  S3BucketLayout,
  S3ObjectLockMode,
  S3ObjectOwnership,
  S3PermissionsModel,
  S3Versioning,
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
  S3Bucket, S3BucketCreate, toS3Bucket, toS3BucketCreateArgs, toS3BucketUpdateArgs,
} from 'app/interfaces/s3.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  advancedModeOptionLabels, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  defaultSnapshotVersionsMax, editBucketModel, formToAuditMask, newBucketModel, S3BucketFormModel,
} from 'app/pages/sharing/s3/s3-bucket-form/s3-bucket-form.model';
import { S3BucketRecoverFormComponent } from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { s3GrantRowRules, s3GrantRowsToGrants } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-row';
import { S3GrantsFieldListComponent } from 'app/pages/sharing/s3/s3-grants-list/s3-grants-field-list.component';
import { s3BucketNamePattern } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import { s3UserDirectoryOptions, s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

/**
 * `/mnt/tank/data/` and `tank/data/` to `tank/data`. Anything still starting with a slash, `/mnt` itself included,
 * is left as it is for the validator to judge.
 */
function typedPathToDataset(value: string): string {
  const prefix = `${mntPath}/`;
  const dataset = value.startsWith(prefix) && value.length > prefix.length ? value.slice(prefix.length) : value;
  return dataset.startsWith('/') ? dataset : dataset.replace(/\/+$/, '');
}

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
    signalFormImports,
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
    S3GrantsFieldListComponent,
    TranslateModule,
    TnTestIdDirective,
  ],
  providers: [SignalFormErrors],
})
export class S3BucketFormComponent extends IxFormHostForm<boolean, S3BucketFormModel> implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialog = inject(DialogService);
  private snackbar = inject(SnackbarService);
  private errorHandler = inject(ErrorHandlerService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private entitlements = inject(EntitlementsService);
  private datasetService = inject(DatasetService);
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

  private readonly model = signal<S3BucketFormModel>(newBucketModel());

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    minLength(path.name, 3);
    maxLength(path.name, 63);
    pattern(path.name, s3BucketNamePattern);
    // Two messages for one clash: a deleted bucket's dataset is worth recovering rather than renaming around.
    // Both are about the dataset a new bucket creates, so an existing dataset's bucket name is free of them.
    validate(path.name, () => {
      const dataset = this.newDataset();
      if (!dataset) {
        return null;
      }
      if (this.isRecoverable(dataset)) {
        return { kind: 'deletedBucket', message: this.translate.instant(this.helptext.deletedBucketNameError) };
      }
      return this.existingDatasets().includes(dataset)
        ? {
            kind: 'datasetExists',
            message: this.translate.instant(
              'A dataset with this name already exists under the selected parent dataset.',
            ),
          }
        : null;
    });

    // Exactly one of these two is shown while adding, by layout. An edited bucket shows its dataset, read-only.
    hidden(path.parent_dataset, { when: () => !this.isNew() || this.isExistingDataset() });
    this.validateDatasetPicker(path.parent_dataset);
    hidden(path.dataset, { when: () => this.isNew() && !this.isExistingDataset() });
    disabled(path.dataset, { when: () => !this.isNew() });
    this.validateDatasetPicker(path.dataset);

    required(path.owner);
    applyEach(path.grants, s3GrantRowRules);

    // Every rule on a field that is only rendered in some state is gated on that state: a stale error on a
    // hidden field would disable Save with nothing on screen to fix.
    hidden(path.snapshot_versions_max, { when: () => !this.hasSnapshotVersions() });
    required(path.snapshot_versions_max);
    min(path.snapshot_versions_max, 1);

    // A default retention rule needs both a mode and a period, and only exists while object lock is on:
    // the payload ignores the mode otherwise.
    hidden(path.object_lock_default_days, {
      when: ({ valueOf }) => !valueOf(path.object_lock) || !valueOf(path.object_lock_default_mode),
    });
    required(path.object_lock_default_days);
    min(path.object_lock_default_days, 1);
    max(path.object_lock_default_days, 36500);

    // Held, not dropped: the model keeps their values, see `settle`.
    disabled(path.object_lock, { when: () => this.objectLockIsLatched() || !this.canUseObjectLock() });
    disabled(path.versioning, { when: () => this.isObjectLockOn() });
    disabled(path.object_ownership, { when: () => this.isMultiprotocol() });

    this.serverErrors.apply(path);
  });

  constructor() {
    super();
    effect(() => {
      const model = this.model();
      untracked(() => this.settle(model));
    });
    effect(() => {
      if (this.existingDatasets().includes(this.newDataset())) {
        untracked(() => this.scanForDeletedBuckets());
      }
    });
  }

  /**
   * A dataset name never starts with a slash. A typed mount path is turned into its dataset by `settle`, so what
   * is left here is `/`, `/mnt` itself, or a path outside /mnt.
   */
  private validateDatasetPicker(path: SchemaPath<string>): void {
    // Only while adding: the read-only dataset of an edited bucket would otherwise get the required asterisk.
    required(path, { when: () => this.isNew() });
    validate(path, ({ value }) => (value()?.startsWith('/')
      ? {
          kind: 'notADataset',
          message: this.translate.instant('Enter a dataset such as tank/data, or pick one from the tree.'),
        }
      : null));
  }

  /**
   * Serving an existing dataset read-only rather than creating a bucket dataset. Picked when adding and fixed
   * after; an edited bucket reads it from its stored layout. Rules out versioning, object lock and snapshot
   * versions, which middleware refuses on such a bucket.
   */
  protected readonly isExistingDataset = computed(() => this.model().layout === S3BucketLayout.Dataset);

  /**
   * The dataset submitting would create, from the parent and the name; null when nothing would be created or
   * either is still blank.
   */
  private readonly newDataset = computed(() => {
    const { parent_dataset: parent, name } = this.model();
    return this.isNew() && !this.isExistingDataset() && parent && name ? `${parent}/${name}` : null;
  });

  protected readonly datasetHint = computed(() => {
    const dataset = this.newDataset();
    return dataset ? this.translate.instant('Bucket dataset: {dataset}', { dataset }) : '';
  });

  /** The dataset a new bucket would be created on, when it holds a deleted bucket that can be recovered instead. */
  protected readonly deletedBucketDataset = computed(() => {
    const dataset = this.newDataset();
    return dataset && this.isRecoverable(dataset) ? dataset : null;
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
    return this.model().permissions_model === S3PermissionsModel.Multiprotocol;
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

  protected readonly isObjectLockOn = computed(() => !!this.model().object_lock);

  /** Whether any snapshot is selected: the listing limit applies to a selection and renders only beside one. */
  protected readonly hasSnapshotVersions = computed(() => !!this.model().snapshot_versions.length);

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

  /** Fields that only render in advanced mode. */
  private readonly advancedFields = [
    'permissions_model', 'object_ownership', 'grants', 'versioning', 'snapshot_versions', 'snapshot_versions_max',
    'multipart_etag', 'audit_mode', 'audit_actions', 'audit_overflow',
  ] as const;

  /**
   * Whether any advanced field currently fails validation. Save is gated on the whole form, so
   * switching to basic mode with one of these invalid would leave Save disabled with nothing on
   * screen to fix; the toggle stays disabled until the field is corrected instead.
   */
  protected readonly hasInvalidAdvancedField = computed(() => {
    return this.advancedFields.some((name) => this.form[name]().invalid());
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
      this.model.set(editBucketModel(bucket));
    } else {
      this.loadExistingDatasets();
    }
  }

  protected handleSubmit = (): SubmitResult => {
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

  private loadExistingDatasets(): void {
    this.api.call('pool.filesystem_choices').pipe(takeUntilDestroyed(this.destroyRef)).subscribe((datasets) => {
      this.existingDatasets.set(datasets);
    });
  }

  /** Asks once, on the first clash. A failed scan only costs the offer, so it falls back to the plain message. */
  private scanForDeletedBuckets(): void {
    if (this.recoverableDatasets() || this.isScanningForDeletedBuckets) {
      return;
    }

    this.isScanningForDeletedBuckets = true;
    this.api.call('sharing.s3.recoverable_buckets').pipe(
      map((buckets) => new Set(buckets.map((bucket) => bucket.dataset))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (datasets) => this.recoverableDatasets.set(datasets),
      error: () => this.recoverableDatasets.set(new Set()),
    });
  }

  private isRecoverable(dataset: string): boolean {
    return !!this.recoverableDatasets()?.has(dataset);
  }

  /** Whether `settle` last saw an existing dataset picked, so it can tell switching to one from editing one. */
  private wasExistingDataset = false;
  /** What a choice had before another one overrode it, restored when that other one is undone. */
  private permissionsModelBeforeExistingDataset: S3PermissionsModel | null = null;
  private ownershipBeforeMultiprotocol: S3ObjectOwnership | null = null;
  private versioningBeforeLock: S3Versioning | null = null;

  /**
   * Carries a choice over to the fields it decides, in order, since each step can set off the next. What a
   * choice overrode comes back when it is undone, so a check-then-uncheck of object lock in basic mode, where
   * versioning is not even rendered, is a no-op.
   */
  private settle(model: S3BucketFormModel): void {
    const settled = { ...model };

    // The pickers hold dataset names (`tank/data`), but commit typed text verbatim, and a mount path is what
    // people type, often with a trailing slash.
    settled.parent_dataset = typedPathToDataset(settled.parent_dataset);
    settled.dataset = typedPathToDataset(settled.dataset);

    // Multiprotocol is middleware's own default on an existing dataset, since SMB or NFS users own the filesystem
    // permissions.
    const isSwitchingLayout = this.isNew() && this.isExistingDataset() !== this.wasExistingDataset;
    this.wasExistingDataset = this.isExistingDataset();
    if (isSwitchingLayout && this.isExistingDataset()) {
      this.permissionsModelBeforeExistingDataset = settled.permissions_model;
      settled.permissions_model = S3PermissionsModel.Multiprotocol;
    } else if (isSwitchingLayout) {
      settled.permissions_model = this.permissionsModelBeforeExistingDataset ?? settled.permissions_model;
      this.permissionsModelBeforeExistingDataset = null;
    }

    // Multiprotocol rules out object lock, and middleware folds such a bucket to Object Writer ownership
    // whatever it is given: the select shows that rather than a choice that would be overruled.
    if (settled.permissions_model === S3PermissionsModel.Multiprotocol) {
      settled.object_lock = this.objectLockIsLatched();
      if (settled.object_ownership !== S3ObjectOwnership.ObjectWriter) {
        this.ownershipBeforeMultiprotocol = settled.object_ownership;
        settled.object_ownership = S3ObjectOwnership.ObjectWriter;
      }
    } else if (this.ownershipBeforeMultiprotocol !== null) {
      settled.object_ownership = this.ownershipBeforeMultiprotocol;
      this.ownershipBeforeMultiprotocol = null;
    }

    // Object lock requires versioning. The default retention mode is left alone: no default rule is middleware's
    // default and what backup software such as Veeam expects, since it sets retention per object itself; a
    // Compliance rule picked for the user would make every new object undeletable for its period.
    if (settled.object_lock && settled.versioning !== S3Versioning.Enabled) {
      this.versioningBeforeLock = settled.versioning;
      settled.versioning = S3Versioning.Enabled;
    } else if (!settled.object_lock && this.versioningBeforeLock !== null) {
      settled.versioning = this.versioningBeforeLock;
      this.versioningBeforeLock = null;
    }

    // Cleared outright: middleware refuses both on an existing dataset, and their sections are hidden.
    if (isSwitchingLayout && this.isExistingDataset()) {
      settled.versioning = S3Versioning.Off;
      settled.snapshot_versions = [];
    }

    if (!isEqual(settled, model)) {
      this.model.set(settled);
    }
  }

  private buildPayload(): S3BucketCreate {
    const values = this.model();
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
      grants: s3GrantRowsToGrants(values.grants),
      versioning: values.versioning,
      // Independent of `versioning` since NAS-143800: a bucket that was never versioned can still
      // serve its dataset's ZFS snapshots as read-only versions, and needs no entitlement to.
      snapshot_versions: values.snapshot_versions,
      // The listing limit only applies beside a selection; without one the field is hidden and its
      // validators are off, so send the value the bucket already has rather than whatever was left behind.
      snapshot_versions_max: values.snapshot_versions.length
        ? values.snapshot_versions_max
        : (this.bucket()?.snapshot_versions_max ?? defaultSnapshotVersionsMax),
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
      payload.audit = formToAuditMask(values.audit_mode, values.audit_actions);
      payload.audit_overflow = values.audit_overflow;
    }

    return payload;
  }
}
