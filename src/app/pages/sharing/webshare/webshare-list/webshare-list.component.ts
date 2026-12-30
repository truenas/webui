import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, viewChild, DestroyRef,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker, TnBannerComponent, TnButtonComponent, TnCardComponent, TnCardHeaderActionsDirective,
  TnCellDefDirective, TnEmptyComponent, TnIconComponent,
  TnRowActionsDefDirective,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective, TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import { filter, map } from 'rxjs';
import { combineLatestWith } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { helptextSharingWebshare } from 'app/helptext/sharing/webshare/webshare';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import { TableColumnPickerComponent } from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import {
  createTable, dataProviderLoading, dataProviderRows, mapTnSortToTableSort, toDisplayedColumns, toUniqueRowTag,
  withCardTitle,
} from 'app/modules/tn-table/utils';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { findShareIndexes } from 'app/pages/sharing/components/truesearch-status/truesearch-status.utils';
import { webshareListElements } from 'app/pages/sharing/webshare/webshare-list/webshare-list.elements';
import { WebShareOpenButtonComponent } from 'app/pages/sharing/webshare/webshare-open-button/webshare-open-button.component';
import { WebShareSharesFormComponent } from 'app/pages/sharing/webshare/webshare-shares-form/webshare-shares-form.component';
import { WebShareTableRow } from 'app/pages/sharing/webshare/webshare-table-row.interface';
import { WebShareService } from 'app/pages/sharing/webshare/webshare.service';
import { AppState } from 'app/store';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-webshare-list',
  templateUrl: './webshare-list.component.html',
  styleUrls: ['./webshare-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    TnCardComponent,
    TnCardHeaderActionsDirective,
    ServiceStateButtonComponent,
    PageHeaderComponent,
    BasicSearchComponent,
    TableColumnPickerComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TnTestIdDirective,
    UiSearchDirective,
    TnBannerComponent,
    TnEmptyComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective, TnRowActionsDefDirective,
    TableActionsCellComponent,
    TnTablePagerComponent,
    TnIconComponent,
    TnTooltipDirective,
    TranslateModule,
    WebShareOpenButtonComponent,
    TruesearchStatusComponent,
  ],
})
export class WebShareListComponent implements OnInit {
  protected readonly requiredRoles = [Role.SharingWebshareWrite, Role.SharingWrite];
  protected readonly EmptyType = EmptyType;
  protected readonly searchableElements = webshareListElements;

  private api = inject(ApiService);
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  protected emptyService = inject(EmptyService);
  private store$ = inject(Store<AppState>);
  private destroyRef = inject(DestroyRef);
  private webShareService = inject(WebShareService);
  private truesearchService = inject(TruesearchStatusService);
  private truenasConnectService = inject(TruenasConnectService);
  private router = inject(Router);

  private readonly service$ = this.store$.select(selectService(ServiceName.WebShare));
  protected readonly service = toSignal(this.service$);

  protected searchQuery = signal('');

  private readonly webshares$ = this.webShareService.getWebShareTableRows().pipe(
    takeUntilDestroyed(this.destroyRef),
  );

