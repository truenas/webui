import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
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
import { map, of, switchMap } from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { ServiceName, serviceNames } from 'app/enums/service-name.enum';
import { BusyRows } from 'app/helpers/busy-rows.helper';
import { helptextSharingS3 } from 'app/helptext/sharing';
import { S3Bucket, toS3Bucket } from 'app/interfaces/s3.interface';
import { CardAlertBadgeComponent } from 'app/modules/alerts/components/card-alert-badge/card-alert-badge.component';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { TablePagerShowMoreComponent } from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { convertStringToId, mapTnSortToTableSort } from 'app/modules/tn-table/utils';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { TableToggleCellComponent } from 'app/modules/tn-table-cells/toggle-cell/table-toggle-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceS3Component } from 'app/pages/services/components/service-s3/service-s3.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { TierStatusComponent } from 'app/pages/sharing/components/tier-status/tier-status.component';
import { S3BucketFormComponent } from 'app/pages/sharing/s3/s3-bucket-form/s3-bucket-form.component';
import { bucketDataPath, bucketToShareRow } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import {
  getFilesystemAclUnavailableReason, getUnavailableReason, isShareUnavailable,
} from 'app/pages/sharing/utils/share-exported-pool.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { ServicesState } from 'app/store/services/services.reducer';
import { selectService } from 'app/store/services/services.selectors';

