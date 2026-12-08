import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, OnInit, output, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, hidden, max, min, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import {
  specialVdevDefaultThreshold,
  specialVdevMaxThreshold,
  specialVdevMinThreshold,
} from 'app/constants/dataset.constants';
import { AclMode, aclModeLabels } from 'app/enums/acl-type.enum';
import {
  DatasetAclType,
  DatasetCaseSensitivity,
  datasetCaseSensitivityLabels,
  DatasetChecksum,
  DatasetPreset,
  DatasetRecordSize,
  datasetSnapdevLabels,
  datasetSnapdirLabels,
  DatasetSync,
  datasetSyncLabels,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting, deduplicationSettingLabels } from 'app/enums/deduplication-setting.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { OnOff, onOffLabels } from 'app/enums/on-off.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { choicesToOptions, singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset, DatasetCreate, DatasetUpdate } from 'app/interfaces/dataset.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { OtherOptionsModel } from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import { DatasetFormStore } from 'app/pages/datasets/components/dataset-form/dataset-form.store';
import { DatasetFormService } from 'app/pages/datasets/components/dataset-form/utils/dataset-form.service';
import { transformSpecialSmallBlockSizeForPayload } from 'app/pages/datasets/utils/dataset.utils';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { toUpperCaseChoices } from 'app/services/dataset/zfs-resource.utils';
import { EntitlementsService } from 'app/services/entitlements.service';

interface SelectOptions {
  sync: Observable<Option[]>;
  compression: Observable<Option[]>;
  atime: Observable<Option[]>;
  deduplication: Observable<Option[]>;
  checksum: Observable<Option[]>;
  readonly: Observable<Option[]>;
  exec: Observable<Option[]>;
  snapdir: Observable<Option[]>;
  snapdev: Observable<Option[]>;
  copies: Observable<Option[]>;
  recordsize: Observable<Option[]>;
  specialSmallBlockSize: Observable<Option[]>;
}

/** What the section last reacted to; see {@link OtherOptionsSectionComponent.react}. */
interface Seen {
  datasetPreset?: DatasetPreset;
  parent?: Dataset;
  existing?: Dataset;
  value?: OtherOptionsModel;
}

/**
 * The ACL and case sensitivity locks come from the form's store, which this section keeps in step with the
 * ACL Type and the preset. The special small block threshold is checked only while it is on.
 */
export function otherOptionsSchema(path: SchemaPathTree<OtherOptionsModel>, store: DatasetFormStore): void {
  disabled(path.acltype, { when: () => store.state.aclTypeDisabled() });
  disabled(path.aclmode, { when: () => store.state.aclModeDisabled() });
  disabled(path.casesensitivity, { when: () => store.state.caseSensitivityDisabled() });

  hidden(path.special_small_block_size_custom, {
    when: ({ valueOf }) => valueOf(path.special_small_block_size) !== OnOff.On,
  });
  min(path.special_small_block_size_custom, specialVdevMinThreshold);
  max(path.special_small_block_size_custom, specialVdevMaxThreshold);
}

/**
 * Other Options' part of the payload, from the group's `activeValue()`: a locked ACL Type, ACL Mode or Case
 * Sensitivity is left out, as a disabled Reactive control was.
 */
export function otherOptionsPayload(
  values: Partial<OtherOptionsModel>,
  tierEnabled: boolean,
): Partial<DatasetCreate> | Partial<DatasetUpdate> {
  const payload = {
    ...values,
    checksum: values.checksum as DatasetChecksum,
    copies: values.copies ?? inherit,
    snapdir: values.snapdir ?? inherit,
  } as Record<string, unknown>;

  if (tierEnabled) {
    delete payload.special_small_block_size;
  } else {
    payload.special_small_block_size = transformSpecialSmallBlockSizeForPayload(
      values.special_small_block_size ?? inherit,
      values.special_small_block_size_custom ?? null,
    );
  }
  // UI-only field.
  delete payload.special_small_block_size_custom;

  if (values.acltype && [DatasetAclType.Posix, DatasetAclType.Off].includes(values.acltype)) {
    payload.aclmode = AclMode.Discard;
  } else if (values.acltype === DatasetAclType.Inherit) {
    payload.aclmode = AclMode.Inherit;
  }

  return payload as Partial<DatasetCreate> | Partial<DatasetUpdate>;
}

