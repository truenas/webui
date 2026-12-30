// cspell:ignore zvol zvols volsize volblocksize snapdev Snapdev Vdev helptext ngneat rawvalue pbkdf
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, DestroyRef, effect, OnInit, signal, inject, input,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, max, min, minLength, required, SchemaPath, validate,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnButtonToggleComponent, TnButtonToggleGroupComponent, TnCheckboxComponent, TnFormFieldComponent,
  TnFormSectionComponent, TnIconComponent, TnInputComponent, TnSelectComponent, TnTestIdDirective, TnTooltipDirective,
} from '@truenas/ui-components';
import {
  finalize, forkJoin, map, Observable, of, switchMap, throwError,
} from 'rxjs';
import {
  minimumPbkdf2Iterations,
  specialVdevDefaultThreshold,
  specialVdevMaxThreshold,
  specialVdevMinThreshold,
} from 'app/constants/dataset.constants';
import {
  DatasetCaseSensitivity,
  DatasetRecordSize,
  DatasetSnapdev, datasetSnapdevLabels,
  DatasetSync,
  datasetSyncLabels,
  DatasetType,
} from 'app/enums/dataset.enum';
import { deduplicationSettingLabels } from 'app/enums/deduplication-setting.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { OnOff, onOffLabels } from 'app/enums/on-off.enum';
import { Role } from 'app/enums/role.enum';
import { inherit, WithInherit } from 'app/enums/with-inherit.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextZvol } from 'app/helptext/storage/volumes/zvol-form';
import {
  Dataset, DatasetCreate, DatasetUpdate,
} from 'app/interfaces/dataset.interface';
import { Option } from 'app/interfaces/option.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EditableSaveOnEnterDirective } from 'app/modules/forms/editable/editable-save-on-enter/editable-save-on-enter.directive';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { FormSubmitEvent, IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { ApiService } from 'app/modules/websocket/api.service';
import { validateDatasetNameLength } from 'app/pages/datasets/components/dataset-form/utils/name-length-validation';
import {
  VolsizeValidationError,
} from 'app/pages/datasets/components/zvol-form/volsize-validation-error';
import { ZvolFormData, ZvolFormModel } from 'app/pages/datasets/components/zvol-form/zvol-form.interface';
import {
  getDatasetLabel, getUserProperty, transformSpecialSmallBlockSizeForPayload,
} from 'app/pages/datasets/utils/dataset.utils';
import { getNewZvolSync } from 'app/pages/datasets/utils/new-zvol-sync.utils';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { toUpperCaseChoices } from 'app/services/dataset/zfs-resource.utils';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState } from 'app/store';

// volsize values round-trip through the file-size formatter, so a re-saved
// edit can drift by a few bytes. Treat anything within 0.1% of the original
// as unchanged to avoid spurious payload churn.
const volsizeUnchangedRelativeTolerance = 0.001;

function defaultZvolModel(): ZvolFormModel {
  return {
    name: '',
    comments: '',
    volsize: null,
    force_size: false,
    sync: null,
    compression: null,
    deduplication: null,
    sparse: false,
    readonly: null,
    volblocksize: null,
    snapdev: DatasetSnapdev.Hidden,
    special_small_block_size: inherit,
    special_small_block_size_custom: null,
    inherit_encryption: true,
    encryption: true,
    encryption_type: 'key',
    generate_key: true,
    key: '',
    passphrase: '',
    confirm_passphrase: '',
    pbkdf2iters: minimumPbkdf2Iterations,
  };
}

/** ZFS property names in `zfs.resource` errors → zvol form fields. See `handleSaveError`. */
const zvolErrorFields: Record<string, string> = {
  'freenas:description': 'comments',
};

