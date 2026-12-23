import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnButtonToggleComponent, TnCardComponent, TnCardHeaderActionsDirective,
  TnCardHeaderDirective, TnButtonToggleGroupComponent, TnCellDefDirective, TnEmptyComponent,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective, type TnSortEvent,
} from '@truenas/ui-components';
import { combineLatest, map, tap } from 'rxjs';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { stringToTitleCase } from 'app/helpers/string-to-title-case';
import {
  Nfs3Session, Nfs4Session, NfsType, toNfs4Session,
} from 'app/interfaces/nfs-share.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import { TableColumnPickerComponent } from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import {
  createTable, dataProviderLoading, dataProviderRows, mapTnSortToTableSort, toDisplayedColumns, toUniqueRowTag,
  withCardTitle,
} from 'app/modules/tn-table/utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { nfsSessionListElements } from 'app/pages/sharing/nfs/nfs-session-list/nfs-session-list.elements';

let nextLabelId = 0;

@Component({
  selector: 'ix-nfs-session-list',
  templateUrl: './nfs-session-list.component.html',
  styleUrls: ['./nfs-session-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    FormsModule,
    TnButtonToggleGroupComponent,
    TnButtonToggleComponent,
    TnCardComponent,
    TnCardHeaderDirective,
    TnCardHeaderActionsDirective,
    BasicSearchComponent,
    TnButtonComponent,
    TnTestIdDirective,
    TnEmptyComponent,
    TableColumnPickerComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    UiSearchDirective,
    TnTablePagerComponent,
    TranslateModule,
  ],
})
export class NfsSessionListComponent implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  protected emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);

  protected readonly activeNfsType = signal<NfsType>(NfsType.Nfs3);
  protected readonly searchableElements = nfsSessionListElements;
  protected readonly nfsTypeToggleLabelId = `nfs-type-toggle-label-${nextLabelId++}`;

  protected readonly searchQuery = signal('');
  private sessions: Nfs3Session[] | Nfs4Session['info'][] = [];
  protected readonly NfsType = NfsType;
  protected readonly EmptyType = EmptyType;

  protected readonly nfs3Columns = signal(createTable<Nfs3Session>([
    column({
      title: this.translate.instant('IP'),
      propertyName: 'ip',
    }),
    column({
      title: this.translate.instant('Export'),
      propertyName: 'export',
    }),
  ]));

  protected readonly nfs4Columns = signal(createTable<Nfs4Session['info']>([
    column({
      title: this.translate.instant('Name'),
      propertyName: 'name',
    }),
    column({
      title: this.translate.instant('Client ID'),
      propertyName: 'clientid',
    }),
    column({
      title: this.translate.instant('Address'),
      propertyName: 'address',
    }),
    column({
      title: this.translate.instant('Status'),
      propertyName: 'status',
    }),
    column({
      title: this.translate.instant('Seconds From Last Renew'),
      propertyName: 'seconds from last renew',
    }),
    column({
      title: this.translate.instant('Minor Version'),
      propertyName: 'minor version',
      hidden: true,
    }),
    column({
      title: this.translate.instant('Implementation Domain'),
      hidden: true,
      propertyName: 'Implementation domain',
    }),
    column({
      title: this.translate.instant('Implementation Name'),
      hidden: true,
      propertyName: 'Implementation name',
    }),
    column({
      title: this.translate.instant('Callback State'),
      hidden: true,
      propertyName: 'callback state',
    }),
    column({
      title: this.translate.instant('Callback Address'),
      propertyName: 'callback address',
      hidden: true,
    }),
  ]));

  /** Whichever version's table is on screen: the page shows one at a time. */
  private readonly table = viewChild<TnTableComponent<Nfs3Session | Nfs4Session['info']>>(TnTableComponent);
  private readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  protected readonly nfs3DisplayedColumns = computed(() => (
    withCardTitle(toDisplayedColumns(this.nfs3Columns()), 'ip', this.isCardMode())
  ));

  protected readonly nfs4DisplayedColumns = computed(() => (
    withCardTitle(toDisplayedColumns(this.nfs4Columns()), 'name', this.isCardMode())
  ));

  protected readonly trackByNfs3 = (_index: number, row: Nfs3Session): string => `${row.export}-${row.ip}`;
  protected readonly trackByNfs4 = (_index: number, row: Nfs4Session['info']): string => `${row.address}-${row.clientid}`;

  private readonly nfs3ProviderRequest$ = this.api.query('nfs.get_nfs3_clients').pipe(
    tap((sessions) => {
      this.sessions = sessions;
      if (this.searchQuery()) {
        this.onListFiltered(this.searchQuery());
      }
    }),
    takeUntilDestroyed(this.destroyRef),
  );

  protected readonly nfs3DataProvider = new AsyncDataProvider<Nfs3Session>(this.nfs3ProviderRequest$);
  protected readonly nfs3Rows = dataProviderRows(this.nfs3DataProvider);
  protected readonly nfs3Loading = dataProviderLoading(this.nfs3DataProvider);
  protected readonly nfs3EmptyType = toSignal(this.nfs3DataProvider.emptyType$);

  private readonly nfs4ProviderRequest$ = this.api.query('nfs.get_nfs4_clients').pipe(
    map((sessions) => sessions.map((session) => toNfs4Session(session).info)),
    tap((sessions) => {
      this.sessions = sessions;
      if (this.searchQuery()) {
        this.onListFiltered(this.searchQuery());
      }
    }),
    takeUntilDestroyed(this.destroyRef),
  );

  protected readonly nfs4DataProvider = new AsyncDataProvider<Nfs4Session['info']>(this.nfs4ProviderRequest$);
  protected readonly nfs4Rows = dataProviderRows(this.nfs4DataProvider);
  protected readonly nfs4Loading = dataProviderLoading(this.nfs4DataProvider);
  protected readonly nfs4EmptyType = toSignal(this.nfs4DataProvider.emptyType$);

  protected formatStatus(status: string): string {
    return stringToTitleCase(status);
  }

  protected readonly uniqueRowTag3 = (row: Nfs3Session): string => (
    toUniqueRowTag('nfs3-session-' + row.export + '-' + row.ip)
  );

  protected readonly uniqueRowTag4 = (row: Nfs4Session['info']): string => (
    toUniqueRowTag(`nfs4-session-${row.address}-${row.clientid}`)
  );

  ngOnInit(): void {
    this.loadData();

    combineLatest([this.nfs3DataProvider.emptyType$, this.nfs4DataProvider.emptyType$])
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.onListFiltered(this.searchQuery());
      });
  }

  protected nfsTypeChanged(value: NfsType): void {
    if (this.activeNfsType() === value) {
      return;
    }

    this.activeNfsType.set(value === NfsType.Nfs4 ? NfsType.Nfs4 : NfsType.Nfs3);
    this.loadData();
  }

  protected loadData(): void {
    if (this.activeNfsType() === NfsType.Nfs3) {
      this.nfs3DataProvider.load();
    } else {
      this.nfs4DataProvider.load();
    }
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query?.toString()?.toLowerCase());

    if (this.activeNfsType() === NfsType.Nfs3) {
      this.filterNfs3Data();
    } else {
      this.filterNfs4Data();
    }
  }

  protected onColumnsChange(columns: ReturnType<typeof this.nfs3Columns> | ReturnType<typeof this.nfs4Columns>): void {
    if (this.activeNfsType() === NfsType.Nfs3) {
      this.nfs3Columns.set([...columns as ReturnType<typeof this.nfs3Columns>]);
    } else {
      this.nfs4Columns.set([...columns as ReturnType<typeof this.nfs4Columns>]);
    }
  }

  protected onNfs3SortChange(event: TnSortEvent): void {
    this.nfs3DataProvider.setSorting(
      mapTnSortToTableSort<Nfs3Session>(event, this.nfs3DisplayedColumns(), { columns: this.nfs3Columns() }),
    );
  }

  protected onNfs4SortChange(event: TnSortEvent): void {
    this.nfs4DataProvider.setSorting(
      mapTnSortToTableSort<Nfs4Session['info']>(event, this.nfs4DisplayedColumns(), { columns: this.nfs4Columns() }),
    );
  }

  private filterNfs3Data(): void {
    this.nfs3DataProvider.setFilter({
      list: this.sessions as Nfs3Session[],
      query: this.searchQuery(),
      columnKeys: ['export', 'ip'],
    });
  }

  private filterNfs4Data(): void {
    this.nfs4DataProvider.setFilter({
      list: this.sessions as Nfs4Session['info'][],
      query: this.searchQuery(),
      columnKeys: ['name', 'clientid', 'address', 'status', 'seconds from last renew'],
    });
  }
}