@Component({
  selector: 'ix-other-options-section',
  styleUrls: ['./other-options-section.component.scss'],
  templateUrl: './other-options-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnTestIdDirective,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    WarningComponent,
    AsyncPipe,
  ],
})
export class OtherOptionsSectionComponent implements OnInit {
  private translate = inject(TranslateService);
  private entitlements = inject(EntitlementsService);
  private dialogService = inject(DialogService);
  private formatter = inject(IxFormatterService);
  private api = inject(ApiService);
  private datasetFormService = inject(DatasetFormService);
  private tierService = inject(SharingTierService);
  private store = inject(DatasetFormStore);
  private destroyRef = inject(DestroyRef);

  readonly tierEnabled = signal(false);

  readonly form = input.required<FieldTree<OtherOptionsModel>>();
  readonly parent = input<Dataset>();
  readonly existing = input<Dataset>();
  readonly datasetPreset = input<DatasetPreset>();
  readonly advancedMode = input<boolean>();

  readonly advancedModeChange = output();

  protected readonly hasDeduplication = toSignal(
    this.entitlements.entitled$(EntitlementFeature.Dedup),
    { initialValue: false },
  );

  /** The pool's recommended block size, asked for once the parent is known. */
  private readonly recommendedRecordsize = signal<DatasetRecordSize | null>(null);

  protected readonly minimumRecommendedRecordsize = computed(() => {
    return this.recommendedRecordsize() ?? '128K' as DatasetRecordSize;
  });

  protected readonly hasRecordsizeWarning = computed(() => {
    const recommendedAsString = this.recommendedRecordsize();
    if (!recommendedAsString) {
      return false;
    }
    const recordsizeValue = this.form().recordsize().value();
    const recordsizeAsString = recordsizeValue === '512' ? '512B' : recordsizeValue;
    const recordsize = this.formatter.memorySizeParsing(recordsizeAsString);
    const recommended = this.formatter.memorySizeParsing(recommendedAsString);
    return Boolean(recordsize && !!recommended && recordsizeAsString !== inherit && recordsize < recommended);
  });

  protected readonly hasChecksumWarning = computed(() => {
    return this.form().checksum().value() === DatasetChecksum.Sha256
      && this.form().deduplication().value() !== DeduplicationSetting.Off;
  });

  /**
   * Built once the parent (or, for a pool's root dataset, the dataset) is known, as Inherit names the
   * parent's value.
   */
  protected readonly selectOptions = computed(() => {
    return this.parent() || this.existing() ? this.buildSelectOptions(this.parent()) : null;
  });

  protected readonly caseSensitivityOptions = mapToOptions(datasetCaseSensitivityLabels, this.translate);
  protected readonly aclTypeOptions = [
    { label: this.translate.instant('Inherit'), value: DatasetAclType.Inherit },
    { label: this.translate.instant('Off'), value: DatasetAclType.Off },
    { label: this.translate.instant('SMB/NFSv4'), value: DatasetAclType.Nfsv4 },
    { label: this.translate.instant('POSIX'), value: DatasetAclType.Posix },
  ];

  protected readonly aclModeOptions = mapToOptions(aclModeLabels, this.translate);

  private readonly defaultSyncOptions$ = of(mapToOptions(datasetSyncLabels, this.translate));
  private readonly defaultSpecialSmallBlockSizeOptions$ = of([
    { label: this.translate.instant('On'), value: OnOff.On },
    { label: this.translate.instant('Off'), value: OnOff.Off },
  ]);

