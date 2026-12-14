import {
  ChangeDetectionStrategy, Component, DestroyRef, input, OnChanges, OnInit, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { disabled, form } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { range } from 'lodash-es';
import { merge } from 'rxjs';
import { filter } from 'rxjs/operators';
import { CreateVdevLayout, VDevType } from 'app/enums/v-dev-type.enum';
import { generateOptionsRange } from 'app/helpers/options.helper';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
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

const parityDisksPerGroup = {
  [CreateVdevLayout.Draid1]: 1,
  [CreateVdevLayout.Draid2]: 2,
  [CreateVdevLayout.Draid3]: 3,
};

const maxDisksInDraidGroup = 255;

const defaultDataDevicesPerGroup = 8;

interface DraidSelectionModel {
  children: number | null;
  dataDevicesPerGroup: number | null;
  spares: number | null;
  vdevsNumber: number | null;
}

const defaultModel: DraidSelectionModel = {
  children: null,
  dataDevicesPerGroup: defaultDataDevicesPerGroup,
  spares: 0,
  vdevsNumber: 1,
};

@Component({
  selector: 'ix-draid-selection',
  templateUrl: './draid-selection.component.html',
  styleUrls: ['./draid-selection.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    DiskSizeSelectsComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class DraidSelectionComponent implements OnInit, OnChanges {
  private store = inject(PoolManagerStore);
  private destroyRef = inject(DestroyRef);

  readonly type = input.required<VDevType>();
  readonly layout = input.required<CreateVdevLayout.Draid1 | CreateVdevLayout.Draid2 | CreateVdevLayout.Draid3>();
  readonly inventory = input<DetailsDisk[]>();
  readonly isStepActive = input<boolean>(false);

  private readonly model = signal<DraidSelectionModel>({ ...defaultModel });

  /** Every select stays disabled until the disk size picks some disks. */
  readonly form = form(this.model, (path) => {
    const hasNoDisks = (): boolean => !this.selectedDisks().length;
    disabled(path.children, { when: hasNoDisks });
    disabled(path.dataDevicesPerGroup, { when: hasNoDisks });
    disabled(path.spares, { when: hasNoDisks });
    disabled(path.vdevsNumber, { when: hasNoDisks });
  });

  protected readonly dataDevicesPerGroupOptions = signal<SelectOption[]>([]);
  protected readonly sparesOptions = signal<SelectOption[]>([]);
  protected readonly vdevsNumberOptions = signal<SelectOption[]>([]);
  protected readonly widthOptions = signal<SelectOption[]>([]);

  /**
   * Total number of disks to work with.
   */
  private readonly selectedDisks = signal<DetailsDisk[]>([]);

  constructor() {
    // Each select narrows the options of the next one; the store hears every change.
    watchModel(this.model, (value, previous) => {
      if (value.dataDevicesPerGroup !== previous.dataDevicesPerGroup) {
        this.updateSparesOptions();
      } else if (value.spares !== previous.spares) {
        this.updateChildrenOptions();
      } else if (value.children !== previous.children) {
        this.updateVdevsNumberOptions();
      }
      this.updateStore();
    });
  }

  readonly helptext = helptextPoolCreation;

  get parityDevices(): number {
    return parityDisksPerGroup[this.layout()];
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    if (hasDeepChanges(changes, 'layout') || hasDeepChanges(changes, 'inventory')) {
      this.updateDataDevicesOptions();
    }
  }

  ngOnInit(): void {
    this.listenForResetEvents();
  }

  protected onDisksSelected(disks: DetailsDisk[]): void {
    this.selectedDisks.set(disks);
    this.updateDataDevicesOptions();
    this.updateChildrenOptions();
  }

  private listenForResetEvents(): void {
    merge(
      this.store.startOver$,
      this.store.resetStep$.pipe(filter((vdevType) => vdevType === this.type())),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.model.set({ ...defaultModel });

        // The defaults aren't necessarily valid for the current disks, and `tn-select` shows a value
        // with no matching option, so re-derive the options to blank unsupported values. Done here rather
        // than via the disk-size child's reset, so the result holds whichever reset subscriber runs first.
        this.updateDataDevicesOptions();
      });
  }

  /** The whole model, as `getRawValue()` was, disabled selects included. */
  private updateStore(): void {
    const values = untracked(this.model);

    this.store.setAutomaticTopologyCategory(this.type(), {
      width: values.children,
      draidDataDisks: values.dataDevicesPerGroup,
      draidSpareDisks: values.spares,
      vdevsNumber: values.vdevsNumber,
    });
  }

  private updateDataDevicesOptions(): void {
    const maxPossibleGroups = untracked(this.selectedDisks).length - this.parityDevices;
    let nextOptions: Option[] = [];
    if (maxPossibleGroups) {
      nextOptions = generateOptionsRange(2, maxPossibleGroups);
    }

    unsetModelValueIfNoMatchingOption(this.model, 'dataDevicesPerGroup', nextOptions);

    if (nextOptions.length === 1 && this.isStepActive()) {
      setModelValueIfNotSame(
        this.model,
        'dataDevicesPerGroup',
        Number(nextOptions[0].value),
      );
    }

    this.dataDevicesPerGroupOptions.set(nextOptions);
    this.updateSparesOptions();
  }

  private updateSparesOptions(): void {
    const dataDevices = untracked(this.model).dataDevicesPerGroup;
    const maxPossibleSpares = untracked(this.selectedDisks).length - dataDevices - this.parityDevices;
    let nextOptions: Option[] = [];
    if (maxPossibleSpares >= 0) {
      nextOptions = generateOptionsRange(0, maxPossibleSpares);
    }

    if (!nextOptions.length) {
      // Nothing to fall back to — not even 0, which is only an option once the selected disks
      // can cover the parity and data devices. Blank the control rather than leaving its
      // declared default rendered over a "No options" dropdown, matching the sibling selects.
      unsetModelValueIfNoMatchingOption(this.model, 'spares', nextOptions);
    } else if (!nextOptions.some((option) => option.value === untracked(this.model).spares)) {
      setModelValueIfNotSame(
        this.model,
        'spares',
        0,
      );
    }

    this.sparesOptions.set(nextOptions);

    this.updateChildrenOptions();
  }

  private updateChildrenOptions(): void {
    const maxPossibleWidth = untracked(this.selectedDisks).length;
    const dataDevices = untracked(this.model).dataDevicesPerGroup;
    const hotSpares = untracked(this.model).spares;
    const groupSize = Math.min(dataDevices + this.parityDevices, maxDisksInDraidGroup);

    let nextOptions: Option[] = [];
    if ((groupSize + hotSpares) <= maxPossibleWidth && dataDevices) {
      nextOptions = range(groupSize + hotSpares, maxPossibleWidth + 1).map((noOfChildren) => {
        return {
          label: String(noOfChildren),
          value: noOfChildren,
        };
      });
    }

    unsetModelValueIfNoMatchingOption(this.model, 'children', nextOptions);

    // Only default to the optimal width when there is one. With no disks selected
    // `maxPossibleWidth` is 0, and defaulting to it would leave a meaningless "Children: 0"
    // in the control — invisible with the legacy select (which blanked a value that matched no
    // option) but rendered verbatim by `tn-select`. `unsetControlIfNoMatchingOption` above has
    // already blanked the control by then, so skipping the default leaves it empty.
    if (this.isStepActive() && maxPossibleWidth) {
      setModelValueIfNotSame(
        this.model,
        'children',
        maxPossibleWidth,
      );
    }

    this.widthOptions.set(nextOptions);
    this.updateVdevsNumberOptions();
  }

  private updateVdevsNumberOptions(): void {
    const width = Number(untracked(this.model).children);
    let maxPossibleVdevs = 0;
    if (width > 0) {
      maxPossibleVdevs = Math.floor(untracked(this.selectedDisks).length / width);
    }

    let nextOptions: Option[] = [];
    if (maxPossibleVdevs > 0) {
      nextOptions = generateOptionsRange(1, maxPossibleVdevs);
    }

    unsetModelValueIfNoMatchingOption(this.model, 'vdevsNumber', nextOptions);

    if (nextOptions.length === 1 && this.isStepActive()) {
      setModelValueIfNotSame(
        this.model,
        'vdevsNumber',
        Number(nextOptions[0].value),
      );
    }

    this.vdevsNumberOptions.set(nextOptions);
  }
}
