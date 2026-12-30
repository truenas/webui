import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed,
  inject, DestroyRef, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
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
  finalize, map, BehaviorSubject, of, switchMap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { ServiceName, serviceNames } from 'app/enums/service-name.enum';
import { LoadingMap } from 'app/helpers/operators/accumulate-loading-state.helper';
import {
  ExternalSmbShareOptions, LegacySmbShareOptions, SmbShare, SmbSharesec, toSmbShare,
} from 'app/interfaces/smb-share.interface';
import { CardAlertBadgeComponent } from 'app/modules/alerts/components/card-alert-badge/card-alert-badge.component';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { YesNoPipe } from 'app/modules/pipes/yes-no/yes-no.pipe';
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
import { ServiceSmbComponent } from 'app/pages/services/components/service-smb/service-smb.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { TierStatusComponent } from 'app/pages/sharing/components/tier-status/tier-status.component';
import { TruesearchStatusComponent } from 'app/pages/sharing/components/truesearch-status/truesearch-status.component';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import { getFilesystemAclUnavailableReason, getUnavailableReason, isShareUnavailable } from 'app/pages/sharing/utils/share-exported-pool.utils';
import { isRootShare } from 'app/pages/sharing/utils/smb.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { ServicesState } from 'app/store/services/services.reducer';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-smb-card',
  templateUrl: './smb-card.component.html',
  styleUrls: ['./smb-card.component.scss'],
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
    YesNoPipe,
    RouterLink,
    TnEmptyComponent,
    CardAlertBadgeComponent,
    TableToggleCellComponent,
    TableActionsCellComponent,
    TierStatusComponent,
    TruesearchStatusComponent,
  ],
})
export class SmbCardComponent implements OnInit {
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialogService = inject(DialogService);
  protected emptyService = inject(EmptyService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private store$ = inject<Store<ServicesState>>(Store);
  private poolStoreService = inject(poolStore);
  private authService = inject(AuthService);
  protected actionsMenu = inject(ServiceActionsMenuService);
  private tierService = inject(SharingTierService);
  private truesearchService = inject(TruesearchStatusService);
  private snackbar = inject(SnackbarService);

  requiredRoles = [Role.SharingSmbWrite, Role.SharingWrite];
  loadingMap$ = new BehaviorSubject<LoadingMap>(new Map());
  private loadingRows = toSignal(this.loadingMap$, { requireSync: true });
  protected readonly cardMenuPath = ['sharing', 'smb'];

  service$ = this.store$.select(selectService(ServiceName.Cifs));
  protected service = toSignal(this.service$);
  private hasAddRole = toSignal(this.authService.hasRole(this.requiredRoles), { initialValue: false });

  protected serviceStatus = computed(() => this.actionsMenu.buildCardHeaderStatus(this.service()));

  protected headerMenuTriggerTestId = computed(() => this.actionsMenu.cardHeaderMenuTriggerTestId(this.service()));

  protected serviceMenu = computed(() => this.actionsMenu.buildServiceCardMenu(
    this.service(),
    this.hasAddRole(),
    () => this.openConfig(),
  ));

  dataProvider: AsyncDataProvider<SmbShare>;
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);

  private tierAction: IconActionConfig<SmbShare> = this.tierService.createChangeTierAction<SmbShare>({
    destroyRef: this.destroyRef,
    reload: () => this.dataProvider.load(),
    requiredRoles: this.requiredRoles,
  });