  private readonly defaultCompressionOptions$ = this.api.call('zfs.resource.compression_choices').pipe(
    map(toUpperCaseChoices),
    choicesToOptions(),
  );

  private readonly defaultAtimeOptions$ = of(mapToOptions(onOffLabels, this.translate));
  private defaultDeduplicationOptions$ = of(mapToOptions(deduplicationSettingLabels, this.translate));
  private defaultChecksumOptions$ = this.api.call('zfs.resource.checksum_choices').pipe(
    map(toUpperCaseChoices),
    choicesToOptions(),
  );

  private onOffOptions$ = of(mapToOptions(onOffLabels, this.translate));
  private defaultSnapdirOptions$ = of(mapToOptions(datasetSnapdirLabels, this.translate));
  private defaultSnapdevOptions$ = of(mapToOptions(datasetSnapdevLabels, this.translate));
  private defaultCopiesOptions$ = of([
    { label: '1', value: 1 },
    { label: '2', value: 2 },
    { label: '3', value: 3 },
  ]);

  private defaultRecordSizeOptions$ = this.api.call('zfs.resource.recordsize_choices').pipe(
    singleArrayToOptions(),
  );

  private seen: Seen = {};
  private wasDedupChecksumWarningShown = false;
  private wasAclTypeWarningShown = false;

  readonly helptext = helptextDatasetForm;
  readonly OnOff = OnOff;
  protected readonly InputType = InputType;

  constructor() {
    effect(() => {
      const datasetPreset = this.datasetPreset();
      const parent = this.parent();
      const existing = this.existing();
      const value = this.form()().value();
      untracked(() => this.react(datasetPreset, parent, existing, value));
    });

    effect(() => {
      if (this.hasRecordsizeWarning()) {
        untracked(() => this.advancedModeChange.emit());
      }
    });
  }

  ngOnInit(): void {
    this.tierService.getTierConfig().pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((config) => {
      this.tierEnabled.set(config.enabled);
    });
  }

  /**
   * Everything the Reactive section did from `ngOnChanges` and `valueChanges`, in one place. It compares the
   * inputs and the model with what it last saw: a new preset applies its ACL defaults, a loaded parent or
   * dataset runs the load-time checks, and a field the user changed gets its follow-up (a warning, ACL Mode
   * following ACL Type). Its own writes come back as the next run's value and are marked seen, so they are
   * not reacted to. The run that loads a record does not react to the record's values either: loading a
   * dataset is not an edit.
   */
  private react(
    datasetPreset: DatasetPreset | undefined,
    parent: Dataset | undefined,
    existing: Dataset | undefined,
    value: OtherOptionsModel,
  ): void {
    const previous = this.seen;
    this.seen = {
      ...previous, datasetPreset, parent, existing,
    };

    if (datasetPreset !== previous.datasetPreset && datasetPreset) {
      this.applyDatasetPreset(datasetPreset);
    }

    const isLoad = (parent !== previous.parent && Boolean(parent))
      || (existing !== previous.existing && Boolean(existing));

    if (isLoad) {
      this.onLoad();
    } else if (previous.value) {
      this.onValueChanges(previous.value, value);
    }

    this.seen.value = this.form()().value();
  }

  private onLoad(): void {
    this.loadRecommendedRecordsize();
    this.checkDedupChecksum();
    this.updateAclMode();
    if (this.existing()) {
      this.store.set({ caseSensitivityDisabled: true });
    }
  }

