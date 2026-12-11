import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal,
} from '@angular/core';
import { disabled, form, FormRoot } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnInputComponent, TnSelectComponent, tnIconMarker,
} from '@truenas/ui-components';
import { uniq } from 'lodash-es';
import { DiskType } from 'app/enums/disk-type.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import {
  ManualDiskSelectionStore,
} from 'app/pages/storage/modules/pool-manager/components/manual-disk-selection/store/manual-disk-selection.store';

interface DiskFiltersModel {
  search: string;
  /** `''` or `null` (the select's empty option) for any type. */
  diskType: DiskType | '' | null;
  diskSize: string | null;
  sedCapable: boolean;
}

/** Without `sedCapable` when the pool uses SED, as that filter is then locked. */
export type ManualDiskSelectionFilters = Partial<DiskFiltersModel>;

@Component({
  selector: 'ix-manual-selection-disk-filters',
  templateUrl: './manual-selection-disk-filters.component.html',
  styleUrls: ['./manual-selection-disk-filters.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
})
export class ManualSelectionDiskFiltersComponent {
  private store = inject(ManualDiskSelectionStore);

  readonly isSedEncryption = input<boolean>(false);
  readonly filtersUpdated = output<ManualDiskSelectionFilters>();

  private readonly model = signal<DiskFiltersModel>({
    search: '',
    diskType: '',
    diskSize: '',
    sedCapable: false,
  });

  protected readonly form = form(this.model, (path) => {
    disabled(path.sedCapable, { when: () => this.isSedEncryption() });
  });

  protected readonly typeOptions = computed(() => {
    const types = uniq(this.store.inventory().map((disk) => disk.type));
    return types.map((type) => ({ label: ignoreTranslation(type), value: type }));
  });

  protected readonly sizeOptions = computed(() => {
    const diskSizes = this.store.inventory().toSorted((a, b) => a.size - b.size).map((disk) => disk.size);
    const sizeLabels = diskSizes.map((size) => buildNormalizedFileSize(size));
    const uniqueLabels = uniq(sizeLabels);
    return uniqueLabels.map((size: string) => ({ label: size, value: size }));
  });

  constructor() {
    effect(() => {
      if (this.isSedEncryption()) {
        this.model.update((model) => ({ ...model, sedCapable: true }));
      }
    });

    effect(() => this.filtersUpdated.emit(activeValue(this.form)));
  }

  protected readonly tnIconMarker = tnIconMarker;
}