@Component({
  selector: 'ix-zvol-form',
  templateUrl: './zvol-form.component.html',
  styleUrls: ['./zvol-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnButtonToggleGroupComponent,
    TnButtonToggleComponent,
    TranslateModule,
    EditableComponent,
    EditableSaveOnEnterDirective,
    DetailsTableComponent,
    DetailsItemComponent,
    FileSizePipe,
    TnIconComponent,
    TnTestIdDirective,
    TnTooltipDirective,
  ],
  providers: [SignalFormErrors],
})
export class ZvolFormComponent extends IxFormHostForm<Dataset, ZvolFormModel> implements OnInit {
  private formatter = inject(IxFormatterService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private datasetApi = inject(DatasetApiService);
  private dialogService = inject(DialogService);
  private cdr = inject(ChangeDetectorRef);
  private errorHandler = inject(ErrorHandlerService);
  private entitlements = inject(EntitlementsService);
  private serverErrors = inject(SignalFormErrors);
  private store$ = inject<Store<AppState>>(Store);

  private destroyRef = inject(DestroyRef);

  readonly requiredRoles = [Role.DatasetWrite];

  /** Edit/create parameters supplied by the `<tn-side-panel>` host. */
  readonly params = input.required<{ isNew: boolean; parentOrZvolId: string }>();

  protected readonly parentOrZvolId = computed(() => this.params().parentOrZvolId);
  protected readonly isNew = computed(() => this.params().isNew);

  readonly helptext = helptextZvol;
  readonly OnOff = OnOff;
  protected readonly InputType = InputType;
  inheritEncryptPlaceholder: string = helptextZvol.encryption.inheritLabel;

  protected setupLoading = signal(false);
  protected formSnapshot = signal<ZvolFormModel | null>(null);

  /** The parent (or, on edit, the zvol itself) is encrypted: Encryption is on and can't be turned off. */
  private readonly encryptedParent = signal(false);
  /** The parent is encrypted with a passphrase, so a new zvol can't switch to a key. */
  private readonly passphraseParent = signal(false);
  /** Set once the parent loads; a new zvol's name must fit under it and not repeat a sibling's. */
  private readonly nameRules = signal({ parentPath: '', namesInUse: [] as string[], caseInsensitive: false });
  /**
   * The zvol's own Read-only on edit and what Inherit resolves to. Size is locked while the effective
   * value is on or differs from the loaded one. `null` until loaded, and always on create.
   */
  private readonly originalReadonlyValue = signal<string | null>(null);
  private readonly inheritedReadonlyValue = signal<string | null>(null);
  private originalVolsize: number | null = null;
  /** Sync the zvol loaded with and what Inherit resolves to, both as effective values. `null` until loaded. */
  private readonly originalSync = signal<string | null>(null);
  private readonly inheritedSync = signal<string | null>(null);
  /** The Sync the user last kept, so a cancelled warning can put it back. */
  private acceptedSync: string | null = null;

  /** Kept next to Sync while the choice is not a recommended one. Disabled never is, even if the zvol came with it. */
  protected readonly syncWarning = computed(() => {
    const sync = this.model().sync;
    return this.getEffectiveSync(sync) === DatasetSync.Disabled as string
      ? helptextZvol.syncDisabledWarning
      : this.getSyncWarning(sync);
  });

  protected readonly hasDeduplication = signal(false);

  private readonly model = signal<ZvolFormModel>(defaultZvolModel());

  // The rules are the Reactive form's enable/disable handlers as a function of the values: the encryption
  // controls only follow Inherit, Encryption, Encryption Type and Generate Key, and only on create.
  readonly form = form(this.model, (path) => {
    const isEditing = (): boolean => !this.isNew();

    required(path.name);
    disabled(path.name, { when: isEditing });
    validateDatasetNameLength(path.name, () => this.nameRules().parentPath);
    validateNotIn(path.name, () => this.nameRules().namesInUse, {
      caseInsensitive: () => this.nameRules().caseInsensitive,
    });

    required(path.volsize);
    validate(path.volsize, ({ value }) => {
      const volsize = value();
      if (volsize === null || volsize === '' || Number.isNaN(Number(volsize)) || Number(volsize) >= 1) {
        return null;
      }
      return { kind: 'min', message: this.translate.instant('Minimum value is {min}', { min: 1 }) };
    });
    disabled(path.volsize, { when: ({ valueOf }) => this.isVolsizeLocked(valueOf(path.readonly)) });

    required(path.sync);
    required(path.compression);
    // Hidden on Enterprise without a dedup license; the payload builders drop it then.
    hidden(path.deduplication, { when: () => !this.hasDeduplication() });
    required(path.deduplication);
    required(path.readonly);
    required(path.volblocksize);
    // An existing zvol's block size and sparseness are fixed.
    disabled(path.volblocksize, { when: isEditing });
    disabled(path.sparse, { when: isEditing });

    hidden(path.special_small_block_size_custom, {
      when: ({ valueOf }) => valueOf(path.special_small_block_size) !== OnOff.On,
    });
    min(path.special_small_block_size_custom, specialVdevMinThreshold);
    max(path.special_small_block_size_custom, specialVdevMaxThreshold);

    // Edit never touches encryption, so there every encryption control is off, as if inherited.
    const inherits = (inheritEncryption: boolean): boolean => isEditing() || inheritEncryption;
    disabled(path.inherit_encryption, { when: isEditing });
    disabled(path.encryption, {
      when: ({ valueOf }) => inherits(valueOf(path.inherit_encryption)) || this.encryptedParent(),
    });
    disabled(path.encryption_type, {
      when: ({ valueOf }) => inherits(valueOf(path.inherit_encryption)) || !valueOf(path.encryption)
        || this.passphraseParent(),
    });
    required(path.encryption_type);
    disabled(path.generate_key, {
      when: ({ valueOf }) => inherits(valueOf(path.inherit_encryption)) || !valueOf(path.encryption)
        || valueOf(path.encryption_type) !== 'key',
    });
    disabled(path.key, {
      when: ({ valueOf }) => inherits(valueOf(path.inherit_encryption)) || !valueOf(path.encryption)
        || valueOf(path.encryption_type) !== 'key' || valueOf(path.generate_key),
    });
    required(path.key);
    validate(path.key, ({ value }) => {
      const key = value();
      if (!key || key.length === 64) {
        return null;
      }
      return {
        kind: 'exactLength',
        message: this.translate.instant(
          'The length must be exactly {requiredLength} (current length: {actualLength})',
          { requiredLength: 64, actualLength: key.length },
        ),
      };
    });

    const usesPassphrase = ({ valueOf }: { valueOf: <V>(field: SchemaPath<V>) => V }): boolean => {
      return !inherits(valueOf(path.inherit_encryption)) && valueOf(path.encryption)
        && valueOf(path.encryption_type) === 'passphrase';
    };
    disabled(path.passphrase, { when: (ctx) => !usesPassphrase(ctx) });
    disabled(path.confirm_passphrase, { when: (ctx) => !usesPassphrase(ctx) });
    disabled(path.pbkdf2iters, { when: (ctx) => !usesPassphrase(ctx) });
    required(path.passphrase);
    required(path.confirm_passphrase);
    required(path.pbkdf2iters);
    minLength(path.passphrase, 8);
    validate(path.confirm_passphrase, ({ value, valueOf }) => {
      if (value() === valueOf(path.passphrase)) {
        return null;
      }
      return {
        kind: 'matchOther',
        message: this.translate.instant('Confirm Passphrase value must match Passphrase'),
      };
    });
    min(path.pbkdf2iters, minimumPbkdf2Iterations);

    this.serverErrors.apply(path);
  });

  /** Shown on edit while Read-only differs from what the zvol had, which locks Size. */
  protected readonly volsizeReadonlyWarning = computed(() => {
    const original = this.originalReadonlyValue();
    if (original === null) {
      return null;
    }
    const hasEffectivelyChanged = this.getEffectiveReadonlyValue(this.form.readonly().value())
      !== this.getEffectiveReadonlyValue(original);
    return hasEffectivelyChanged ? this.translate.instant(helptextZvol.readonlyVolsizeWarning) : null;
  });

  syncOptions: Option[] = mapToOptions(datasetSyncLabels, this.translate);
  protected compressionOptions: Option[] = [];
  protected deduplicationOptions: Option[] = mapToOptions(deduplicationSettingLabels, this.translate);
  protected snapdevOptions: Option[] = mapToOptions(datasetSnapdevLabels, this.translate);
  protected readonlyOptions: Option[] = mapToOptions(onOffLabels, this.translate);
  protected specialSmallBlockSizeOptions: Option[] = [
    { label: this.translate.instant('On'), value: OnOff.On },
    { label: this.translate.instant('Off'), value: OnOff.Off },
  ];

  protected volblocksizeOptions: Option[] = [
    { label: '4 KiB', value: '4K' },
    { label: '8 KiB', value: '8K' },
    { label: '16 KiB', value: '16K' },
    { label: '32 KiB', value: '32K' },
    { label: '64 KiB', value: '64K' },
    { label: '128 KiB', value: '128K' },
  ];

  protected encryptionTypeOptions: Option[] = [
    { label: this.translate.instant('Key'), value: 'key' },
    { label: this.translate.instant('Passphrase'), value: 'passphrase' },
  ];

  constructor() {
    super();

    // Turning special small blocks on starts the threshold at the default, unless one is already there.
    effect(() => {
      if (this.form.special_small_block_size().value() !== OnOff.On) {
        return;
      }
      untracked(() => {
        const threshold = this.form.special_small_block_size_custom().value;
        if (!threshold()) {
          threshold.set(specialVdevDefaultThreshold);
        }
      });
    });
  }

  ngOnInit(): void {
    this.checkIfDedupIsSupported();
    this.setupForm();
  }

  protected handleSubmit = (event: FormSubmitEvent<ZvolFormModel>): SubmitResult<Dataset, Dataset> => {
    if (this.isNew()) {
      return this.buildCreateResult(event);
    }
    return this.buildEditResult(event);
  };

  protected getOptionLabel(options: Option[], value: unknown): string {
    return options.find((option) => option.value === value)?.label ?? String(value ?? '');
  }

  private checkIfDedupIsSupported(): void {
    this.entitlements.entitled$(EntitlementFeature.Dedup).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((hasDedup) => this.hasDeduplication.set(hasDedup));
  }

  private buildCreateResult(event: FormSubmitEvent<ZvolFormModel>): SubmitResult<Dataset, Dataset> {
    const data = this.buildCreatePayload(event.allValues);
    return {
      request$: this.datasetApi.createDataset(data as DatasetCreate),
      // Owned by the form so every entry point (details panel, details card, explorer) confirms
      // identically; the openers deliberately raise no snackbar of their own.
      successMessage: (created) => this.translate.instant('Zvol «{name}» created.', {
        name: getDatasetLabel(created),
      }),
      // The opener needs the record to switch to the new zvol.
      closeWith: (result) => result,
      onError: (error: unknown) => this.handleSaveError(error),
    };
  }

  private buildEditResult(event: FormSubmitEvent<ZvolFormModel>): SubmitResult<Dataset, Dataset> {
    return {
      request$: this.datasetApi.loadDatasets([this.parentOrZvolId()]).pipe(
        switchMap((datasets) => {
          const { payload, canSubmit } = this.buildEditPayload(event, datasets);
          if (!canSubmit) {
            return throwError(() => new VolsizeValidationError('Zvol volsize cannot be shrunk.'));
          }
          return this.datasetApi.updateDataset(this.parentOrZvolId(), payload);
        }),
      ),
      // See `buildCreateResult` — the message is the form's, not the opener's.
      successMessage: (updated) => this.translate.instant('Zvol «{name}» updated.', {
        name: getDatasetLabel(updated),
      }),
      closeWith: (result) => result,
      onError: (error: unknown) => {
        if (error instanceof VolsizeValidationError) {
          this.dialogService.error({
            title: helptextZvol.zvolSaveError.title,
            message: helptextZvol.zvolSaveError.msg,
          });
          return true;
        }
        return this.handleSaveError(error);
      },
    };
  }

  /**
   * `zfs.resource` reports Comments by its ZFS name (`user_properties.org.freenas:description`), so map it
   * onto the form's own field, which can show the message. Only Comments: the other ZFS names in
   * `zfsResourceErrorFields` land on fields that can't show an error here (bare selects in `ix-editable`,
   * Name disabled on edit), so those must keep reaching the error modal.
   */
  private handleSaveError(error: unknown): boolean {
    this.serverErrors.handleValidationErrors(error, zvolErrorFields);
    return true;
  }

  /**
   * Built from `allValues`, hidden and disabled fields included, as the Reactive form built it from
   * `getRawValue()`: an encrypted parent's Encryption is disabled but still decides `encryption_options`.
   */
  private buildCreatePayload(allValues: ZvolFormModel): ZvolFormData {
    const data: ZvolFormData = { ...allValues };
    data.type = DatasetType.Volume;
    data.name = this.parentOrZvolId() + '/' + (data.name || '');

    // Handle special_small_block_size transformation
    const transformedValue = transformSpecialSmallBlockSizeForPayload(
      data.special_small_block_size as WithInherit<OnOff>,
      data.special_small_block_size_custom,
    );
    if (transformedValue === undefined || transformedValue === inherit) {
      delete data.special_small_block_size;
    } else {
      data.special_small_block_size = transformedValue;
    }
    delete data.special_small_block_size_custom;

    if (data.sync === inherit) {
      delete data.sync;
    }
    if (data.compression === inherit) {
      delete data.compression;
    }
    if (data.deduplication === inherit || !this.hasDeduplication()) {
      delete data.deduplication;
    }
    if (data.readonly === inherit) {
      delete data.readonly;
    }
    if (data.volblocksize !== inherit) {
      let volblocksizeIntegerValue = parseInt(data.volblocksize.match(/[a-zA-Z]+|[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)+/g)[0]);

      if (volblocksizeIntegerValue === 512) {
        volblocksizeIntegerValue = 512;
      } else {
        volblocksizeIntegerValue = volblocksizeIntegerValue * 1024;
      }

      data.volsize = this.alignVolsizeToBlocksize(data.volsize as number, volblocksizeIntegerValue);
    } else {
      delete data.volblocksize;
    }

    // encryption values
    if (data.inherit_encryption) {
      delete data.encryption;
    } else if (data.encryption) {
      data.encryption_options = {};
      if (data.encryption_type === 'key') {
        data.encryption_options.generate_key = data.generate_key;
        if (!data.generate_key) {
          data.encryption_options.key = data.key;
        }
      } else if (data.encryption_type === 'passphrase') {
        data.encryption_options.passphrase = data.passphrase;
        data.encryption_options.pbkdf2iters = Number(data.pbkdf2iters);
      }
    }
    delete data.key;
    delete data.generate_key;
    delete data.passphrase;
    delete data.confirm_passphrase;
    delete data.pbkdf2iters;
    delete data.encryption_type;

    return data;
  }

  private buildEditPayload(
    event: FormSubmitEvent<ZvolFormModel>,
    datasets: Dataset[],
  ): { payload: DatasetUpdate; canSubmit: boolean } {
    // Most keys come from `changedValues`, so untouched fields aren't sent. Readonly and volsize must read
    // the live form and originals instead: whether to send `volsize` depends on the effective readonly
    // value (with `inherit` resolved) and the precision-preserved original, neither of which survives the diff.
    const data: ZvolFormData = { ...event.changedValues };

    // Remove fields that should never be sent on edit
    delete data.name;
    delete data.volblocksize;
    delete data.type;
    delete data.sparse;
    delete data.inherit_encryption;
    delete data.encryption;
    delete data.encryption_type;
    delete data.generate_key;
    delete data.key;
    delete data.passphrase;
    delete data.confirm_passphrase;
    delete data.pbkdf2iters;

    // Never send deduplication when the field is hidden (Enterprise without a
    // dedup license) — it isn't user-editable in that state.
    if (!this.hasDeduplication()) {
      delete data.deduplication;
    }

    // Handle readonly/volsize interaction
    if (this.isVolsizeLocked(this.model().readonly)) {
      delete data.volsize;
    }

    // Inherit is dropped rather than sent as 'INHERIT' (see `ZvolFormData`). Membership in `changedValues`
    // gates on either paired control changing; the value comes from `allValues` so both halves are seen.
    if ('special_small_block_size' in event.changedValues || 'special_small_block_size_custom' in event.changedValues) {
      const transformedValue = transformSpecialSmallBlockSizeForPayload(
        event.allValues.special_small_block_size as WithInherit<OnOff>,
        event.allValues.special_small_block_size_custom,
      );
      if (transformedValue === undefined || transformedValue === inherit) {
        delete data.special_small_block_size;
      } else {
        data.special_small_block_size = transformedValue;
      }
    }
    delete data.special_small_block_size_custom;

    // Handle volsize alignment and validation
    let canSubmit = true;
    if (data.volsize !== undefined) {
      let volblocksizeIntegerValue: number | string = datasets[0].volblocksize.value.match(/[a-zA-Z]+|[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)+/g)[0];
      volblocksizeIntegerValue = parseInt(volblocksizeIntegerValue, 10);
      if (volblocksizeIntegerValue === 512) {
        volblocksizeIntegerValue = 512;
      } else {
        volblocksizeIntegerValue = volblocksizeIntegerValue * 1024;
      }

      const parsedVolsize = Number(data.volsize);

      const hasVolumeChanged = this.originalVolsize === null
        || Math.abs(parsedVolsize - this.originalVolsize) / this.originalVolsize > volsizeUnchangedRelativeTolerance;

      if (hasVolumeChanged) {
        data.volsize = this.alignVolsizeToBlocksize(parsedVolsize, volblocksizeIntegerValue);
      } else {
        data.volsize = this.originalVolsize;
      }

      let roundedVolSize = datasets[0].volsize.parsed;

      if (datasets[0].volsize.parsed % volblocksizeIntegerValue !== 0) {
        roundedVolSize = datasets[0].volsize.parsed
          + (volblocksizeIntegerValue - datasets[0].volsize.parsed % volblocksizeIntegerValue);
      }

      if (data.volsize && data.volsize < roundedVolSize) {
        canSubmit = false;
      }
    }

    return { payload: data as DatasetUpdate, canSubmit };
  }

  private setupForm(): void {
    this.setupLoading.set(true);
    forkJoin([
      // A new zvol's name must not repeat a sibling's, so read the parent's children too.
      this.datasetApi.loadDatasets([this.parentOrZvolId()], { withChildren: this.isNew() }),
      this.loadRecommendedBlocksize(),
      this.api.call('zfs.resource.compression_choices').pipe(map(toUpperCaseChoices), choicesToOptions()),
      this.isNew() ? getNewZvolSync(this.store$) : of(null),
    ])
      .pipe(
        finalize(() => this.setupLoading.set(false)),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: ([parents, recommendedBlocksize, compressionOptions, newZvolSync]) => {
          this.compressionOptions = compressionOptions;
          const parentOrZvol = parents[0];
          this.patchModel({ volblocksize: recommendedBlocksize });
          if (parentOrZvol.encrypted) {
            this.patchModel({ encryption: true });
          }

          this.setNameRules(parentOrZvol);

          this.inheritEncryptionProperties(parentOrZvol);

          if (parentOrZvol?.type === DatasetType.Filesystem) {
            this.setReadonlyField(parentOrZvol, parentOrZvol);
            this.inheritFileSystemProperties(parentOrZvol);
            if (newZvolSync) {
              this.patchModel({ sync: newZvolSync });
            }
            this.rememberLoadedSync();
            if (!this.isNew()) {
              this.formSnapshot.set(toFormModel(this.model()));
            }
          } else {
            let parentDatasetId: string | string[] = parentOrZvol.name.split('/');
            parentDatasetId.pop();
            parentDatasetId = parentDatasetId.join('/');

            this.datasetApi.loadDatasets([parentDatasetId]).pipe(
              this.errorHandler.withErrorHandler(),
              takeUntilDestroyed(this.destroyRef),
            ).subscribe({
              next: (parentDataset) => {
                this.setReadonlyField(parentOrZvol, parentDataset[0]);
                this.copyParentProperties(parentOrZvol);
                this.inheritSyncSource(parentOrZvol, parentDataset);
                this.rememberLoadedSync();
                this.inheritCompression(parentOrZvol, parentDataset);
                this.inheritDeduplication(parentOrZvol, parentDataset);
                this.inheritSnapdev(parentOrZvol, parentDataset);
                this.inheritSpecialSmallBlockSize(parentDataset);

                if (!this.isNew()) {
                  this.formSnapshot.set(toFormModel(this.model()));
                }

                this.cdr.markForCheck();
              },
            });
          }
          this.cdr.markForCheck();
        },
      });
  }

