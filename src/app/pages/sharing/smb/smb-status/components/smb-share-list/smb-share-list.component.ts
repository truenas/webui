import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCardComponent, TnCardHeaderActionsDirective, TnCellDefDirective,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import { map, tap } from 'rxjs';
import { SmbInfoLevel } from 'app/enums/smb-info-level.enum';
import { SmbShareInfo, toSmbStatus } from 'app/interfaces/smb-status.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import { TableColumnPickerComponent } from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import {
  createTable, dataProviderLoading, dataProviderRows, mapTnSortToTableSort, toDisplayedColumns, toUniqueRowTag,
  withCardTitle,
} from 'app/modules/tn-table/utils';
import { ApiService } from 'app/modules/websocket/api.service';

@Component({
  selector: 'ix-smb-share-list',
  templateUrl: './smb-share-list.component.html',
  styleUrls: ['./smb-share-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnCardHeaderActionsDirective,
    BasicSearchComponent,
    TableColumnPickerComponent,
    TnTestIdDirective,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnTablePagerComponent,
    TranslateModule,
  ],
})
export class SmbShareListComponent implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  protected emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);

  searchQuery = signal('');
  private readonly smbStatus$ = this.api.call('smb.status', [SmbInfoLevel.Shares]).pipe(
    map((response) => toSmbStatus<SmbShareInfo>(response)),
    tap((shares: SmbShareInfo[]) => {
      this.shares = shares;
      if (this.searchQuery()) {
        this.onListFiltered(this.searchQuery());
      }
    }),
    takeUntilDestroyed(this.destroyRef),
  );

  dataProvider = new AsyncDataProvider<SmbShareInfo>(this.smbStatus$);
  protected readonly hasNoEncryption = (row: SmbShareInfo): boolean => !row.encryption?.cipher;
  protected readonly hasNoSigning = (row: SmbShareInfo): boolean => !row.signing?.cipher;
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  shares: SmbShareInfo[] = [];

  protected readonly columns = signal(createTable<SmbShareInfo>([
    column({ title: this.translate.instant('Service'), propertyName: 'service' }),
    column({ title: this.translate.instant('Session ID'), propertyName: 'session_id' }),
    column({ title: this.translate.instant('Machine'), propertyName: 'machine' }),
    column({ title: this.translate.instant('Connected at'), propertyName: 'connected_at' }),
    column({
      title: this.translate.instant('Encryption'),
      propertyName: 'encryption',
      getValue: (row) => row.encryption.cipher,
    }),
    column({
      title: this.translate.instant('Signing'),
      propertyName: 'signing',
      getValue: (row) => row.signing.cipher,
    }),
  ]));

  private readonly table = viewChild<TnTableComponent<SmbShareInfo>>(TnTableComponent);
  private readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  protected readonly displayedColumns = computed(() => (
    withCardTitle(toDisplayedColumns(this.columns()), 'service', this.isCardMode())
  ));

  protected readonly trackByShare = (_index: number, row: SmbShareInfo): string => {
    return `${row.server_id.unique_id}-${row.machine}`;
  };

  ngOnInit(): void {
    this.loadData();
    this.dataProvider.emptyType$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.onListFiltered(this.searchQuery());
    });
  }

  /** Also called by the SMB Status page's Refresh, which sits above the tabs. */
  loadData(): void {
    this.dataProvider.load();
  }

  onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({
      query,
      columnKeys: ['session_id', 'service', 'machine', 'connected_at'],
    });
  }

  protected readonly uniqueRowTag = (row: SmbShareInfo): string => (
    toUniqueRowTag('smb-share-' + row.server_id.unique_id + '-' + row.machine)
  );

  protected onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.set([...columns]);
    this.cdr.markForCheck();
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<SmbShareInfo>(event, this.displayedColumns(), { columns: this.columns() }),
    );
  }
}