  private readonly table = viewChild<TnTableComponent<SmbShare>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  private readonly editAction: IconActionConfig<SmbShare> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    disabled: (row) => this.loadingMap$.pipe(map((ids) => Boolean(ids.get(row.id)))),
    onClick: (row) => this.openForm(row),
  };

  private readonly enabledActions = createShareEnabledActions<SmbShare>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.isToggleDisabled(row) || this.isRowLoading(row),
    unavailableReason: (row) => this.getEnabledTooltip(row),
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  private readonly otherActions: IconActionConfig<SmbShare>[] = [
    {
      iconName: tnIconMarker('share-variant', 'mdi'),
      tooltip: this.translate.instant('Edit Share ACL'),
      disabled: (row) => of(isShareUnavailable(row, this.activePoolPaths())),
      disabledTooltip: (row: SmbShare) => this.translate.instant(getUnavailableReason(row, this.activePoolPaths())),
      onClick: (row) => this.doShareAclEdit(row),
    },
    {
      iconName: tnIconMarker('security', 'mdi'),
      tooltip: this.translate.instant('Edit Filesystem ACL'),
      disabled: (row) => of(isRootShare(row.path) || isShareUnavailable(row, this.activePoolPaths())),
      disabledTooltip: (row: SmbShare) => this.translate.instant(
        getFilesystemAclUnavailableReason(row, this.activePoolPaths()),
      ),
      onClick: (row) => this.doFilesystemAclEdit(row),
    },
    this.tierAction,
    {
      iconName: tnIconMarker('delete', 'mdi'),
      tooltip: this.translate.instant('Delete'),
      onClick: (row) => this.doDelete(row),
      requiredRoles: this.requiredRoles,
    },
  ];

  /** Live TrueSearch indexing status, shown as an icon beside the name of each indexed share. */
  protected readonly truesearchStatus = toSignal(this.truesearchService.smbStatus$, { initialValue: null });

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    ...this.otherActions,
  ]);

  /**
   * Column order matches the legacy ix-table columns. The `tier` column is only
   * displayed when tiering is enabled — replacing the old `hidden`/`setColumns`
   * mutation with reactive membership driven by `tierService.tierEnabled()`.
   */
  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = ['name', 'path', 'comment', 'enabled', 'audit'];
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
    return columns;
  });

  private readonly defaultSort: TnSortEvent = { column: 'name', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackBySmbId = (_index: number, row: SmbShare): number => row.id;

  private readonly rowTags = rowTagPair<SmbShare>((row) => `card-smb-share-${row.name}`);

  protected readonly uniqueRowTag = this.rowTags.uniqueRowTag;

  protected readonly cellRowTag = this.rowTags.cellRowTag;

  protected ariaLabel(row: SmbShare): string {
    return [row.name, this.translate.instant('SMB Share')].join(' ');
  }

  protected getPathValue(row: SmbShare): string {
    return (row.options as ExternalSmbShareOptions)?.remote_path?.join(', ') || row.path;
  }

  protected isToggleDisabled(row: SmbShare): boolean {
    return isShareUnavailable(row, this.activePoolPaths());
  }

  protected isRowLoading(row: SmbShare): boolean {
    return Boolean(this.loadingRows().get(row.id));
  }

  protected getEnabledTooltip(row: SmbShare): string {
    return this.isToggleDisabled(row)
      ? this.translate.instant(getUnavailableReason(row, this.activePoolPaths()))
      : '';
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<SmbShare>(event, this.displayedColumns()));
  }

  ngOnInit(): void {
    const smbShares$ = this.api.query('sharing.smb.query').pipe(
      map((shares) => shares.map((share) => toSmbShare(share))),
      takeUntilDestroyed(this.destroyRef),
    );
    this.dataProvider = new AsyncDataProvider<SmbShare>(smbShares$);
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

  protected openForm(row?: SmbShare): void {
    this.formPanel.open(SmbFormComponent, {
      title: row
        ? this.translate.instant('Edit SMB Share')
        : this.translate.instant('Add SMB Share'),
      inputs: { smbShareData: { existingSmbShare: row } },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  protected openConfig(): void {
    this.formPanel.open(ServiceSmbComponent, { title: serviceNames.get(ServiceName.Cifs) });
  }

  protected doDelete(smb: SmbShare): void {
    this.dialogService.confirmDelete({
      message: this.translate.instant('Are you sure you want to delete SMB Share <b>"{name}"</b>?', { name: smb.name }),
      call: () => this.api.call('sharing.smb.delete', [smb.id]),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.dataProvider.load();
    });
  }

  private doShareAclEdit(row: SmbShare): void {
    // A home share has a name (homes) set; row.name works for other shares
    const searchName = (row.options as LegacySmbShareOptions)?.home ? 'homes' : row.name;
    this.api.call('sharing.smb.getacl', [{ share_name: searchName }])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shareAcl: SmbSharesec) => {
          this.formPanel.open(SmbAclComponent, {
            title: this.translate.instant('Share ACL for {share}', { share: shareAcl.share_name }),
            inputs: { shareName: shareAcl.share_name },
          }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
        },
        error: (error: unknown) => {
          this.errorHandler.showErrorModal(error);
        },
      });
  }

  private doFilesystemAclEdit(row: SmbShare): void {
    if (row.locked) {
      this.showLockedPathDialog(row.path);
    } else {
      this.router.navigate(['/', 'datasets', 'acl', 'edit'], {
        queryParams: {
          path: row.path,
          returnUrl: this.router.url,
        },
      });
    }
  }

  private showLockedPathDialog(path: string): void {
    this.dialogService.error({
      title: this.translate.instant('Error'),
      message: this.translate.instant('The path <i>{path}</i> is in a locked dataset.', { path }),
    });
  }

  /** `toggle` is the table's switch, put back if the change fails; a card's menu has none. */
  protected onChangeEnabledState(row: SmbShare, toggle?: TableToggleCellComponent): void {
    const enabled = !row.enabled;

    let isSaved = false;
    // The row stays busy from the conflict check, through the confirmation, until the update is done.
    this.setRowLoading(row.id, true);
    // Only an enabled share on a local path is a consumer of that path.
    this.pathConflicts.confirmConflictsWhen(
      enabled && row.path.startsWith('/'),
      () => this.api.call('sharing.smb.path_compatibility_checks', [[row.path]]),
    ).pipe(
      switchMap((options) => this.api.call('sharing.smb.update', [row.id, { enabled }, options])),
      finalize(() => this.setRowLoading(row.id, false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        isSaved = true;
        this.dataProvider.load();
        this.snackbar.success(
          enabled
            ? this.translate.instant('SMB share «{name}» enabled', { name: row.name })
            : this.translate.instant('SMB share «{name}» disabled', { name: row.name }),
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
    this.dataProvider.setSorting(mapTnSortToTableSort<SmbShare>(this.defaultSort, this.displayedColumns()));
  }
}