  /** `patchValue` for the model. Values set here are loaded, not typed, so they don't dirty the form. */
  private patchModel(patch: Partial<ZvolFormModel>): void {
    this.model.update((model) => ({ ...model, ...patch }));
  }

  private setNameRules(parent: Dataset): void {
    const namesInUse = (parent.children?.map((child) => {
      return /[^/]*$/.exec(child.name)?.[0];
    }) || []).filter((name): name is string => name !== undefined);

    this.nameRules.set({
      parentPath: parent.name,
      namesInUse,
      caseInsensitive: parent.casesensitivity?.value !== DatasetCaseSensitivity.Sensitive,
    });
  }

  private copyParentProperties(parent: Dataset): void {
    const comments = getUserProperty<string>(parent, 'comments');
    // Store original volsize to avoid precision loss from formatting/parsing
    this.originalVolsize = parent.volsize.parsed;
    this.patchModel({
      name: parent.name,
      comments: comments?.value || '',
      volsize: parent.volsize.rawvalue,
    });

    // Handle special_small_block_size
    // Check if special_small_block_size is inherited or locally set
    const isInherited = !parent.special_small_block_size
      || parent.special_small_block_size.source === ZfsPropertySource.Inherited
      || parent.special_small_block_size.source === ZfsPropertySource.Default;

    if (parent.special_small_block_size && !isInherited) {
      const specialSmallBlockSize = this.formatter.convertHumanStringToNum(parent.special_small_block_size.value);

      if (specialSmallBlockSize === 0) {
        // 0 means OFF (disabled)
        this.patchModel({ special_small_block_size: OnOff.Off });
      } else if (specialSmallBlockSize > 0) {
        // Any value > 0 means ON
        this.patchModel({
          special_small_block_size: OnOff.On,
          special_small_block_size_custom: specialSmallBlockSize,
        });
      }
    }
  }

