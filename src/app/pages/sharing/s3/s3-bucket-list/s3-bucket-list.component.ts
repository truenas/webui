import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  tnIconMarker, TnButtonComponent, TnCardComponent, TnCardHeaderActionsDirective,
  TnCellDefDirective, TnRowActionsDefDirective, TnEmptyComponent,
  TnTableColumnDirective, TnTableComponent, TnTablePagerComponent, TnTestIdDirective, TnTooltipDirective,
  type TnSortEvent,
} from '@truenas/ui-components';
import {
  map, of, switchMap, tap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { s3ObjectOwnershipLabels, s3PermissionsModelLabels, s3VersioningLabels } from 'app/enums/s3.enum';
import { BusyRows } from 'app/helpers/busy-rows.helper';
import { helptextSharingS3 } from 'app/helptext/sharing';
import { S3Bucket, toS3Bucket } from 'app/interfaces/s3.interface';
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
import { S3BucketFormComponent } from 'app/pages/sharing/s3/s3-bucket-form/s3-bucket-form.component';
import { s3BucketListElements } from 'app/pages/sharing/s3/s3-bucket-list/s3-bucket-list.elements';
import { S3BucketRecoverFormComponent } from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { bucketDataPath, bucketToShareRow } from 'app/pages/sharing/s3/utils/s3-bucket.utils';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';
import {
  getFilesystemAclUnavailableReason, getUnavailableReason, isShareUnavailable,
} from 'app/pages/sharing/utils/share-exported-pool.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { poolStore } from 'app/services/global-store/stores.constant';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

@Component({
  selector: 'ix-s3-bucket-list',
  templateUrl: './s3-bucket-list.component.html',
  styleUrls: ['./s3-bucket-list.component.scss'],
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
    TnTablePagerComponent,
    TnTooltipDirective,
    TranslateModule,
    YesNoPipe,
    TierStatusComponent,
  ],
})
export class S3BucketListComponent implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private router = inject(Router);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  protected emptyService = inject(EmptyService);
  private destroyRef = inject(DestroyRef);
  private poolStoreService = inject(poolStore);
  private tierService = inject(SharingTierService);

  protected readonly requiredRoles = [Role.SharingS3Write, Role.SharingWrite];
  protected readonly searchableElements = s3BucketListElements;
  protected readonly EmptyType = EmptyType;

  protected readonly searchQuery = signal('');

  private readonly table = viewChild<TnTableComponent<S3Bucket>>(TnTableComponent);
  /** In card mode the column picker hides and the Access Keys link moves over the sort bar. */
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  private readonly buckets$ = this.api.query('sharing.s3.query').pipe(
    map((buckets) => buckets.map(toS3Bucket)),
    tap((buckets) => this.buckets = buckets),
    takeUntilDestroyed(this.destroyRef),
  );

  protected readonly dataProvider = new AsyncDataProvider<S3Bucket>(this.buckets$);
  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$);
  /** Rows whose toggle is between the path conflict check and the end of the save. */
  protected readonly busyRows = new BusyRows<number>();
  protected readonly currentPageCount = toSignal(this.dataProvider.currentPageCount$);

  private buckets: S3Bucket[] = [];
  /** null = pools not yet loaded; string[] once pool.query completes */
  private activePoolPaths = signal<string[] | null>(null);

  private tierAction: IconActionConfig<S3Bucket> = this.tierService.createChangeDatasetTierAction<S3Bucket>({
    destroyRef: this.destroyRef,
    reload: () => this.refresh(),
    requiredRoles: this.requiredRoles,
  });

  private readonly editAction: IconActionConfig<S3Bucket> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: this.translate.instant('Edit'),
    onClick: (row) => this.doEdit(row),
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
      onClick: (row) => {
        this.dialog.confirmDelete({
          title: this.translate.instant('Delete S3 bucket "{name}"?', { name: row.name }),
          message: this.translate.instant(helptextSharingS3.deleteBucketMessage),
          call: () => this.api.call('sharing.s3.delete', [row.id]),
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());
      },
      requiredRoles: this.requiredRoles,
    },
  ];

  /** A card has no Enabled switch, so it offers Enable or Disable here instead. */
  protected readonly actions = computed(() => [
    this.editAction,
    ...(this.isCardMode() ? this.enabledActions : []),
    ...this.otherActions,
  ]);

  // Column model retained purely to drive <ix-table-column-picker>; tn-table renders
  // cells from the template and derives `displayedColumns` from these. The
  // `tier` column is reactive (see `displayedColumns`), not picker-managed.
  protected readonly columns = signal(createTable<S3Bucket>([
    column({
      title: this.translate.instant('Name'),
      propertyName: 'name',
    }),
    column({
      title: this.translate.instant('Dataset'),
      propertyName: 'dataset',
    }),
    column({
      title: this.translate.instant('Owner'),
      propertyName: 'owner',
    }),
    column({
      title: this.translate.instant('Permissions Model'),
      propertyName: 'permissions_model',
      sortBy: (row) => this.permissionsModelLabel(row),
    }),
    column({
      title: this.translate.instant('Object Ownership'),
      propertyName: 'object_ownership',
      sortBy: (row) => this.objectOwnershipLabel(row),
      hidden: true,
    }),
    column({
      title: this.translate.instant('Versioning'),
      propertyName: 'versioning',
      // Sort on the label the cell shows, not the raw enum, so the order matches the visible text.
      sortBy: (row) => this.versioningLabel(row),
    }),
    column({
      title: this.translate.instant('Object Lock'),
      propertyName: 'object_lock',
    }),
    column({
      title: this.translate.instant('Enabled'),
      propertyName: 'enabled',
    }),
  ]));

  protected readonly displayedColumns = computed<string[]>(() => {
    const columns = toDisplayedColumns(this.columns());
    // Name titles a card and holds its "Disabled" badge, so a card shows it even when the picker hid it on desktop.
    if (this.isCardMode() && !columns.includes('name')) {
      columns.unshift('name');
    }
    if (this.tierService.tierEnabled()) {
      columns.push('tier');
    }
    return columns;
  });

  private readonly defaultSort: TnSortEvent = { column: 'name', direction: 'asc' };
  protected readonly sortColumn = signal(this.defaultSort.column);
  protected readonly sortDirection = signal(this.defaultSort.direction);

  protected readonly trackByBucketId = (_index: number, row: S3Bucket): number => row.id;

  protected readonly uniqueRowTag = (row: S3Bucket): string => toUniqueRowTag('s3-bucket-' + row.name);

  protected ariaLabel(row: S3Bucket): string {
    return [row.name, this.translate.instant('S3 Bucket')].join(' ');
  }

  protected permissionsModelLabel(row: S3Bucket): string {
    return this.translate.instant(s3PermissionsModelLabels.get(row.permissions_model) || row.permissions_model);
  }

  protected objectOwnershipLabel(row: S3Bucket): string {
    return this.translate.instant(s3ObjectOwnershipLabels.get(row.object_ownership) || row.object_ownership);
  }

  protected versioningLabel(row: S3Bucket): string {
    return this.translate.instant(s3VersioningLabels.get(row.versioning) || row.versioning);
  }

  protected isToggleDisabled(row: S3Bucket): boolean {
    return isShareUnavailable(bucketToShareRow(row), this.activePoolPaths());
  }

  protected getEnabledTooltip(row: S3Bucket): string {
    return this.isToggleDisabled(row)
      ? this.translate.instant(getUnavailableReason(bucketToShareRow(row), this.activePoolPaths()))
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
    this.dataProvider.setSorting(mapTnSortToTableSort<S3Bucket>(this.defaultSort, this.displayedColumns()));
  }

  protected doAdd(): void {
    this.formPanel.open(S3BucketFormComponent, {
      title: this.translate.instant('Add S3 Bucket'),
      inputs: { bucket: undefined },
    }).onSuccess(() => this.refresh(), this.destroyRef);
  }

  /**
   * Reloads on any close, not only a success: a recovery that partly fails keeps the panel open on what failed,
   * and the buckets that did come back are registered whether or not it is then closed with a cancel.
   */
  protected doRecover(): void {
    this.formPanel.open(S3BucketRecoverFormComponent, {
      title: this.translate.instant('Recover S3 Buckets'),
      saveLabel: T('Recover'),
    }).onClose(() => this.refresh(), this.destroyRef);
  }

  /**
   * The ACL editor works on the bucket's `s3data` directory, the same way the
   * SMB surfaces send it the share's path. A locked dataset has no path to edit.
   */
  private doFilesystemAclEdit(row: S3Bucket): void {
    if (row.locked) {
      this.dialog.error({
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

  protected doEdit(row: S3Bucket): void {
    this.formPanel.open(S3BucketFormComponent, {
      title: this.translate.instant('Edit S3 Bucket'),
      inputs: { bucket: row },
    }).onSuccess(() => this.refresh(), this.destroyRef);
  }

  protected onSortChange(event: TnSortEvent): void {
    this.dataProvider.setSorting(
      mapTnSortToTableSort<S3Bucket>(event, this.displayedColumns(), { columns: this.columns() }),
    );
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({
      query,
      columnKeys: !this.buckets.length ? [] : ['name', 'dataset', 'owner'],
    });
  }

  protected onColumnsChange(columns: ReturnType<typeof this.columns>): void {
    this.columns.set([...columns]);
  }

  private refresh(): void {
    this.dataProvider.load();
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
      },
      error: (error: unknown) => {
        // A reload re-emits the unchanged row, so the optimistic flip has to be undone on the cell itself.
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
}
