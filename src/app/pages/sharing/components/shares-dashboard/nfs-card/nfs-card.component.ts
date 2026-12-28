import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed,
  inject, DestroyRef, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  tnIconMarker,
  TnButtonComponent,
  TnCardComponent,
  TnCardFooterActionsDirective,
  TnCardHeaderActionsDirective,
  TnCardHeaderDirective,
  TnCellDefDirective, TnRowActionsDefDirective,
  TnEmptyComponent,
  TnIconComponent,
  TnSlideToggleComponent,
  TnTableColumnDirective,
  TnTableComponent,
  TnTestIdDirective,
  TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import {
  BehaviorSubject, finalize, map, switchMap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { ServiceName, serviceNames } from 'app/enums/service-name.enum';
import { LoadingMap } from 'app/helpers/operators/accumulate-loading-state.helper';
import { NfsShare, toNfsShare } from 'app/interfaces/nfs-share.interface';
import { CardAlertBadgeComponent } from 'app/modules/alerts/components/card-alert-badge/card-alert-badge.component';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { TablePagerShowMoreComponent } from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { mapTnSortToTableSort, rowTagPair } from 'app/modules/tn-table/utils';
import {
  TableActionsCellComponent,
} from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import {
  TableToggleCellComponent,
} from 'app/modules/tn-table-cells/toggle-cell/table-toggle-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceNfsComponent } from 'app/pages/services/components/service-nfs/service-nfs.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { TierStatusComponent } from 'app/pages/sharing/components/tier-status/tier-status.component';
import { NfsFormComponent } from 'app/pages/sharing/nfs/nfs-form/nfs-form.component';
import { splitPath } from 'app/pages/sharing/utils/path-title.utils';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import { getUnavailableReason, isShareUnavailable } from 'app/pages/sharing/utils/share-exported-pool.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { ServicesState } from 'app/store/services/services.reducer';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-nfs-card',
  templateUrl: './nfs-card.component.html',
  styleUrls: ['./nfs-card.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnButtonComponent,
    TnCardComponent,
    TnCardHeaderDirective,
    TnCardHeaderActionsDirective,
    TnCardFooterActionsDirective,
    TnSlideToggleComponent,
    RequiresRolesDirective,
    TnTestIdDirective,
    TnIconComponent,
    TnTooltipDirective,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective, TnRowActionsDefDirective,
    TablePagerShowMoreComponent,
    TranslateModule,
    AsyncPipe,
    RouterLink,
    TnEmptyComponent,
    CardAlertBadgeComponent,
    TableToggleCellComponent,
    TableActionsCellComponent,
    TierStatusComponent,
  ],
})
export class NfsCardComponent implements OnInit {
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialogService = inject(DialogService);
  private store$ = inject<Store<ServicesState>>(Store);
  protected emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);
  private poolStoreService = inject(poolStore);
  private authService = inject(AuthService);
  protected actionsMenu = inject(ServiceActionsMenuService);
  private tierService = inject(SharingTierService);
  private snackbar = inject(SnackbarService);

  loadingMap$ = new BehaviorSubject<LoadingMap>(new Map());
  private loadingRows = toSignal(this.loadingMap$, { requireSync: true });
  requiredRoles = [Role.SharingNfsWrite, Role.SharingWrite];
  service$ = this.store$.select(selectService(ServiceName.Nfs));
  protected service = toSignal(this.service$);
  private hasAddRole = toSignal(this.authService.hasRole(this.requiredRoles), { initialValue: false });

  protected serviceStatus = computed(() => this.actionsMenu.buildCardHeaderStatus(this.service()));

  protected headerMenuTriggerTestId = computed(() => this.actionsMenu.cardHeaderMenuTriggerTestId(this.service()));

  protected serviceMenu = computed(() => this.actionsMenu.buildServiceCardMenu(
    this.service(),
    this.hasAddRole(),
    () => this.openConfig(),
  ));

  dataProvider: AsyncDataProvider<NfsShare>;
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);
  protected readonly cardMenuPath = ['sharing', 'nfs'];

  private tierAction: IconActionConfig<NfsShare> = this.tierService.createChangeTierAction<NfsShare>({
    destroyRef: this.destroyRef,
    reload: () => this.dataProvider.load(),
    requiredRoles: this.requiredRoles,
  });

  private readonly table = viewChild<TnTableComponent<NfsShare>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  private readonly editAction: IconActionConfig<NfsShare> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    onClick: (row) => this.openForm(row),
  };

  private readonly enabledActions = createShareEnabledActions<NfsShare>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.isToggleDisabled(row) || this.isRowLoading(row),
    unavailableReason: (row) => this.getEnabledTooltip(row),
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  private readonly deleteAction: IconActionConfig<NfsShare> = {
    iconName: tnIconMarker('delete', 'mdi'),
    tooltip: this.translate.instant('Delete'),
    onClick: (row) => this.doDelete(row),
    requiredRoles: this.requiredRoles,
  };

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    this.tierAction,
    this.deleteAction,
  ]);

  /**
   * Column order matches the legacy ix-table columns. The `tier` column is only
   * displayed when tiering is enabled — replacing the old `hidden`/`setColumns`
   * mutation with reactive membership driven by `tierService.tierEnabled()`.
   */
  protected readonly splitPath = splitPath;

  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = ['path', 'comment', 'enabled'];
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
    return columns;
  });

  private readonly defaultSort: TnSortEvent = { column: 'path', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackByNfsId = (_index: number, row: NfsShare): number => row.id;

  private readonly rowTags = rowTagPair<NfsShare>((row) => `card-nfs-share-${row.path}-${row.comment}`);

  protected readonly uniqueRowTag = this.rowTags.uniqueRowTag;

  protected readonly cellRowTag = this.rowTags.cellRowTag;

  protected ariaLabel(row: NfsShare): string {
    return [row.path, this.translate.instant('NFS Share')].join(' ');
  }

  protected isToggleDisabled(row: NfsShare): boolean {
    return isShareUnavailable(row, this.activePoolPaths());
  }

  protected isRowLoading(row: NfsShare): boolean {
    return Boolean(this.loadingRows().get(row.id));
  }

  protected getEnabledTooltip(row: NfsShare): string {
    return this.isToggleDisabled(row)
      ? this.translate.instant(getUnavailableReason(row, this.activePoolPaths()))
      : '';
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<NfsShare>(event, this.displayedColumns()));
  }

  ngOnInit(): void {
    const nfsShares$ = this.api.query('sharing.nfs.query').pipe(
      map((shares) => shares.map(toNfsShare)),
      takeUntilDestroyed(this.destroyRef),
    );
    this.dataProvider = new AsyncDataProvider<NfsShare>(nfsShares$);
    this.setDefaultSort();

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
    this.tierService.getTierConfig().pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
    this.tierService.wireTierJobRefresh({
      destroyRef: this.destroyRef,
      reload: () => this.dataProvider.load(),
    });
  }

  protected openForm(row?: NfsShare): void {
    this.formPanel.open(NfsFormComponent, {
      title: row
        ? this.translate.instant('Edit NFS Share')
        : this.translate.instant('Add NFS Share'),
      inputs: { nfsShareData: { existingNfsShare: row } },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  protected openConfig(): void {
    this.formPanel.open(ServiceNfsComponent, { title: serviceNames.get(ServiceName.Nfs), wide: true });
  }

  protected doDelete(nfs: NfsShare): void {
    this.dialogService.confirmDelete({
      message: this.translate.instant('Are you sure you want to delete NFS Share <b>"{path}"</b>?', { path: nfs.path }),
      call: () => this.api.call('sharing.nfs.delete', [nfs.id]),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.dataProvider.load();
    });
  }

  /** `toggle` is the table's switch, put back if the change fails; a card's menu has none. */
  protected onChangeEnabledState(row: NfsShare, toggle?: TableToggleCellComponent): void {
    const enabled = !row.enabled;

    let isSaved = false;
    // The row stays busy from the conflict check, through the confirmation, until the update is done.
    this.setRowLoading(row.id, true);
    // Only an enabled share is a consumer of its path.
    this.pathConflicts.confirmConflictsWhen(
      enabled,
      () => this.api.call('sharing.nfs.path_compatibility_checks', [[row.path]]),
    ).pipe(
      switchMap((options) => this.api.call('sharing.nfs.update', [row.id, { enabled }, options])),
      finalize(() => this.setRowLoading(row.id, false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        isSaved = true;
        this.dataProvider.load();
        this.snackbar.success(
          enabled
            ? this.translate.instant('NFS share «{path}» enabled', { path: row.path })
            : this.translate.instant('NFS share «{path}» disabled', { path: row.path }),
        );
      },
      error: (error: unknown) => {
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

  private setRowLoading(id: number, isLoading: boolean): void {
    // A new map, so that `loadingRows` changes and the toggle re-renders.
    this.loadingMap$.next(new Map(this.loadingMap$.getValue()).set(id, isLoading));
  }

  protected setDefaultSort(): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<NfsShare>(this.defaultSort, this.displayedColumns()));
  }
}
