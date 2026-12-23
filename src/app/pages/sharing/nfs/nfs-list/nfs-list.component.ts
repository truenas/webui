import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker, TnButtonComponent, TnCardComponent, TnCardHeaderActionsDirective,
  TnCellDefDirective, TnRowActionsDefDirective, TnEmptyComponent,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective, TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import { map, switchMap, tap } from 'rxjs';
import { emptyListTitles } from 'app/constants/empty-configs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role } from 'app/enums/role.enum';
import { BusyRows } from 'app/helpers/busy-rows.helper';
import { shared } from 'app/helptext/sharing';
import { NfsShare, toNfsShare } from 'app/interfaces/nfs-share.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { YesNoPipe } from 'app/modules/pipes/yes-no/yes-no.pipe';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import { TableColumnPickerComponent } from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import {
  createTable, dataProviderLoading, dataProviderRows, mapTnSortToTableSort, toDisplayedColumns, toUniqueRowTag,
} from 'app/modules/tn-table/utils';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { TableToggleCellComponent } from 'app/modules/tn-table-cells/toggle-cell/table-toggle-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { TierStatusComponent } from 'app/pages/sharing/components/tier-status/tier-status.component';
import { NfsFormComponent } from 'app/pages/sharing/nfs/nfs-form/nfs-form.component';
import { nfsListElements } from 'app/pages/sharing/nfs/nfs-list/nfs-list.elements';
import { splitPath } from 'app/pages/sharing/utils/path-title.utils';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import { getUnavailableReason, isShareUnavailable } from 'app/pages/sharing/utils/share-exported-pool.utils';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

