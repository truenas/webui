import {
  ChangeDetectionStrategy, Component, DestroyRef, input, OnChanges, output, signal, inject, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnCheckboxLabelDirective, TnFormFieldComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import { merge } from 'rxjs';
import { filter } from 'rxjs/operators';
import { DiskType } from 'app/enums/disk-type.enum';
import { CreateVdevLayout, VDevType } from 'app/enums/v-dev-type.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { translated } from 'app/helpers/translated.helper';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import { SelectOption } from 'app/interfaces/option.interface';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { DiskTypeSizeMap } from 'app/pages/storage/modules/pool-manager/interfaces/disk-type-size-map.interface';
import { SizeAndType } from 'app/pages/storage/modules/pool-manager/interfaces/size-and-type.interface';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import {
  hasDeepChanges, setModelValueIfNotSame, watchModel,
} from 'app/pages/storage/modules/pool-manager/utils/form.utils';
import { getDiskTypeSizeMap } from 'app/pages/storage/modules/pool-manager/utils/get-disk-type-size-map.utils';

interface DiskSizeModel {
  sizeAndType: SizeAndType | null;
  treatDiskSizeAsMinimum: boolean;
}

// `null` — not an empty object — is the "nothing picked" value: tn-select only shows its
// placeholder for a null value, and renders `String(value)` for anything else.
const defaultModel: DiskSizeModel = {
  sizeAndType: null,
  treatDiskSizeAsMinimum: false,
};

@Component({
  selector: 'ix-disk-size-dropdowns',
  templateUrl: './disk-size-selects.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnCheckboxLabelDirective,
    TranslateModule,
  ],
})
export class DiskSizeSelectsComponent implements OnChanges {
  private store = inject(PoolManagerStore);
  private destroyRef = inject(DestroyRef);

  readonly layout = input.required<CreateVdevLayout>();
  readonly type = input.required<VDevType>();
  readonly inventory = input.required<DetailsDisk[]>();
  readonly isStepActive = input(false);

  readonly disksSelected = output<DetailsDisk[]>();

  protected diskSizeAndTypeOptions = signal<SelectOption<SizeAndType>[]>([]);

  protected sizeDisksMap: DiskTypeSizeMap = { [DiskType.Hdd]: {}, [DiskType.Ssd]: {} };
  protected compareSizeAndTypeWith = isEqual;

  protected canSelectLargerDisk = signal(false);

  protected readonly treatDiskSizeAsMinimumLabel = T('Treat Disk Size as Minimum');
  protected readonly treatDiskSizeAsMinimumHint = T('If checked, disks of the selected size or larger will be used. If unchecked, only disks of the selected size will be used.');

  /**
   * `tn-checkbox` emits `label` as the input's `aria-label`, overriding the projected content as the
   * accessible name, so the label has to carry the hint the surrounding `tn-form-field` shows as a
   * tooltip. Composed through a translatable pattern so translators control clause order and punctuation.
   *
   * The tooltip can't be exposed as an `aria-describedby` description: `tn-checkbox` doesn't consume
   * `TN_FORM_FIELD_CONTEXT` and hard-wires `aria-describedby` to its own error id. Same trade-off as
   * `UnlockSedDisksComponent`; revisit once `tn-checkbox` wires up the field context.
   */
  protected readonly treatDiskSizeAsMinimumAriaLabel = translated((translate) => translate.instant(
    '{label}. {hint}',
    {
      label: translate.instant(this.treatDiskSizeAsMinimumLabel),
      hint: translate.instant(this.treatDiskSizeAsMinimumHint),
    },
  ));

  private readonly model = signal<DiskSizeModel>({ ...defaultModel });

  protected readonly form = form(this.model, (path) => {
    required(path.sizeAndType);
  });

  // The value `updateOptions()` filled in by itself, kept until the control holds anything else.
  // The store needs it to tell a suggested size from a picked one.
  private autoSelectedSizeAndType: SizeAndType | null = null;

  constructor() {
    watchModel(this.model, (value, previous) => this.onModelChanged(value, previous));
    this.listenForResetEvents();
  }

  // `null`, not `undefined`, for "nothing picked": the store holds `null` in an untouched
  // topology category and flags a category as changed on any non-deep-equal update, so
  // `undefined` here would reorder `categorySequence` on every inventory change.
  get selectedDiskSize(): number | null {
    return untracked(this.model).sizeAndType?.size ?? null;
  }