  // Public: the spec drives filtering/sorting/loading through the provider directly.
  dataProvider = new AsyncDataProvider<WebShareTableRow>(this.webshares$);
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);

  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  protected readonly currentPageCount = toSignal(this.dataProvider.currentPageCount$);

  /** Live TrueSearch indexing status. The column shows while an index covers a share on the page. */
  protected readonly truesearchStatus = toSignal(this.truesearchService.webshareStatus$, { initialValue: null });
  // `[cardEmptyPlaceholder]` looks at `row.truesearch`, which no row has, so a card would show "—" for every share.
  protected readonly hasNoTruesearchIndex = (row: WebShareTableRow): boolean => (
    Boolean(row.isHomeBase) || !findShareIndexes(this.truesearchStatus(), row.path).length
  );

  private readonly hasTruesearchIndexes = computed(() => {
    const status = this.truesearchStatus();
    return this.rows().some((row) => !row.isHomeBase && findShareIndexes(status, row.path).length > 0);
  });

  private readonly hasTruenasConnect$ = this.truenasConnectService.config$.pipe(
    map((config) => config?.status === TruenasConnectStatus.Configured),
  );

  protected readonly hasTruenasConnect = toSignal(this.hasTruenasConnect$);

  protected readonly showNoWebshareUsersNotice = toSignal(this.hasTruenasConnect$.pipe(
    combineLatestWith(this.webShareService.hasWebshareUsers$),
    map(([hasTruenasConnect, hasWebshareUsers]) => hasTruenasConnect && !hasWebshareUsers),
  ));

  protected readonly helptext = helptextSharingWebshare;

  protected readonly openIconName = tnIconMarker('open-in-new', 'mdi');

  protected readonly actions: IconActionConfig<WebShareTableRow>[] = [
    {
      iconName: tnIconMarker('pencil', 'mdi'),
      tooltip: this.translate.instant('Edit'),
      onClick: (row) => this.doEdit(row),
    },
    {
      iconName: tnIconMarker('delete', 'mdi'),
      tooltip: this.translate.instant('Delete'),
      onClick: (row) => this.doDelete(row),
      requiredRoles: this.requiredRoles,
    },
  ];

  // Column model retained purely to drive <ix-table-column-picker>
  // (visibility + saved prefs); tn-table renders cells from the template and
  // derives its `displayedColumns` from these via `toDisplayedColumns`.
  protected readonly columns = signal(createTable<WebShareTableRow>([
    column({
      title: this.translate.instant('Name'),
      propertyName: 'name',
    }),
    column({
      title: this.translate.instant('Path'),
      propertyName: 'path',
    }),
  ]));

  private readonly table = viewChild<TnTableComponent<WebShareTableRow>>(TnTableComponent);
  private readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  protected readonly displayedColumns = computed(() => {
    const columns = withCardTitle(toDisplayedColumns(this.columns()), 'name', this.isCardMode());
    if (this.hasTruesearchIndexes()) {
      columns.push('truesearch');
    }
    return columns;
  });

  // Seeds both the data provider and the table's sort bindings, so the header arrow and the
  // card sort menu show the sort the list opens with.
  private readonly defaultSort: TnSortEvent = { column: 'name', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackByWebShareId = (_index: number, row: WebShareTableRow): number => row.id;

  protected readonly uniqueRowTag = (row: WebShareTableRow): string => toUniqueRowTag(row.name);

  protected ariaLabel(row: WebShareTableRow): string {
    return [row.name, this.translate.instant('WebShare')].join(' ');
  }

  ngOnInit(): void {
    this.dataProvider.load();
    this.setDefaultSort();
    this.dataProvider.emptyType$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.onListFiltered(this.searchQuery());
    });

    // Trigger hostname lookup to enable WebShare opening when not on truenas.direct domain
    this.webShareService.hostnameMapping$.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      error: () => {
        // Error already handled by catchError in hostnameMapping$
      },
    });
  }

  private setDefaultSort(): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<WebShareTableRow>(this.defaultSort, this.displayedColumns(), { columns: this.columns() }),
    );
  }

  onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.set([...columns]);
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<WebShareTableRow>(event, this.displayedColumns(), { columns: this.columns() }),
    );
  }

  onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({
      query,
      columnKeys: ['name', 'path'],
    });
  }

  doAdd(): void {
    this.webShareService.openWebShareForm({
      isNew: true,
      name: '',
      path: '',
    }).pipe(
      filter((success) => success),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.loadWebShareConfig();
    });
  }

  doEdit(row: WebShareTableRow): void {
    this.formPanel.open(WebShareSharesFormComponent, {
      title: this.translate.instant(this.helptext.webshare_form_title_edit),
      inputs: {
        webShareData: {
          id: row.id,
          isNew: false,
          name: row.name,
          path: row.path,
          isHomeBase: row.isHomeBase,
        },
      },
    }).onSuccess(() => this.loadWebShareConfig(), this.destroyRef);
  }

  doDelete(row: WebShareTableRow): void {
    this.dialog.confirmDelete({
      title: this.translate.instant(this.helptext.delete_dialog_title),
      message: this.translate.instant(this.helptext.delete_dialog_message, {
        name: row.name,
        path: row.path,
      }),
      call: () => this.api.call('sharing.webshare.delete', [row.id]),
      successMessage: this.translate.instant('WebShare deleted'),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.loadWebShareConfig());
  }

  private loadWebShareConfig(): void {
    this.dataProvider.load();
  }

  openTruenasConnectDialog(): void {
    this.truenasConnectService.openStatusModal();
  }

  navigateToUsers(): void {
    this.router.navigate(['/credentials', 'users']);
  }
}