  private inheritEncryptionProperties(parent: Dataset): void {
    this.encryptedParent.set(parent.encrypted);

    this.inheritEncryptPlaceholder = helptextZvol.encryption.inheritNotEncrypted;
    if (parent.encrypted) {
      if (parent.key_format.value === EncryptionKeyFormat.Passphrase) {
        // if parent is passphrase this dataset cannot be a key type
        this.passphraseParent.set(true);
      }
      this.inheritEncryptPlaceholder = helptextZvol.encryption.inheritEncrypted;
    }

    if (this.isNew() && this.passphraseParent()) {
      this.patchModel({ encryption_type: 'passphrase' });
    }
  }

  private inheritSyncSource(parent: Dataset, parentDataset: Dataset[]): void {
    const inheritTr = this.translate.instant('Inherit');
    const inheritValue = parent.sync.source === ZfsPropertySource.Inherited
      || parent.sync.source === ZfsPropertySource.Default
      ? parentDataset[0].sync.value
      : inherit;
    this.syncOptions = [{ label: `${inheritTr} (${parentDataset[0].sync.rawvalue})`, value: inheritValue }, ...this.syncOptions];
    this.inheritedSync.set(parentDataset[0].sync.value);
    this.patchModel({ sync: parent.sync.value });
  }

  private inheritFileSystemProperties(parent: Dataset): void {
    const inheritLabel = this.translate.instant('Inherit');
    this.syncOptions = [{ label: `${inheritLabel} (${parent.sync.rawvalue})`, value: inherit }, ...this.syncOptions];
    this.inheritedSync.set(parent.sync.value);
    this.compressionOptions = [
      { label: `${inheritLabel} (${parent.compression.rawvalue})`, value: inherit },
      ...this.compressionOptions,
    ];
    this.deduplicationOptions = [
      { label: `${inheritLabel} (${parent.deduplication.rawvalue})`, value: inherit },
      ...this.deduplicationOptions,
    ];
    this.volblocksizeOptions = [{ label: inheritLabel, value: inherit }, ...this.volblocksizeOptions];
    this.snapdevOptions = [{ label: `${inheritLabel} (${parent.snapdev.rawvalue})`, value: inherit }, ...this.snapdevOptions];
    this.addSpecialSmallBlockSizeInheritOption(parent);

    this.patchModel({
      sync: inherit,
      compression: inherit,
      deduplication: inherit,
      readonly: inherit,
      snapdev: inherit,
    });
  }