@Component({
  selector: 'ix-s3-card',
  templateUrl: './s3-card.component.html',
  styleUrls: ['./s3-card.component.scss'],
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
export class S3CardComponent implements OnInit {
  private formPanel = inject(FormSidePanelService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private dialogService = inject(DialogService);
  private router = inject(Router);
  private store$ = inject<Store<ServicesState>>(Store);
  protected emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);
  private poolStoreService = inject(poolStore);
  private authService = inject(AuthService);
  protected actionsMenu = inject(ServiceActionsMenuService);
  private tierService = inject(SharingTierService);
  private snackbar = inject(SnackbarService);

  requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  service$ = this.store$.select(selectService(ServiceName.S3));
  protected service = toSignal(this.service$);
  /** Rows whose toggle is between the path conflict check and the end of the save. */
  protected readonly busyRows = new BusyRows<number>();
  private hasAddRole = toSignal(this.authService.hasRole(this.requiredRoles), { initialValue: false });

  protected serviceStatus = computed(() => this.actionsMenu.buildCardHeaderStatus(this.service()));

  protected headerMenuTriggerTestId = computed(() => this.actionsMenu.cardHeaderMenuTriggerTestId(this.service()));

  protected serviceMenu = computed(() => this.actionsMenu.buildServiceCardMenu(
    this.service(),
    this.hasAddRole(),
    () => this.openConfig(),
  ));

  dataProvider: AsyncDataProvider<S3Bucket>;
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);
  protected readonly cardMenuPath = ['sharing', 's3'];

  private tierAction: IconActionConfig<S3Bucket> = this.tierService.createChangeDatasetTierAction<S3Bucket>({
    destroyRef: this.destroyRef,
    reload: () => this.dataProvider.load(),
    requiredRoles: this.requiredRoles,
  });

  private readonly table = viewChild<TnTableComponent<S3Bucket>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  private readonly editAction: IconActionConfig<S3Bucket> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    onClick: (row) => this.openForm(row),
  };

  private readonly enabledActions = createShareEnabledActions<S3Bucket>({
    translate: this.translate,
    requiredRoles: this.requiredRoles,
    isUnavailable: (row) => this.isToggleDisabled(row) || this.busyRows.isBusy(row.id),
    unavailableReason: (row) => this.getEnabledTooltip(row),
    onToggle: (row) => this.onChangeEnabledState(row),
  });

  private readonly otherActions: IconActionConfig<S3Bucket>[] = [
    {
      iconName: tnIconMarker('security', 'mdi'),
      tooltip: this.translate.instant('Edit Filesystem ACL'),
      disabled: (row) => of(isShareUnavailable(bucketToShareRow(row), this.activePoolPaths())),
      disabledTooltip: (row: S3Bucket) => this.translate.instant(
        getFilesystemAclUnavailableReason(bucketToShareRow(row), this.activePoolPaths()),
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

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    ...this.otherActions,
  ]);

  /** The `tier` column is only displayed when tiering is enabled. */
  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = ['name', 'dataset', 'owner', 'enabled'];
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
    return columns;
  });

  private readonly defaultSort: TnSortEvent = { column: 'name', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackByBucketId = (_index: number, row: S3Bucket): number => row.id;

  protected readonly uniqueRowTag = (row: S3Bucket): string => convertStringToId('card-s3-bucket-' + row.name);

  protected ariaLabel(row: S3Bucket): string {
    return [row.name, this.translate.instant('S3 Bucket')].join(' ');
  }

  protected isToggleDisabled(row: S3Bucket): boolean {
    return isShareUnavailable(bucketToShareRow(row), this.activePoolPaths());
  }

  protected getEnabledTooltip(row: S3Bucket): string {
    return this.isToggleDisabled(row)
      ? this.translate.instant(getUnavailableReason(bucketToShareRow(row), this.activePoolPaths()))
      : '';
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<S3Bucket>(event, this.displayedColumns()));
  }

  ngOnInit(): void {
    const buckets$ = this.api.query('sharing.s3.query').pipe(
      map((buckets) => buckets.map(toS3Bucket)),
      takeUntilDestroyed(this.destroyRef),
    );
    this.dataProvider = new AsyncDataProvider<S3Bucket>(buckets$);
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

  /**
   * The ACL editor works on the bucket's `s3data` directory, the same way the
   * SMB surfaces send it the share's path. A locked dataset has no path to edit.
   */
  private doFilesystemAclEdit(row: S3Bucket): void {
    if (row.locked) {
      this.dialogService.error({
        title: this.translate.instant('Error'),
        message: this.translate.instant('The path <i>{path}</i> is in a locked dataset.', { path: bucketDataPath(row) }),
      });
      return;
    }
    this.router.navigate(['/', 'datasets', 'acl', 'edit'], {
      queryParams: {
        path: bucketDataPath(row),
        returnUrl: this.router.url,
      },
    });
  }

  protected openForm(row?: S3Bucket): void {
    this.formPanel.open(S3BucketFormComponent, {
      title: row
        ? this.translate.instant('Edit S3 Bucket')
        : this.translate.instant('Add S3 Bucket'),
      inputs: { bucket: row },
    }).onSuccess(() => this.dataProvider.load(), this.destroyRef);
  }

  protected openConfig(): void {
    this.formPanel.open(ServiceS3Component, { title: serviceNames.get(ServiceName.S3) });
  }

  protected doDelete(bucket: S3Bucket): void {
    this.dialogService.confirmDelete({
      title: this.translate.instant('Delete S3 bucket "{name}"?', { name: bucket.name }),
      message: this.translate.instant(helptextSharingS3.deleteBucketMessage),
      call: () => this.api.call('sharing.s3.delete', [bucket.id]),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.dataProvider.load();
    });
  }

  /** `toggle` is the table's switch, put back if the change fails; a card's menu has none. */
  protected onChangeEnabledState(row: S3Bucket, toggle?: TableToggleCellComponent): void {
    const enabled = !row.enabled;

    let isSaved = false;
    // Only an enabled bucket is a consumer of its dataset.
    this.pathConflicts.confirmConflictsWhen(
      enabled,
      () => this.api.call('sharing.s3.path_compatibility_checks', [[row.dataset]]),
    ).pipe(
      switchMap((options) => this.api.call('sharing.s3.update', [row.id, { enabled }, options])),
      this.busyRows.track(row.id),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        isSaved = true;
        this.dataProvider.load();
        this.snackbar.success(
          enabled
            ? this.translate.instant('S3 bucket «{name}» enabled', { name: row.name })
            : this.translate.instant('S3 bucket «{name}» disabled', { name: row.name }),
        );
      },
      error: (error: unknown) => {
        toggle?.revert();
        this.errorHandler.showErrorModal(error);
      },
      complete: () => {
        // Declined to share the dataset with its other consumers.
        if (!isSaved) {
          toggle?.revert();
        }
      },
    });
  }

  protected setDefaultSort(): void {
    this.dataProvider.setSorting(mapTnSortToTableSort<S3Bucket>(this.defaultSort, this.displayedColumns()));
  }
}
