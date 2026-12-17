import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal, viewChild, inject, input, computed,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { apply, form, hidden } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateService } from '@ngx-translate/core';
import {
  catchError, combineLatest, filter, forkJoin, map, Observable, of, switchMap, throwError,
} from 'rxjs';
import { DatasetEncryptionType, DatasetPreset } from 'app/enums/dataset.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset, DatasetCreate, DatasetUpdate } from 'app/interfaces/dataset.interface';
import { SmbSharePurpose } from 'app/interfaces/smb-share.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import {
  advancedModeFooterAction, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  datasetFormFieldsMap, DatasetFormModel, editDatasetFormModel, newDatasetFormModel, newQuotasModel,
} from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import { DatasetFormStore } from 'app/pages/datasets/components/dataset-form/dataset-form.store';
import {
  EncryptionSectionComponent, encryptionPayload, encryptionSchema, parentHasPassphrase,
} from 'app/pages/datasets/components/dataset-form/sections/encryption-section/encryption-section.component';
import {
  canCreateNfs, canCreateSmb, datasetPresetSchema, NameAndOptionsSectionComponent, nameAndOptionsPayload,
  nameAndOptionsSchema,
} from 'app/pages/datasets/components/dataset-form/sections/name-and-options-section/name-and-options-section.component';
import {
  OtherOptionsSectionComponent, otherOptionsPayload, otherOptionsSchema,
} from 'app/pages/datasets/components/dataset-form/sections/other-options-section/other-options-section.component';
import {
  QuotasSectionComponent, quotasPayload, quotasSchema,
} from 'app/pages/datasets/components/dataset-form/sections/quotas-section/quotas-section.component';
import { DatasetFormService } from 'app/pages/datasets/components/dataset-form/utils/dataset-form.service';
import { getDatasetLabel } from 'app/pages/datasets/utils/dataset.utils';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictOptions, PathConflicts, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

/** The saved dataset, paired with whether the user accepted the post-save ACL-editor prompt. */
type SaveDatasetResult = [Dataset, boolean];

/**
 * Closes with the saved dataset, or `null` on the name length/depth bail-out — `FormSidePanelService`
 * reads that falsy payload as a cancel, so openers can safely `open<Dataset>(…)`.
 */
