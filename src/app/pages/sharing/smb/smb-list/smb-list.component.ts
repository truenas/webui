import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker, TnButtonComponent, TnCardComponent, TnCardHeaderActionsDirective,
  TnCellDefDirective, TnRowActionsDefDirective, TnEmptyComponent,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective, TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import {
  map, of, switchMap, tap,
} from 'rxjs';
import { emptyListTitles } from 'app/constants/empty-configs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { BusyRows } from 'app/helpers/busy-rows.helper';
import { shared } from 'app/helptext/sharing';
import {
  SmbSharePurpose, SmbShare, ExternalSmbShareOptions, toSmbShare,
} from 'app/interfaces/smb-share.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { LoaderService } from 'app/modules/loader/loader.service';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { YesNoPipe } from 'app/modules/pipes/yes-no/yes-no.pipe';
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
import { TableToggleCellComponent } from 'app/modules/tn-table-cells/toggle-cell/table-toggle-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { TierStatusComponent } from 'app/pages/sharing/components/tier-status/tier-status.component';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { findShareIndexes } from 'app/pages/sharing/components/truesearch-status/truesearch-status.utils';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { smbListElements } from 'app/pages/sharing/smb/smb-list/smb-list.elements';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import { getFilesystemAclUnavailableReason, getUnavailableReason, isShareUnavailable } from 'app/pages/sharing/utils/share-exported-pool.utils';
import { isRootShare } from 'app/pages/sharing/utils/smb.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { ServicesState } from 'app/store/services/services.reducer';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-smb-list',
  templateUrl: './smb-list.component.html',
  styleUrls: ['./smb-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnCardComponent,
    TnCardHeaderActionsDirective,
    ServiceStateButtonComponent,
    BasicSearchComponent,
    TableColumnPickerComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TnTestIdDirective,
    RouterLink,
    NgTemplateOutlet,
    PageHeaderComponent,
    UiSearchDirective,
    TnEmptyComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective, TnRowActionsDefDirective,
    TableToggleCellComponent,
    TableActionsCellComponent,
    TierStatusComponent,
    TruesearchStatusComponent,
    TnTablePagerComponent,
    TnTooltipDirective,
    TranslateModule,
    YesNoPipe,
  ],
})
export class SmbListComponent implements OnInit {
  private loader = inject(LoaderService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  private cdr = inject(ChangeDetectorRef);
  protected emptyService = inject(EmptyService);
  protected readonly emptyTitle = emptyListTitles.smbShares;
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private store$ = inject<Store<ServicesState>>(Store);
  private poolStoreService = inject(poolStore);
  private tierService = inject(SharingTierService);
  private truesearchService = inject(TruesearchStatusService);

  protected readonly requiredRoles = [Role.SharingSmbWrite, Role.SharingWrite];
  protected readonly searchableElements = smbListElements;
  protected readonly EmptyType = EmptyType;

  private readonly service$ = this.store$.select(selectService(ServiceName.Cifs));
  protected readonly service = toSignal(this.service$);

  protected searchQuery = signal('');

  private readonly shares$ = this.api.query('sharing.smb.query').pipe(
    map((shares) => shares.map((share) => toSmbShare(share))),
    tap((shares) => this.smbShares = shares),
    takeUntilDestroyed(this.destroyRef),
  );

  protected dataProvider = new AsyncDataProvider<SmbShare>(this.shares$);
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  /** Rows whose toggle is between the path conflict check and the end of the save. */
  protected readonly busyRows = new BusyRows<number>();
  protected readonly currentPageCount = toSignal(this.dataProvider.currentPageCount$);

  private smbShares: SmbShare[] = [];
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);

  private tierAction: IconActionConfig<SmbShare> = this.tierService.createChangeTierAction<SmbShare>({
    destroyRef: this.destroyRef,
    reload: () => this.dataProvider.load(),
    requiredRoles: this.requiredRoles,
  });