  private inheritCompression(parent: Dataset, parentDataset: Dataset[]): void {
    const inheritLabel = this.translate.instant('Inherit');
    const inheritValue = parent.compression.source === ZfsPropertySource.Default
      ? parentDataset[0].compression.value
      : inherit;
    this.compressionOptions = [
      { label: `${inheritLabel} (${parentDataset[0].compression.rawvalue})`, value: inheritValue },
      ...this.compressionOptions,
    ];

    this.patchModel({
      compression: parent.compression.source === ZfsPropertySource.Inherited ? inherit : parent.compression.value,
    });
  }

  private inheritDeduplication(parent: Dataset, parentDataset: Dataset[]): void {
    const inheritTr = this.translate.instant('Inherit');
    const inheritValue = parent.deduplication.source === ZfsPropertySource.Inherited
      || parent.deduplication.source === ZfsPropertySource.Default
      ? parentDataset[0].deduplication.value
      : inherit;
    this.deduplicationOptions = [
      { label: `${inheritTr} (${parentDataset[0].deduplication.rawvalue})`, value: inheritValue },
      ...this.deduplicationOptions,
    ];
    this.patchModel({ deduplication: parent.deduplication.value });
  }

  private inheritSnapdev(parent: Dataset, parentDataset: Dataset[]): void {
    const inheritTr = this.translate.instant('Inherit');
    this.snapdevOptions = [
      { label: `${inheritTr} (${parentDataset[0].snapdev.rawvalue})`, value: inherit },
      ...this.snapdevOptions,
    ];
    const isInherited = parent.snapdev.source === ZfsPropertySource.Inherited
      || parent.snapdev.source === ZfsPropertySource.Default;
    this.patchModel({ snapdev: isInherited ? inherit : parent.snapdev.value });
  }