@Component({
  selector: 'ix-nfs-list',
  templateUrl: './nfs-list.component.html',
  styleUrls: ['./nfs-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NgTemplateOutlet,
    PageHeaderComponent,
    TnCardComponent,
    TnCardHeaderActionsDirective,
    BasicSearchComponent,
    TableColumnPickerComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TnTestIdDirective,
    RouterLink,
    UiSearchDirective,
    TnEmptyComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective, TnRowActionsDefDirective,
    TableToggleCellComponent,
    TableActionsCellComponent,
    TierStatusComponent,
    TnTablePagerComponent,
    TnTooltipDirective,
    TranslateModule,
    YesNoPipe,
  ],
})
export class NfsListComponent implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private entitlements = inject(EntitlementsService);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  protected emptyService = inject(EmptyService);
  protected readonly emptyTitle = emptyListTitles.nfsShares;
  private destroyRef = inject(DestroyRef);
  private poolStoreService = inject(poolStore);
  private tierService = inject(SharingTierService);

  protected readonly requiredRoles = [Role.SharingNfsWrite, Role.SharingWrite];
  protected readonly searchableElements = nfsListElements;
  protected readonly EmptyType = EmptyType;

  protected readonly searchQuery = signal('');

  private readonly table = viewChild<TnTableComponent<NfsShare>>(TnTableComponent);
  /** In card mode the column picker hides and the NFS Sessions link moves over the sort bar. */
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);
  protected readonly splitPath = splitPath;
  protected readonly hasNoNetworks = (share: NfsShare): boolean => !share.networks?.length;
  protected readonly hasNoHosts = (share: NfsShare): boolean => !share.hosts?.length;

  private readonly shares$ = this.api.query('sharing.nfs.query').pipe(
    map((shares) => shares.map(toNfsShare)),
    tap((shares) => this.nfsShares = shares),
    takeUntilDestroyed(this.destroyRef),
  );

  protected readonly dataProvider = new AsyncDataProvider<NfsShare>(this.shares$);
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  /** Rows whose toggle is between the path conflict check and the end of the save. */
  protected readonly busyRows = new BusyRows<number>();
  protected readonly currentPageCount = toSignal(this.dataProvider.currentPageCount$);
  /** Tri-state: the column picker is only mounted once this is known (see the template). */
  protected readonly hasNfsSnapshots = this.entitlements.entitled(EntitlementFeature.NfsSnapshot);

  private nfsShares: NfsShare[] = [];
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);

  private tierAction: IconActionConfig<NfsShare> = this.tierService.createChangeTierAction<NfsShare>({
    destroyRef: this.destroyRef,
    reload: () => this.refresh(),
    requiredRoles: this.requiredRoles,
  });

  private readonly editAction: IconActionConfig<NfsShare> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    onClick: (row) => this.doEdit(row),
  };

  private readonly enabledActions = createShareEnabledActions<NfsShare>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.isToggleDisabled(row) || this.busyRows.isBusy(row.id),
    unavailableReason: (row) => this.getEnabledTooltip(row),
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  private readonly deleteAction: IconActionConfig<NfsShare> = {
    iconName: tnIconMarker('delete', 'mdi'),
    tooltip: this.translate.instant('Delete'),
    onClick: (row) => {
      this.dialog.confirmDelete({
        title: this.translate.instant('Delete {name}', { name: row.path }),
        message: this.translate.instant(shared.deleteShareMessage),
        call: () => this.api.call('sharing.nfs.delete', [row.id]),
      }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());
    },
    requiredRoles: this.requiredRoles,
  };

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    this.tierAction,
    this.deleteAction,
  ]);

  // Column model retained purely to drive <ix-table-column-picker>
  // (visibility + saved prefs); tn-table renders cells from the template and
  // derives its `displayedColumns` from these via `toDisplayedColumns`. The
  // `tier` column is reactive (see `displayedColumns`), not picker-managed.
  protected readonly columns = signal(createTable<NfsShare>([
    column({
      title: this.translate.instant('Path'),
      propertyName: 'path',
    }),
    column({
      title: this.translate.instant('Description'),
      propertyName: 'comment',
    }),
    column({
      title: this.translate.instant('Networks'),
      propertyName: 'networks',
    }),
    column({
      title: this.translate.instant('Hosts'),
      propertyName: 'hosts',
    }),
    column({
      title: this.translate.instant('Enabled'),
      propertyName: 'enabled',
    }),
    column({
      title: this.translate.instant('Expose Snapshots'),
      propertyName: 'expose_snapshots',
    }),
  ]));

  /**
   * The column model with the entitlement applied. Like disk-list's SED column, the
   * entitlement only decides whether the column exists here; `hidden` stays the picker's.
   * A column dropped here is unknown to the picker, which treats a saved preference naming it as
   * stale and restores the defaults for every column; one gained later starts hidden until the
   * user picks it, because the saved preference predates it. Both are accepted for the rare
   * entitlement transition, since the alternative is offering a column that cannot be shown.
   */
  protected readonly visibleColumns = computed(() => (
    this.hasNfsSnapshots()
      ? this.columns()
      : this.columns().filter((tableColumn) => tableColumn.propertyName !== 'expose_snapshots')
  ));

  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = toDisplayedColumns(this.visibleColumns());
    // Path titles a card and holds its "Disabled" badge, so a card shows it even when the picker hid it on desktop.
    if (this.isCardMode() && !columns.includes('path')) {
      columns.unshift('path');
    }
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
    return columns;
  });

  private readonly defaultSort: TnSortEvent = { column: 'path', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackByNfsId = (_index: number, row: NfsShare): number => row.id;

  protected readonly uniqueRowTag = (row: NfsShare): string => (
    toUniqueRowTag('nfs-share-' + row.path + '-' + row.comment)
  );

  protected ariaLabel(row: NfsShare): string {
    return [row.path, this.translate.instant('NFS Share')].join(' ');
  }

  protected formatList(values: string[]): string {
    return (values ?? []).join(', ');
  }

  protected isToggleDisabled(row: NfsShare): boolean {
    return isShareUnavailable(row, this.activePoolPaths());
  }

  protected getEnabledTooltip(row: NfsShare): string {
    return this.isToggleDisabled(row)
      ? this.translate.instant(getUnavailableReason(row, this.activePoolPaths()))
      : '';
  }

  ngOnInit(): void {
    this.setDefaultSort();
    this.dataProvider.emptyType$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.onListFiltered(this.searchQuery());
    });

    this.poolStoreService.call.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (pools) => {
        this.activePoolPaths.set(pools.map((pool) => pool.path));
        this.refresh();
      },
      error: () => {
        this.refresh();
      },
    });

    // Prime the tier config so `displayedColumns` reactively reveals the tier
    // column when tiering is enabled, and reload the list on tier-job ticks.
    // Fetched again on each visit: tiering can be changed outside this tab.
    this.tierService.refresh();
    this.tierService.getTierConfig().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.tierService.wireTierJobRefresh({
      destroyRef: this.destroyRef,
      reload: () => this.refresh(),
    });
  }

  private setDefaultSort(): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<NfsShare>(this.defaultSort, this.displayedColumns()));
  }

  protected doAdd(): void {
    this.formPanel.open(NfsFormComponent, {
      title: this.translate.instant('Add NFS Share'),
      inputs: { nfsShareData: { existingNfsShare: undefined } },
    }).onSuccess(() => this.refresh(), this.destroyRef);
  }

  protected doEdit(row: NfsShare): void {
    this.formPanel.open(NfsFormComponent, {
      title: this.translate.instant('Edit NFS Share'),
      inputs: { nfsShareData: { existingNfsShare: row } },
    }).onSuccess(() => this.refresh(), this.destroyRef);
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<NfsShare>(event, this.displayedColumns(), { columns: this.visibleColumns() }),
    );
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({
      query,
      columnKeys: !this.nfsShares.length ? [] : Object.keys(this.nfsShares[0]) as (keyof NfsShare)[],
    });
  }

  // The picker is handed `visibleColumns()`, so its answer is merged into the model rather
  // than replacing it: a column it was never shown must survive.
  protected onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.update((current) => current.map((tableColumn) => (
      columns.find((changed) => changed.propertyName === tableColumn.propertyName) ?? tableColumn
    )));
  }

  private refresh(): void {
    this.dataProvider.load();
  }

  /** `toggle` is the table's switch, put back if the change fails; a card's menu has none. */
  protected onChangeEnabledState(row: NfsShare, toggle?: TableToggleCellComponent): void {
    const enabled = !row.enabled;
    let isSaved = false;
    // Only an enabled share is a consumer of its path.
    this.pathConflicts.confirmConflictsWhen(
      enabled,
      () => this.api.call('sharing.nfs.path_compatibility_checks', [[row.path]]),
    ).pipe(
      switchMap((options) => this.api.call('sharing.nfs.update', [row.id, { enabled }, options])),
      this.busyRows.track(row.id),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        isSaved = true;
        this.dataProvider.load();
      },
      error: (error: unknown) => {
        // A reload re-emits the unchanged row, so the optimistic flip has to be undone on the cell itself.
        toggle?.revert();
        this.errorHandler.showErrorModal(error);
      },
      complete: () => {
        // Declined to share the path with its other consumers.
        if (!isSaved) {
          toggle?.revert();
        }
      },
    });
  }
}