  private readonly editAction: IconActionConfig<SmbShare> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    onClick: (row) => this.doEdit(row),
  };

  private readonly enabledActions = createShareEnabledActions<SmbShare>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.isToggleDisabled(row) || this.busyRows.isBusy(row.id),
    unavailableReason: (row) => this.getEnabledTooltip(row),
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  private readonly otherActions: IconActionConfig<SmbShare>[] = [
    {
      iconName: tnIconMarker('share-variant', 'mdi'),
      tooltip: this.translate.instant('Edit Share ACL'),
      disabled: (row) => of(isShareUnavailable(row, this.activePoolPaths())),
      disabledTooltip: (row: SmbShare) => this.translate.instant(getUnavailableReason(row, this.activePoolPaths())),
      onClick: (row) => this.doEditShareAcl(row),
    },
    {
      iconName: tnIconMarker('security', 'mdi'),
      tooltip: this.translate.instant('Edit Filesystem ACL'),
      disabled: (row) => of(isRootShare(row.path) || isShareUnavailable(row, this.activePoolPaths())),
      disabledTooltip: (row: SmbShare) => this.translate.instant(
        getFilesystemAclUnavailableReason(row, this.activePoolPaths()),
      ),
      onClick: (row) => {
        this.router.navigate(['/', 'datasets', 'acl', 'edit'], {
          queryParams: {
            path: row.path,
            returnUrl: this.router.url,
          },
        });
      },
    },
    this.tierAction,
    {
      iconName: tnIconMarker('delete', 'mdi'),
      tooltip: this.translate.instant('Delete'),
      requiredRoles: this.requiredRoles,
      onClick: (row) => {
        this.dialog.confirmDelete({
          title: this.translate.instant('Unshare {name}', { name: row.name }),
          message: this.translate.instant(shared.deleteShareMessage),
          buttonText: this.translate.instant('Unshare'),
          call: () => this.api.call('sharing.smb.delete', [row.id]),
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.dataProvider.load());
      },
    },
  ];

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    ...this.otherActions,
  ]);

  // Column model retained purely to drive <ix-table-column-picker>;
  // tn-table renders cells from the template and derives `displayedColumns` via
  // `toDisplayedColumns`. The `tier` column is reactive, not picker-managed.
  protected readonly columns = signal(createTable<SmbShare>([
    column({
      title: this.translate.instant('Name'),
      propertyName: 'name',
    }),
    column({
      title: this.translate.instant('Path'),
      propertyName: 'path',
    }),
    column({
      title: this.translate.instant('Description'),
      propertyName: 'comment',
    }),
    column({
      title: this.translate.instant('Enabled'),
      propertyName: 'enabled',
    }),
    column({
      title: this.translate.instant('Audit Logging'),
      propertyName: 'audit',
    }),
  ]));

  private readonly table = viewChild<TnTableComponent<SmbShare>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  /** Live TrueSearch indexing status. The column shows while an index covers a share on the page. */
  protected readonly truesearchStatus = toSignal(this.truesearchService.smbStatus$, { initialValue: null });
  // `[cardEmptyPlaceholder]` looks at `row.truesearch`, which no row has, so a card would show "—" for every share.
  protected readonly hasNoTruesearchIndex = (row: SmbShare): boolean => (
    !findShareIndexes(this.truesearchStatus(), row.path).length
  );

  private readonly hasTruesearchIndexes = computed(() => {
    const status = this.truesearchStatus();
    return this.rows().some((row) => findShareIndexes(status, row.path).length > 0);
  });

  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = withCardTitle(toDisplayedColumns(this.columns()), 'name', this.isCardMode());
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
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

  protected readonly trackBySmbId = (_index: number, row: SmbShare): number => row.id;

  protected readonly uniqueRowTag = (row: SmbShare): string => toUniqueRowTag('smb-' + row.name);

  protected ariaLabel(row: SmbShare): string {
    return [row.name, this.translate.instant('SMB Share')].join(' ');
  }

  protected getPathValue(row: SmbShare): string {
    return (row.options as ExternalSmbShareOptions)?.remote_path?.join(', ') || row.path;
  }

  protected isToggleDisabled(row: SmbShare): boolean {
    return isShareUnavailable(row, this.activePoolPaths());
  }

  protected getEnabledTooltip(row: SmbShare): string {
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
        this.dataProvider.load();
      },
      error: () => {
        this.dataProvider.load();
      },
    });

    // Prime the tier config so `displayedColumns` reactively reveals the tier
    // column when tiering is enabled, and reload the list on tier-job ticks.
    // Fetched again on each visit: tiering can be changed outside this tab.
    this.tierService.refresh();
    this.tierService.getTierConfig().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.tierService.wireTierJobRefresh({
      destroyRef: this.destroyRef,
      reload: () => this.dataProvider.load(),
    });
  }

  private setDefaultSort(): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<SmbShare>(this.defaultSort, this.displayedColumns(), { columns: this.columns() }),
    );
  }

  protected doAdd(): void {
    this.formPanel.open(SmbFormComponent, {
      title: this.translate.instant('Add SMB Share'),
      inputs: { smbShareData: { existingSmbShare: undefined } },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  protected doEdit(row: SmbShare): void {
    this.formPanel.open(SmbFormComponent, {
      title: this.translate.instant('Edit SMB Share'),
      inputs: { smbShareData: { existingSmbShare: row } },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  private doEditShareAcl(row: SmbShare): void {
    // A home share has a name (homes) set; row.name works for other shares.
    const searchName = (row.purpose === SmbSharePurpose.LegacyShare && row.options?.home)
      ? 'homes'
      : row.name;
    this.loader.open();
    this.api.call('sharing.smb.getacl', [{ share_name: searchName }])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((shareAcl) => {
        this.loader.close();
        this.formPanel.open(SmbAclComponent, {
          title: this.translate.instant('Share ACL for {share}', { share: shareAcl.share_name }),
          inputs: { shareName: shareAcl.share_name },
        }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
      });
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<SmbShare>(event, this.displayedColumns(), { columns: this.columns() }),
    );
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({
      query,
      columnKeys: !this.smbShares.length ? [] : Object.keys(this.smbShares[0]) as (keyof SmbShare)[],
    });
    this.cdr.markForCheck();
  }

  protected onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.set([...columns]);
  }

  /** `toggle` is the table's switch, put back if the change fails; a card's menu has none. */
  protected onChangeEnabledState(row: SmbShare, toggle?: TableToggleCellComponent): void {
    const enabled = !row.enabled;
    let isSaved = false;
    // Only an enabled share on a local path is a consumer of that path.
    this.pathConflicts.confirmConflictsWhen(
      enabled && row.path.startsWith('/'),
      () => this.api.call('sharing.smb.path_compatibility_checks', [[row.path]]),
    ).pipe(
      switchMap((options) => this.api.call('sharing.smb.update', [row.id, { enabled }, options]).pipe(
        this.loader.withLoader(),
      )),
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
