import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, input, OnChanges, OnInit, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnButtonComponent, TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { merge } from 'rxjs';
import { filter } from 'rxjs/operators';
import { CreateVdevLayout, VDevType } from 'app/enums/v-dev-type.enum';
import { generateOptionsRange } from 'app/helpers/options.helper';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import { Option, SelectOption } from 'app/interfaces/option.interface';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { DiskSizeSelectsComponent } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/components/layout-step/automated-disk-selection/disk-size-selects/disk-size-selects.component';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import {
  hasDeepChanges,
  setModelValueIfNotSame,
  unsetModelValueIfNoMatchingOption,
  watchModel,
} from 'app/pages/storage/modules/pool-manager/utils/form.utils';
import { minDisksPerLayout } from 'app/pages/storage/modules/pool-manager/utils/min-disks-per-layout.constant';

interface NormalSelectionModel {
  width: number | null;
  vdevsNumber: number | null;
}

@Component({
  selector: 'ix-normal-selection',
  templateUrl: './normal-selection.component.html',
  styleUrls: ['./normal-selection.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    DiskSizeSelectsComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnButtonComponent,
    TranslateModule,
  ],
})
export class NormalSelectionComponent implements OnInit, OnChanges {
  protected store = inject(PoolManagerStore);
  private destroyRef = inject(DestroyRef);

  readonly type = input.required<VDevType>();
  readonly layout = input.required<CreateVdevLayout>();
  readonly isStepActive = input<boolean>();
  readonly inventory = input.required<DetailsDisk[]>();
  /** Raised by parity-locked steps so special/dedup mirrors can't fall below the data vdev's redundancy. */
  readonly minMirrorWidth = input<number>(2);

  private readonly model = signal<NormalSelectionModel>({ width: null, vdevsNumber: null });

  /** Both selects stay disabled until the disk size picks some disks. */
  readonly form = form(this.model, (path) => {
    disabled(path.width, { when: () => !this.selectedDisks().length });
    required(path.width);
    disabled(path.vdevsNumber, { when: () => !this.selectedDisks().length });
    required(path.vdevsNumber);
  });

  protected readonly widthOptions = signal<SelectOption[]>([]);
  protected readonly numberOptions = signal<SelectOption[]>([]);

  private readonly selectedDisks = signal<DetailsDisk[]>([]);

  constructor() {
    watchModel(this.model, (value, previous) => {
      if (value.width !== previous.width) {
        this.updateNumberOptions();
      }
      this.updateStore();
    });
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    if (
      hasDeepChanges(changes, 'inventory')
      || hasDeepChanges(changes, 'layout')
      || hasDeepChanges(changes, 'minMirrorWidth')
    ) {
      this.updateWidthOptions();
    }
  }

  ngOnInit(): void {
    this.listenForResetEvents();
  }

  protected isNumberOfVdevsLimitedToOne = computed(() => {
    return this.type() === VDevType.Spare || this.type() === VDevType.Cache || this.type() === VDevType.Log;
  });

  /**
   * Layout's intrinsic minimum width, raised to minMirrorWidth when the
   * layout is Mirror. For other layouts the input is ignored — RAIDZ width
   * is governed by its own parity, not by the data vdev's.
   */
  private effectiveMinWidth(): number {
    const layoutMin = minDisksPerLayout[this.layout()];
    if (this.layout() === CreateVdevLayout.Mirror) {
      return Math.max(layoutMin, this.minMirrorWidth());
    }
    return layoutMin;
  }

  protected onDisksSelected(disks: DetailsDisk[]): void {
    this.selectedDisks.set(disks);
    this.updateWidthOptions();
  }

  private listenForResetEvents(): void {
    merge(
      this.store.startOver$,
      this.store.resetStep$.pipe(filter((vdevType) => vdevType === this.type())),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // `reset`, not just a new value: the fields are required, so a touched one keeps
        // rendering "Field is required" after the user asked for the step to be cleared.
        this.form().reset({
          width: null,
          vdevsNumber: null,
        });
      });
  }

  /**
   * Log/Spare/Cache never show the "Number of VDEVs" control — a single vdev is implied — so the
   * count is derived from the width instead. It has to stay `null` while the width is unset:
   * a category with no width but `vdevsNumber: 1` reads as partially configured to
   * PoolManagerValidationService, which blocks pool creation on an optional step the user only
   * glanced at (or has just cleared with Reset Step) and never actually configured.
   */
  private vdevsNumberFor(width: number | null | undefined, vdevsNumber: number | null | undefined): number | null {
    if (!this.isNumberOfVdevsLimitedToOne()) {
      return vdevsNumber ?? null;
    }
    return width == null ? null : 1;
  }

  /**
   * The whole model, as `form.value` was: both selects are disabled together, and a group with every control
   * disabled reports all of their values.
   */
  private updateStore(): void {
    const values = untracked(this.model);

    this.store.setAutomaticTopologyCategory(this.type(), {
      width: values.width,
      vdevsNumber: this.vdevsNumberFor(values.width, values.vdevsNumber),
    });
  }

  private updateWidthOptions(): void {
    const availableDisks = untracked(this.selectedDisks).length;
    if (!availableDisks) {
      return;
    }
    const minRequired = this.effectiveMinWidth();
    let nextOptions: Option[] = [];

    if (availableDisks && minRequired && availableDisks >= minRequired) {
      nextOptions = generateOptionsRange(minRequired, availableDisks);
    }

    this.widthOptions.set(nextOptions);

    unsetModelValueIfNoMatchingOption(this.model, 'width', nextOptions);

    if (nextOptions.length === 1 && this.isStepActive()) {
      setModelValueIfNotSame(this.model, 'width', Number(nextOptions[0].value));
    }

    this.updateNumberOptions();
  }

  private updateNumberOptions(): void {
    const availableDisks = untracked(this.selectedDisks).length;
    if (!availableDisks) {
      return;
    }

    const width = untracked(this.model).width;
    let nextOptions: Option[] = [];

    if (width) {
      const maxNumber = Math.floor(availableDisks / width);
      nextOptions = generateOptionsRange(1, maxNumber);
    }

    this.numberOptions.set(nextOptions);

    unsetModelValueIfNoMatchingOption(this.model, 'vdevsNumber', nextOptions);

    if (nextOptions.length === 1 && this.isStepActive()) {
      setModelValueIfNotSame(this.model, 'vdevsNumber', Number(nextOptions[0].value));
    }
  }
}
