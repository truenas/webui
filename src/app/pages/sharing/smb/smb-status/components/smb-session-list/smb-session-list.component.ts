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
import { emptyListTitles } from 'app/constants/empty-configs';
import { SmbInfoLevel } from 'app/enums/smb-info-level.enum';
import { SmbSession, toSmbStatus } from 'app/interfaces/smb-status.interface';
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
  selector: 'ix-smb-session-list',
  templateUrl: './smb-session-list.component.html',
  styleUrls: ['./smb-session-list.component.scss'],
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
export class SmbSessionListComponent implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private cdr = inject(ChangeDetectorRef);
  protected emptyService = inject(EmptyService);
  protected readonly emptyTitle = emptyListTitles.smbSessions;
  private destroyRef = inject(DestroyRef);

  searchQuery = signal('');
  private readonly smbStatus$ = this.api.call('smb.status', [SmbInfoLevel.Sessions]).pipe(
    map((response) => toSmbStatus<SmbSession>(response)),
    tap((sessions: SmbSession[]) => {
      this.sessions = sessions;
      if (this.searchQuery()) {
        this.onListFiltered(this.searchQuery());
      }
    }),
    takeUntilDestroyed(this.destroyRef),
  );

  dataProvider = new AsyncDataProvider<SmbSession>(this.smbStatus$);
  protected readonly hasNoEncryption = (row: SmbSession): boolean => !row.encryption?.cipher;
  protected readonly hasNoSigning = (row: SmbSession): boolean => !row.signing?.cipher;
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  sessions: SmbSession[] = [];

  protected readonly columns = signal(createTable<SmbSession>([
    column({ title: this.translate.instant('Session ID'), propertyName: 'session_id' }),
    column({ title: this.translate.instant('Hostname'), propertyName: 'hostname' }),
    column({ title: this.translate.instant('Remote machine'), propertyName: 'remote_machine' }),
    column({ title: this.translate.instant('Username'), propertyName: 'username' }),
    column({ title: this.translate.instant('Groupname'), propertyName: 'groupname' }),
    column({ title: this.translate.instant('UID'), propertyName: 'uid' }),
    column({ title: this.translate.instant('GID'), propertyName: 'gid' }),
    column({ title: this.translate.instant('Session dialect'), propertyName: 'session_dialect' }),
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

  private readonly table = viewChild<TnTableComponent<SmbSession>>(TnTableComponent);
  private readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  protected readonly displayedColumns = computed(() => (
    withCardTitle(toDisplayedColumns(this.columns()), 'username', this.isCardMode())
  ));

  protected readonly trackBySession = (_index: number, row: SmbSession): string => row.session_id;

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
      columnKeys: ['server_id', 'hostname', 'remote_machine', 'username', 'groupname', 'uid', 'gid', 'session_dialect'],
    });
  }

  protected readonly uniqueRowTag = (row: SmbSession): string => toUniqueRowTag('smb-session-' + row.session_id);

  protected onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.set([...columns]);
    this.cdr.markForCheck();
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<SmbSession>(event, this.displayedColumns(), { columns: this.columns() }),
    );
  }
}