  get selectedDiskType(): DiskType | null {
    return untracked(this.model).sizeAndType?.type ?? null;
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    if (hasDeepChanges(changes, 'inventory') || hasDeepChanges(changes, 'layout')) {
      this.updateOptions();
    }
  }

  private listenForResetEvents(): void {
    merge(
      this.store.startOver$,
      this.store.resetStep$.pipe(filter((vdevType) => vdevType === this.type())),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // `reset`, not just a new value: `sizeAndType` is required, so a touched field keeps rendering
        // "Field is required" after a Reset Step.
        this.form().reset({ ...defaultModel });
      });
  }

  /** What `valueChanges` did: the larger-disk checkbox, the store and the parent all follow the form. */
  private onModelChanged(value: DiskSizeModel, previous: DiskSizeModel): void {
    if (value.sizeAndType !== previous.sizeAndType) {
      const selectedDiskSize = this.selectedDiskSize;
      this.canSelectLargerDisk.set(
        Boolean(selectedDiskSize) && this.inventory().some((disk) => disk.size > selectedDiskSize),
      );
    }

    this.updateStore();
    this.disksSelected.emit(this.getSuitableDisks());
  }

  private updateStore(): void {
    const values = untracked(this.model);

    if (!isEqual(values.sizeAndType, this.autoSelectedSizeAndType)) {
      this.autoSelectedSizeAndType = null;
    }

    this.store.setTopologyCategoryDiskSizes(this.type(), {
      diskSize: this.selectedDiskSize,
      diskType: this.selectedDiskType,
      treatDiskSizeAsMinimum: values.treatDiskSizeAsMinimum,
      isDiskSizeAutoSelected: this.autoSelectedSizeAndType !== null,
    });
  }

  private updateOptions(): void {
    this.sizeDisksMap = getDiskTypeSizeMap(this.inventory());

    const hddOptions = Object.keys(this.sizeDisksMap[DiskType.Hdd])
      .map((size): SelectOption<SizeAndType> => ({
        label: `${buildNormalizedFileSize(Number(size))} (HDD)`,
        value: { size: Number(size), type: DiskType.Hdd },
      }));

    const ssdOptions = Object.keys(this.sizeDisksMap[DiskType.Ssd])
      .map((size): SelectOption<SizeAndType> => ({
        label: `${buildNormalizedFileSize(Number(size))} (SSD)`,
        value: { size: Number(size), type: DiskType.Ssd },
      }));

    const nextOptions = [...hddOptions, ...ssdOptions].sort((a, b) => a.value.size - b.value.size);

    this.diskSizeAndTypeOptions.set(nextOptions);

    if (!nextOptions.some((option) => isEqual(option.value, untracked(this.model).sizeAndType))) {
      // Unconditional, even when already `null`: the change pushes the rebuilt size → disks map so the
      // store regenerates vdevs against current disk objects; otherwise its identity check resets the step.
      // A "skip the no-op" guard breaks `unsetting-on-fewer-disks.spec.ts`. A model that already holds
      // `null` does not change, so it is pushed here rather than by `watchModel`.
      if (untracked(this.model).sizeAndType === null) {
        this.updateStore();
        this.disksSelected.emit(this.getSuitableDisks());
      } else {
        setModelValueIfNotSame(this.model, 'sizeAndType', null);
      }
    }

    if (nextOptions.length === 1 && this.isStepActive()) {
      // Recorded as auto-selected only when it fills an empty field: a size the user already
      // picked that happens to be the sole option stays the user's.
      if (untracked(this.model).sizeAndType === null) {
        this.autoSelectedSizeAndType = nextOptions[0].value;
      }
      setModelValueIfNotSame(this.model, 'sizeAndType', nextOptions[0].value);
    }
  }

  private getSuitableDisks(): DetailsDisk[] {
    const selectedDiskSize = this.selectedDiskSize;
    const selectedDiskType = this.selectedDiskType;

    if (!selectedDiskSize || !selectedDiskType) {
      return [];
    }

    if (!untracked(this.model).treatDiskSizeAsMinimum) {
      return this.sizeDisksMap[selectedDiskType][selectedDiskSize];
    }

    return this.inventory().filter((disk) => disk.size >= selectedDiskSize && disk.type === selectedDiskType);
  }
}
