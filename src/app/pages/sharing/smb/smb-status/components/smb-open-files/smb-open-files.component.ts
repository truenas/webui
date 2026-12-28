import {
  ChangeDetectionStrategy, Component, computed, input, OnChanges, inject, signal,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCardComponent, TnCardHeaderDirective, TnCellDefDirective, TnTableColumnDirective,
  TnTableComponent, TnTablePagerComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { of, switchMap } from 'rxjs';
import { emptyListTitles } from 'app/constants/empty-configs';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';
import { SmbLockInfo, SmbOpenInfo } from 'app/interfaces/smb-status.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import {
  createTable, dataProviderLoading, dataProviderRows, toDisplayedColumns, toUniqueRowTag,
} from 'app/modules/tn-table/utils';

@Component({
  selector: 'ix-smb-open-files',
  templateUrl: './smb-open-files.component.html',
  styleUrls: ['./smb-open-files.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnCardHeaderDirective,
    TnTestIdDirective,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnTablePagerComponent,
    TranslateModule,
  ],
})
export class SmbOpenFilesComponent implements OnChanges {
  private translate = inject(TranslateService);
  protected emptyService = inject(EmptyService);
  protected readonly emptyTitle = emptyListTitles.openFiles;

  lock = input<SmbLockInfo>();
  /** Two-way bound to the pager, so hiding it follows the page size in use, including one the user picks. */
  protected readonly pageSize = signal(50);
  files = computed<SmbOpenInfo[]>(() => {
    return Object.values(this.lock()?.opens || []);
  });

  // The provider is rebuilt whenever the lock input changes, so it is held in a
  // signal and adapted via the Signal<provider> helper overload (see target-list).
  dataProvider = signal(new AsyncDataProvider<SmbOpenInfo>(of([] as SmbOpenInfo[])));
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(
    toObservable(this.dataProvider).pipe(switchMap((provider) => provider.emptyType$)),
  );

  protected readonly columns = signal(createTable<SmbOpenInfo>([
    column({
      title: this.translate.instant('Server'),
      propertyName: 'server_id',
      getValue: (row) => {
        return Object.values(row.server_id).join(':');
      },
    }),
    column({
      title: this.translate.instant('Username'),
      propertyName: 'uid',
      getValue: (row) => {
        return `${row.username} (${row.uid})`;
      },
    }),
    column({ title: this.translate.instant('Opened at'), propertyName: 'opened_at' }),
  ]));

  protected readonly displayedColumns = computed(() => toDisplayedColumns(this.columns()));

  protected readonly trackByOpenFile = (_index: number, row: SmbOpenInfo): string => {
    return `${row.username}-${row.uid}`;
  };

  protected formatServer(row: SmbOpenInfo): string {
    return Object.values(row.server_id).join(':');
  }

  protected formatUsername(row: SmbOpenInfo): string {
    return `${row.username} (${row.uid})`;
  }

  protected readonly uniqueRowTag = (row: SmbOpenInfo): string => (
    toUniqueRowTag(`smb-open-file-${row.username}-${row.uid}`)
  );

  private createProvider(): void {
    const provider = new AsyncDataProvider(of(this.files()));
    this.dataProvider.set(provider);
    provider.load();
  }

  ngOnChanges(changes: IxSimpleChanges<this>): void {
    if (changes.lock.firstChange || changes.lock.currentValue !== changes.lock.previousValue) {
      this.createProvider();
    }
  }
}
