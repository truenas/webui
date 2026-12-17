import { KeyValuePipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, effect, inject, signal, untracked,
} from '@angular/core';
import { form } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnCheckboxLabelDirective, TnFormFieldComponent, TnRadioComponent,
  TnRadioGroupComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { uniq } from 'lodash-es';
import { translated } from 'app/helpers/translated.helper';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { getNonUniqueSerialDisksWarning } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/components/pool-warnings/get-non-unique-serial-disks';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { DiskStore } from 'app/pages/storage/modules/pool-manager/store/disk.store';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import {
  hasActiveSedSecurity, hasExportedPool, hasNonUniqueSerial, suitsEncryptionType,
} from 'app/pages/storage/modules/pool-manager/utils/disk.utils';

interface PoolWarningsModel {
  allowNonUniqueSerialDisks: boolean;
  allowExportedPools: string[];
}

@Component({
  selector: 'ix-pool-warnings',
  templateUrl: './pool-warnings.component.html',
  styleUrls: ['./pool-warnings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    signalFormImports,
    WarningComponent,
    TnFormFieldComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TnCheckboxLabelDirective,
    TranslateModule,
    KeyValuePipe,
  ],
})
export class PoolWarningsComponent {
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  private store = inject(PoolManagerStore);
  private diskStore = inject(DiskStore);

  private readonly model = signal<PoolWarningsModel>({
    allowNonUniqueSerialDisks: false,
    allowExportedPools: [],
  });

  protected readonly form = form(this.model);

  // The key, not the resolved string — the template pipes it, so it re-translates on a language
  // switch instead of freezing at construction time.
  protected readonly exportedPoolsWarning = helptextPoolCreation.exportedDisksWarning;

  nonUniqueSerialDisks: DetailsDisk[] = [];
  nonUniqueSerialDisksTooltip: string;

  disksWithExportedPools: DetailsDisk[] = [];

  /** Locked or initialized SEDs left out of a pool without SED encryption. */
  protected hiddenSedDiskNames: string[] = [];
  protected readonly hiddenSedDisksWarning = helptextPoolCreation.hiddenSedDisksWarning;
  poolAndDisks = new Map<string, string[]>();

  // `translated`, not a plain field: the labels are composed in TypeScript rather than
  // piped in the template, so `instant()` alone would freeze them in whatever language was
  // active when the component was constructed.
  protected readonly allowNonUniqueSerialDisksOptions = translated<Option<boolean>[]>(
    (translate) => [
      { label: translate.instant('Allow'), value: true },
      { label: translate.instant('Don\'t Allow'), value: false },
    ],
  );

  constructor() {
    this.initUnsafeDisksWarnings();
    this.connectWarningsToStore();
  }

  /** Names the exported-pool checkbox group; single-instance component, so a static id is safe. */
  protected readonly exportedPoolsLabelId = 'exported-pools-group-label';

  protected checkboxChanged(pool: string, checked: boolean): void {
    let allowExportedPools = [...this.model().allowExportedPools];

    if (checked) {
      allowExportedPools = [...allowExportedPools, pool];
    } else {
      allowExportedPools = allowExportedPools.filter((item) => item !== pool);
    }
    this.model.update((model) => ({ ...model, allowExportedPools }));
  }

  private initUnsafeDisksWarnings(): void {
    effect(() => {
      const allDisks = this.diskStore.selectableDisks();
      const encryptionType = this.store.encryptionType();

      // Untracked: pruning allowed pools updates the store, which must not re-run this effect.
      untracked(() => {
        const filteredDisks = allDisks.filter((disk) => suitsEncryptionType(disk, encryptionType));

        // An SED pool leaves out plain disks, which needs no explaining; any other pool leaves out
        // SEDs whose security is on, and the user should know where those disks went.
        this.hiddenSedDiskNames = encryptionType === EncryptionType.Sed
          ? []
          : allDisks.filter(hasActiveSedSecurity).map((disk) => disk.devname);

        this.nonUniqueSerialDisks = filteredDisks.filter(hasNonUniqueSerial);
        this.disksWithExportedPools = filteredDisks.filter(hasExportedPool);

        this.setNonUniqueSerialDisksWarning();
        this.setExportedPoolOptions();
        this.cdr.markForCheck();
      });
    });
  }

  private setNonUniqueSerialDisksWarning(): void {
    this.nonUniqueSerialDisksTooltip = getNonUniqueSerialDisksWarning(this.nonUniqueSerialDisks, this.translate);
  }

  private setExportedPoolOptions(): void {
    this.poolAndDisks.clear();
    const exportedPools = this.disksWithExportedPools
      .map((disk) => disk.exported_zpool)
      .filter((pool): pool is string => !!pool);
    uniq(exportedPools).forEach((pool) => {
      this.poolAndDisks.set(pool, this.getDiskNamesByPool(pool));
    });
    this.pruneAllowedExportedPools();
  }

  /**
   * Drops allowances for pools that no longer have a checkbox. The disk list is re-filtered
   * whenever the encryption type changes (SED keeps only SED-capable disks), so a pool the user
   * allowed can disappear from the form — and without this the store would keep being told to
   * allow a pool the user can neither see nor uncheck.
   */
  private pruneAllowedExportedPools(): void {
    const allowedPools = this.model().allowExportedPools;
    const survivingPools = allowedPools.filter((pool) => this.poolAndDisks.has(pool));

    // Guarded so an unchanged list doesn't push a redundant update to the store.
    if (survivingPools.length !== allowedPools.length) {
      this.model.update((model) => ({ ...model, allowExportedPools: survivingPools }));
    }
  }

  private getDiskNamesByPool(pool: string): string[] {
    return this.disksWithExportedPools.filter((item) => item.exported_zpool === pool).map((item) => item.devname);
  }

  private connectWarningsToStore(): void {
    effect(() => {
      const { allowExportedPools, allowNonUniqueSerialDisks } = this.model();
      untracked(() => {
        this.store.setDiskWarningOptions({
          allowExportedPools,
          allowNonUniqueSerialDisks,
        });
      });
    });
  }
}