  private onValueChanges(previous: OtherOptionsModel, value: OtherOptionsModel): void {
    if (value.acltype !== previous.acltype) {
      this.updateAclMode();
      if (this.seen.parent || this.seen.existing) {
        this.showAclTypeWarning();
      }
    }

    if (value.special_small_block_size !== previous.special_small_block_size) {
      if (value.special_small_block_size === OnOff.On && !value.special_small_block_size_custom) {
        this.form().special_small_block_size_custom().value.set(specialVdevDefaultThreshold);
      }
    }

    if (!this.seen.parent && !this.seen.existing) {
      return;
    }

    if (value.deduplication !== previous.deduplication) {
      this.onDeduplicationChanged(value.deduplication);
    }

    if (value.sync !== previous.sync && value.sync === DatasetSync.Disabled && this.form().sync().dirty()) {
      this.dialogService.confirm({
        title: this.translate.instant('Warning'),
        message: this.translate.instant(helptextDatasetForm.disabledSyncWarning),
        buttonText: this.translate.instant('Okay'),
        hideCheckbox: true,
        hideCancel: true,
      });
    }
  }

  private buildSelectOptions(parent: Dataset | undefined): SelectOptions {
    if (!parent) {
      return {
        sync: this.defaultSyncOptions$,
        compression: this.defaultCompressionOptions$,
        atime: this.defaultAtimeOptions$,
        deduplication: this.defaultDeduplicationOptions$,
        checksum: this.defaultChecksumOptions$,
        readonly: this.onOffOptions$,
        exec: this.onOffOptions$,
        snapdir: this.defaultSnapdirOptions$,
        snapdev: this.defaultSnapdevOptions$,
        copies: this.defaultCopiesOptions$,
        recordsize: this.defaultRecordSizeOptions$,
        specialSmallBlockSize: this.defaultSpecialSmallBlockSizeOptions$,
      };
    }

    const withInherit = (options$: Observable<Option[]>, parentValue: string): Observable<Option[]> => {
      return options$.pipe(this.datasetFormService.addInheritOption(parentValue));
    };

    return {
      sync: withInherit(this.defaultSyncOptions$, parent.sync.value),
      compression: withInherit(this.defaultCompressionOptions$, parent.compression.value),
      atime: withInherit(this.defaultAtimeOptions$, parent.atime.value),
      deduplication: withInherit(this.defaultDeduplicationOptions$, parent.deduplication.value),
      checksum: withInherit(this.defaultChecksumOptions$, parent.checksum.value),
      readonly: withInherit(this.onOffOptions$, parent.readonly.value),
      exec: withInherit(this.onOffOptions$, parent.exec.value),
      snapdir: withInherit(this.defaultSnapdirOptions$, parent.snapdir.value),
      snapdev: withInherit(this.defaultSnapdevOptions$, parent.snapdev.value),
      copies: withInherit(this.defaultCopiesOptions$, String(parent.copies.value)),
      recordsize: withInherit(this.defaultRecordSizeOptions$, parent.recordsize.value),
      specialSmallBlockSize: withInherit(
        this.defaultSpecialSmallBlockSizeOptions$,
        parent.special_small_block_size?.value || 'off',
      ),
    };
  }

  /**
   * ACL Mode follows ACL Type: Passthrough (on create) and editable for SMB/NFSv4, Discard for POSIX and
   * Off, Inherit for Inherit, the last three locked. Without a parent (a pool's root dataset) both are
   * locked. A loaded dataset whose ACL Mode doesn't fit its ACL Type is left as it is until ACL Type is
   * changed.
   */
  private updateAclMode(): void {
    const aclTypeField = this.form().acltype;
    const aclModeField = this.form().aclmode;
    const aclType = aclTypeField().value();
    const aclMode = aclModeField().value();

    const invalidPosixOrOffAclType = (aclType === DatasetAclType.Posix || aclType === DatasetAclType.Off)
      && aclMode !== AclMode.Discard;
    const invalidInheritAclType = aclType === DatasetAclType.Inherit && aclMode !== AclMode.Inherit;
    const isAclTypeChanged = aclTypeField().touched() || aclTypeField().dirty();

    if (!!this.existing() && (invalidPosixOrOffAclType || invalidInheritAclType) && !isAclTypeChanged) {
      return;
    }

    if (!this.parent()) {
      this.store.set({ aclModeDisabled: true, aclTypeDisabled: true });
      return;
    }

    // eslint-disable-next-line @typescript-eslint/switch-exhaustiveness-check
    switch (aclType) {
      case DatasetAclType.Nfsv4:
        if (!this.existing()) {
          aclModeField().value.set(AclMode.Passthrough);
        }
        this.store.set({ aclModeDisabled: false });
        break;
      case DatasetAclType.Posix:
      case DatasetAclType.Off:
        aclModeField().value.set(AclMode.Discard);
        this.store.set({ aclModeDisabled: true });
        break;
      case DatasetAclType.Inherit:
        aclModeField().value.set(AclMode.Inherit);
        this.store.set({ aclModeDisabled: true });
        break;
    }
  }