@Component({
  selector: 'ix-dataset-form',
  templateUrl: './dataset-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    NameAndOptionsSectionComponent,
    QuotasSectionComponent,
    EncryptionSectionComponent,
    OtherOptionsSectionComponent,
  ],
  providers: [SignalFormErrors, DatasetFormStore],
})
export class DatasetFormComponent extends IxFormHostForm<Dataset | null, DatasetFormModel> implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private datasetApi = inject(DatasetApiService);
  private dialog = inject(DialogService);
  private datasetFormService = inject(DatasetFormService);
  private router = inject(Router);
  private errorHandler = inject(ErrorHandlerService);
  private serverErrors = inject(SignalFormErrors);
  private formStore = inject(DatasetFormStore);
  private formatter = inject(IxFormatterService);
  private translate = inject(TranslateService);
  private store$ = inject<Store<AppState>>(Store);

  private destroyRef = inject(DestroyRef);

  /** Create/edit parameters supplied by the `<tn-side-panel>` host. */
  readonly params = input.required<{ datasetId: string; isNew: boolean }>();

  private otherOptionsSection = viewChild.required(OtherOptionsSectionComponent);

  readonly requiredRoles = [Role.DatasetWrite];

  protected isLoading = signal(false);
  protected readonly isAdvancedMode = signal(false);

  protected readonly parentDataset = signal<Dataset | undefined>(undefined);
  protected readonly existingDataset = signal<Dataset | undefined>(undefined);

  /**
   * Taken from the host's params rather than `!existingDataset()`: that record only lands once the
   * edit load resolves, so deriving from it would report "new" for the whole load and mount (then
   * immediately tear down) the create-only sections.
   */
  protected readonly isNew = computed(() => this.params().isNew);

  private readonly model = signal<DatasetFormModel>(newDatasetFormModel());

  /**
   * One model for every section (see `docs/devs/signal-forms.md`, "A form split into sections"). Quotas
   * count only while their section is on screen (create, advanced mode); Encryption counts on every create,
   * even in basic mode where its fields are not shown, since its payload is part of every create.
   */
  protected readonly form = form(this.model, (path) => {
    apply(path.nameAndOptions, (group) => nameAndOptionsSchema(group, {
      parent: () => this.parentDataset(),
      existing: () => this.existingDataset(),
    }));
    hidden(path.preset, { when: () => !this.isNew() });
    apply(path.preset, (group) => datasetPresetSchema(group, {
      shareType: () => this.model().nameAndOptions.share_type,
    }));
    hidden(path.quotas, { when: () => !this.isNew() || !this.isAdvancedMode() });
    apply(path.quotas, quotasSchema);
    hidden(path.encryption, { when: () => !this.isNew() });
    apply(path.encryption, (group) => encryptionSchema(group, { parent: () => this.parentDataset() }));
    apply(path.otherOptions, (group) => otherOptionsSchema(group, this.formStore));
    this.serverErrors.apply(path);
  });

  protected readonly datasetPreset = computed(() => this.model().nameAndOptions.share_type);

  /**
   * The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). `testId`
   * pins the `data-test` value this form's in-body toggle already ships with.
   */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode, {
    testId: 'toggle-advanced',
    onToggle: (isAdvanced) => {
      if (!isAdvanced) {
        // Leaving advanced unmounts the quotas section; coming back starts it afresh, as the Reactive
        // section did when it remounted with its own new group.
        this.form.quotas().value.set(newQuotasModel());
      }
    },
  });

  /**
   * A getter because `HostedSidePanelForm` types `footerActions` as a plain array. Create only: on
   * edit, quotas and encryption are create-only and Other Options is advanced-only, so switching
   * back to basic would leave nothing on screen but the disabled Name field.
   */
  get footerActions(): SidePanelFooterAction[] {
    return this.isNew() ? this.advancedToggle() : [];
  }

  /** Mountpoint to open the ACL editor at, set only when the post-save ACL prompt was accepted. */
  private aclEditorPath: string | undefined;

  /**
   * An edit panel whose load in {@link setForEdit} failed. Blocks Save: the Name field stays enabled
   * until `existing` lands, so the user could otherwise fill in a name, satisfy every section, and
   * submit a create payload rooted at the pool from an edit panel.
   */
  protected readonly isMissingEditRecord = computed(() => !this.isNew() && !this.existingDataset());

  /**
   * A create panel whose parent load in {@link setForNew} failed. Blocks Save: a create is filed
   * under `${parent.name}/${name}`, so submitting without one asks for `undefined/my-dataset`.
   */
  protected readonly isMissingParent = computed(() => this.isNew() && !this.parentDataset());

  ngOnInit(): void {
    const { isNew } = this.params();

    if (isNew) {
      this.setForNew();
    } else {
      this.setForEdit();
    }
  }

  private setForNew(): void {
    this.isLoading.set(true);

    this.datasetFormService.checkAndWarnForLengthAndDepth(this.params().datasetId).pipe(
      filter((isValidLengthAndDepth) => {
        if (!isValidLengthAndDepth) {
          // Falsy payload — the host reads it as a cancel and just closes the panel.
          this.isLoading.set(false);
          this.closed.emit(null);
        }
        return isValidLengthAndDepth;
      }),
      // The new dataset's name must not repeat a sibling's, so read the parent's children too.
      switchMap(() => this.datasetFormService.loadDataset(this.params().datasetId, { withChildren: true })),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (dataset) => {
        this.parentDataset.set(dataset);
        if (parentHasPassphrase(dataset)) {
          // A passphrase-encrypted parent takes passphrase-encrypted children only.
          this.form.encryption.encryption_type().value.set(DatasetEncryptionType.Passphrase);
        }
        this.isLoading.set(false);
      },
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  private setForEdit(): void {
    // Edit renders Other Options only in advanced mode (quotas/encryption stay create-only), so a
    // basic-mode edit panel would show nothing but the disabled Name field. Start expanded.
    this.isAdvancedMode.set(true);

    const requests = [
      this.datasetFormService.loadDataset(this.params().datasetId),
    ];

    const parentId = this.params().datasetId.split('/').slice(0, -1).join('/');
    if (parentId) {
      requests.push(this.datasetFormService.loadDataset(parentId));
    }

    this.isLoading.set(true);

    forkJoin(requests).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: ([existingDataset, parent]) => {
        this.model.update((model) => editDatasetFormModel(
          model,
          existingDataset,
          parent,
          (size) => this.formatter.convertHumanStringToNum(size),
        ));
        this.existingDataset.set(existingDataset);
        this.parentDataset.set(parent);
        this.isLoading.set(false);
      },
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  protected onSwitchToAdvanced(): void {
    this.isAdvancedMode.set(true);
  }

  protected handleSubmit = (): SubmitResult<Dataset, SaveDatasetResult> => {
    const payload = this.preparePayload();
    const existingDataset = this.existingDataset();

    let request$: Observable<Dataset>;
    let shareOptions$: Observable<PathConflictOptions> = of({ force_path_conflicts: false });
    if (this.isNew()) {
      // Asked before the dataset is created, so declining leaves nothing behind.
      shareOptions$ = this.confirmSharePathConflicts((payload as DatasetCreate).name);
      request$ = this.datasetApi.createDataset(payload as DatasetCreate);
    } else if (existingDataset) {
      request$ = this.datasetApi.updateDataset(existingDataset.id, payload as DatasetUpdate);
    } else {
      // Unreachable — `isMissingEditRecord` keeps Save disabled until the edit load lands. An
      // erroring request$ rather than a `throw` (which `onFormSubmit` calls outside its try-less
      // subscribe, so it would escape to the global ErrorHandler) and rather than falling back to
      // create, which would file a stray dataset from an edit panel.
      request$ = throwError(() => new Error('Cannot save: the dataset being edited was not loaded.'));
    }

    return {
      request$: shareOptions$.pipe(switchMap((shareOptions) => this.saveDataset(request$, shareOptions))),
      // Owned by the form, not its openers, so every entry point confirms identically.
      successMessage: ([savedDataset, shouldGoToAclEditor]) => {
        // Accepting the ACL prompt navigates away; a toast about the dataset would land on a page
        // the user has already left.
        if (shouldGoToAclEditor) {
          return null;
        }
        return this.isNew()
          ? this.translate.instant('Dataset «{name}» created.', { name: getDatasetLabel(savedDataset) })
          : this.translate.instant('Dataset «{name}» updated.', { name: getDatasetLabel(savedDataset) });
      },
      onSuccess: ([savedDataset, shouldGoToAclEditor]) => this.onSaved(savedDataset, shouldGoToAclEditor),
      closeWith: ([savedDataset]) => savedDataset,
      // Middleware names fields by their leaf (`pool_dataset_create.quota`); each lives in a section's group,
      // so a duplicate name or an out-of-range quota is mapped to the field that caused it. Anything that
      // can't be placed still falls back to an error modal.
      onError: (error: unknown) => {
        this.serverErrors.handleValidationErrors(error, datasetFormFieldsMap);
        return true;
      },
    };
  };

  /** Runs the post-save chain: optional SMB/NFS shares, then the parent-ACL prompt. */
  private saveDataset(request$: Observable<Dataset>, shareOptions: PathConflictOptions): Observable<SaveDatasetResult> {
    return request$.pipe(
      switchMap((dataset) => this.createSmb(dataset, shareOptions)),
      switchMap((dataset) => this.createNfs(dataset, shareOptions)),
      switchMap((dataset) => {
        return this.checkForAclOnParent().pipe(
          switchMap((isAcl): Observable<SaveDatasetResult> => {
            return combineLatest([of(dataset), isAcl ? this.aclDialog() : of(false)]);
          }),
        );
      }),
    );
  }

  private onSaved(savedDataset: Dataset, shouldGoToAclEditor: boolean): void {
    const { nameAndOptions, preset } = this.model();
    if (canCreateSmb(nameAndOptions.share_type) && preset.create_smb) {
      this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }));
    }
    if (canCreateNfs(nameAndOptions.share_type) && preset.create_nfs) {
      this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }));
    }

    this.aclEditorPath = shouldGoToAclEditor ? savedDataset.mountpoint : undefined;
  }

  /**
   * Forwards the `closeWith` payload to the opener, then navigates to the ACL editor if the
   * post-save prompt was accepted. In that branch the opener's `onSuccess` may never run — the host
   * resolves the payload on panel teardown, by which point `router.navigate` has destroyed the
   * opener. Intended: we're leaving the page anyway, and it matches the pre-migration behaviour.
   */
  protected onFormClosed(savedDataset: Dataset): void {
    this.closed.emit(savedDataset);

    if (this.aclEditorPath) {
      this.router.navigate(['/', 'datasets', 'acl', 'edit'], {
        queryParams: { path: this.aclEditorPath },
      });
    }
  }

  private preparePayload(): DatasetCreate | DatasetUpdate {
    const value = this.model();
    const parent = this.parentDataset();
    const otherOptions = otherOptionsPayload(
      activeValue(this.form.otherOptions),
      this.otherOptionsSection().tierEnabled(),
    );

    if (!this.isNew()) {
      return {
        ...nameAndOptionsPayload(value.nameAndOptions, parent, this.existingDataset()),
        ...otherOptions,
      } as DatasetUpdate;
    }

    return {
      ...nameAndOptionsPayload(value.nameAndOptions, parent, undefined),
      ...encryptionPayload(value.encryption),
      ...otherOptions,
      ...(this.isAdvancedMode() ? quotasPayload(value.quotas) : {}),
    } as DatasetCreate;
  }

  private checkForAclOnParent(): Observable<boolean> {
    const parentDataset = this.parentDataset();
    if (!parentDataset) {
      return of(false);
    }

    const parentPath = `/mnt/${parentDataset.id}`;
    return this.api.call('filesystem.stat', [parentPath]).pipe(map((stat) => stat.acl));
  }

  private aclDialog(): Observable<boolean> {
    return this.dialog.confirm({
      title: this.translate.instant(helptextDatasetForm.afterSubmitDialog.title),
      message: this.translate.instant(helptextDatasetForm.afterSubmitDialog.message),
      hideCheckbox: true,
      buttonText: this.translate.instant(helptextDatasetForm.afterSubmitDialog.actionBtn),
      cancelText: this.translate.instant(helptextDatasetForm.afterSubmitDialog.cancelBtn),
    });
  }

  /**
   * The shares the form creates on a new dataset can land inside a path an app or a container uses, so the user is
   * warned before anything is created. SMB and NFS shares conflict with the same consumers, so one prompt covers both.
   */
  private confirmSharePathConflicts(datasetName: string): Observable<PathConflictOptions> {
    const { nameAndOptions, preset } = this.model();
    const path = `${mntPath}/${datasetName}`;
    const checks: Observable<PathConflicts>[] = [];
    if (preset.create_smb && canCreateSmb(nameAndOptions.share_type)) {
      checks.push(this.api.call('sharing.smb.path_compatibility_checks', [[path]]));
    }
    if (preset.create_nfs && canCreateNfs(nameAndOptions.share_type)) {
      checks.push(this.api.call('sharing.nfs.path_compatibility_checks', [[path]]));
    }
    if (!checks.length) {
      return of({ force_path_conflicts: false });
    }

    return this.pathConflicts.confirmConflicts(forkJoin(checks).pipe(
      map((results) => ({
        [path]: results.flatMap((result) => result[path] ?? []),
      })),
    ));
  }

  private createSmb(dataset: Dataset, options: PathConflictOptions): Observable<Dataset> {
    const { nameAndOptions, preset } = this.model();
    if (!this.isNew() || !preset.create_smb || !canCreateSmb(nameAndOptions.share_type)) {
      return of(dataset);
    }
    const isMultiprotocol = nameAndOptions.share_type === DatasetPreset.Multiprotocol;
    return this.api.call('sharing.smb.create', [{
      name: preset.smb_name,
      path: `${mntPath}/${dataset.id}`,
      ...(isMultiprotocol ? { purpose: SmbSharePurpose.MultiProtocolShare } : {}),
    }, options]).pipe(
      switchMap(() => of(dataset)),
      catchError((error: unknown) => this.rollBack(dataset, error)),
    );
  }

  private createNfs(dataset: Dataset, options: PathConflictOptions): Observable<Dataset> {
    const { nameAndOptions, preset } = this.model();
    if (!this.isNew() || !preset.create_nfs || !canCreateNfs(nameAndOptions.share_type)) {
      return of(dataset);
    }
    return this.api.call('sharing.nfs.create', [{
      path: `${mntPath}/${dataset.id}`,
    }, options]).pipe(
      switchMap(() => of(dataset)),
      catchError((error: unknown) => this.rollBack(dataset, error)),
    );
  }

  private rollBack(dataset: Dataset, error: unknown): Observable<Dataset> {
    return this.datasetApi.deleteDataset(dataset.id).pipe(
      switchMap(() => {
        throw error;
      }),
    );
  }
}