  private inheritSpecialSmallBlockSize(parentDataset: Dataset[]): void {
    this.addSpecialSmallBlockSizeInheritOption(parentDataset[0]);
  }

  private addSpecialSmallBlockSizeInheritOption(parent: Dataset): void {
    const inheritLabel = this.translate.instant('Inherit');
    let inheritLabelValue: string = inheritLabel;
    if (parent.special_small_block_size) {
      const sizeInBytes = this.formatter.convertHumanStringToNum(parent.special_small_block_size.value);
      inheritLabelValue = sizeInBytes === 0
        ? `${inheritLabel} (off)`
        : `${inheritLabel} (${buildNormalizedFileSize(sizeInBytes)})`;
    }
    this.specialSmallBlockSizeOptions = [
      { label: inheritLabelValue, value: inherit },
      ...this.specialSmallBlockSizeOptions,
    ];
  }

  private loadRecommendedBlocksize(): Observable<DatasetRecordSize> {
    const root = this.parentOrZvolId().split('/')[0];

    return this.api.call('zfs.resource.recommended_zvol_blocksize', [root]).pipe(
      map((recommendedSize) => recommendedSize as DatasetRecordSize),
      this.errorHandler.withErrorHandler(),
    );
  }

  private setReadonlyField(zvol: Dataset, parentDataset: Dataset): void {
    this.readonlyOptions = [
      { label: `${this.translate.instant('Inherit')} (${parentDataset.readonly.rawvalue})`, value: inherit },
      ...this.readonlyOptions,
    ];

    let readonlyValue: string;
    if (this.isNew()) {
      readonlyValue = inherit;
    } else {
      readonlyValue = zvol.readonly.value;
      if (
        zvol.readonly.source === ZfsPropertySource.Default
        || zvol.readonly.source === ZfsPropertySource.Inherited
      ) {
        readonlyValue = inherit;
      }
      this.inheritedReadonlyValue.set(parentDataset.readonly.value);
      this.originalReadonlyValue.set(readonlyValue);
    }
    this.patchModel({ readonly: readonlyValue });
  }