  /** The SMB preset fixes ACL Mode and Case Sensitivity; the others set defaults the user hasn't overridden. */
  private applyDatasetPreset(datasetPreset: DatasetPreset): void {
    if (this.existing()) {
      return;
    }

    const aclMode = this.form().aclmode;
    const caseSensitivity = this.form().casesensitivity;

    if (datasetPreset === DatasetPreset.Smb) {
      aclMode().value.set(AclMode.Restricted);
      caseSensitivity().value.set(DatasetCaseSensitivity.Insensitive);
      this.store.set({ aclModeDisabled: true, caseSensitivityDisabled: true });
      return;
    }

    this.store.set({ aclModeDisabled: false, caseSensitivityDisabled: false });
    // Only apply the preset's defaults when the user hasn't explicitly chosen a value;
    // otherwise a preset change would silently discard their selection.
    if (!aclMode().dirty()) {
      aclMode().value.set(AclMode.Passthrough);
    }
    if (!caseSensitivity().dirty()) {
      caseSensitivity().value.set(DatasetCaseSensitivity.Sensitive);
    }
  }

  private onDeduplicationChanged(dedup: OtherOptionsModel['deduplication']): void {
    if (!dedup || [DeduplicationSetting.Off, inherit].includes(dedup)) {
      return;
    }

    this.dialogService.confirm({
      title: this.translate.instant('Warning'),
      message: this.translate.instant(helptextDatasetForm.deduplicationWarning),
      hideCheckbox: true,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((confirmed) => {
        if (confirmed) {
          this.checkDedupChecksum();
        } else {
          this.form().deduplication().value.set(inherit);
        }
      });
  }

  /** Deduplication with a SHA256 checksum: switch to SHA512 and say so, once. */
  private checkDedupChecksum(): void {
    const dedup = this.form().deduplication().value();
    if (!dedup || [DeduplicationSetting.Off, inherit].includes(dedup)) {
      return;
    }

    const checksum = this.form().checksum().value();
    if (this.wasDedupChecksumWarningShown || checksum !== DatasetChecksum.Sha256) {
      return;
    }

    this.showDedupChecksumWarning();
    this.form().checksum().value.set(DatasetChecksum.Sha512);
  }

  private showAclTypeWarning(): void {
    if (this.wasAclTypeWarningShown) {
      return;
    }
    this.wasAclTypeWarningShown = true;
    this.dialogService.warn(
      this.translate.instant('ACL Types & ACL Modes'),
      helptextDatasetForm.aclTypeChangeWarning,
    );
  }

  private showDedupChecksumWarning(): void {
    this.wasDedupChecksumWarningShown = true;
    this.dialogService.confirm({
      hideCancel: true,
      title: this.translate.instant('Default Checksum Warning'),
      hideCheckbox: true,
      message: this.translate.instant(helptextDatasetForm.deduplicationChecksumWarning),
      buttonText: this.translate.instant('OK'),
    });
  }

  private loadRecommendedRecordsize(): void {
    const parent = this.parent();
    if (!parent) {
      return;
    }

    const root = parent.id.split('/')[0];
    this.api.call('zfs.resource.recommended_zvol_blocksize', [root]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((recommended) => {
      this.recommendedRecordsize.set(recommended as DatasetRecordSize);
    });
  }
}