  /** On edit, Size can't change while Read-only is effectively on, or while it is being toggled. */
  private isVolsizeLocked(readonlyValue: string | null): boolean {
    const original = this.originalReadonlyValue();
    if (original === null) {
      return false;
    }
    const effectiveCurrentValue = this.getEffectiveReadonlyValue(readonlyValue);
    const isEffectivelyReadonlyOn = effectiveCurrentValue === OnOff.On as string;
    return isEffectivelyReadonlyOn || effectiveCurrentValue !== this.getEffectiveReadonlyValue(original);
  }

  private getEffectiveReadonlyValue(readonlyValue: string | null): string | null {
    return readonlyValue === inherit ? this.inheritedReadonlyValue() : readonlyValue;
  }

  /**
   * Asks before Sync leaves the value the zvol loaded with: a stronger warning for Disabled,
   * a milder one when it leaves Always. Cancelling puts the previous choice back.
   */
  protected onSyncSelected(): void {
    const sync = this.form.sync().value();
    const previous = this.acceptedSync;
    const warning = this.getSyncWarning(sync);
    if (!warning || warning === this.getSyncWarning(previous)) {
      this.acceptedSync = sync;
      return;
    }

    const isDanger = warning === helptextZvol.syncDisabledWarning;
    this.dialogService.confirm({
      title: this.translate.instant('Warning'),
      message: this.translate.instant(warning),
      buttonText: this.translate.instant(isDanger ? 'Disable Sync' : 'Continue'),
      buttonColor: isDanger ? 'warn' : 'primary',
      hideCheckbox: true,
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((confirmed) => {
      if (confirmed) {
        this.acceptedSync = sync;
      } else {
        this.form.sync().value.set(previous);
      }
    });
  }

  private rememberLoadedSync(): void {
    this.acceptedSync = this.model().sync;
    this.originalSync.set(this.getEffectiveSync(this.acceptedSync));
  }

  private getSyncWarning(sync: string | null): string | null {
    const original = this.originalSync();
    const current = this.getEffectiveSync(sync);
    if (original === null || current === original) {
      return null;
    }
    if (current === DatasetSync.Disabled as string) {
      return helptextZvol.syncDisabledWarning;
    }
    return original === DatasetSync.Always as string ? helptextZvol.syncNotAlwaysWarning : null;
  }

  private getEffectiveSync(sync: string | null): string | null {
    return sync === inherit ? this.inheritedSync() : sync;
  }

  private alignVolsizeToBlocksize(volsize: number, blocksize: number): number {
    if (volsize % blocksize !== 0) {
      return volsize + (blocksize - volsize % blocksize);
    }
    return volsize;
  }
}
