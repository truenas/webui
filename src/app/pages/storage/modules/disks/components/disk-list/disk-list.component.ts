import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnCellDefDirective,
  TnChipComponent,
  TnDetailRowDefDirective,
  TnDialog,
  TnEmptyComponent,
  TnTableColumnDirective,
  TnTableComponent,
  TnTablePagerComponent,
  type TnSortEvent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import {
  defer, EMPTY, filter, forkJoin, map, Observable, of, Subject,
} from 'rxjs';
import { catchError, switchMap, take } from 'rxjs/operators';
import { emptyListTitles } from 'app/constants/empty-configs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { DiskPowerLevel } from 'app/enums/disk-power-level.enum';
import { DiskStandby } from 'app/enums/disk-standby.enum';
import { EmptyType } from 'app/enums/empty-type.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { PoolStatus } from 'app/enums/pool-status.enum';
import { Role } from 'app/enums/role.enum';
import { SedStatus } from 'app/enums/sed-status.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import {
  Disk, DetailsDisk, toDisk, toDiskDetails,
} from 'app/interfaces/disk.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { normalizeTestIdString } from 'app/modules/test-id/normalize-test-id.utils';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { column } from 'app/modules/tn-table/column-configs';
import { TableColumnPickerComponent } from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import { TableDetailsRowComponent } from 'app/modules/tn-table/components/table-details-row/table-details-row.component';
import { TableColumn } from 'app/modules/tn-table/interfaces/table-column.interface';
import {
  createTable, dataProviderLoading, dataProviderRows, mapTnSortToTableSort, memoizedRowTag, toDisplayedColumns,
} from 'app/modules/tn-table/utils';
import { TableTextCellComponent } from 'app/modules/tn-table-cells/text-cell/table-text-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { DiskBulkEditComponent } from 'app/pages/storage/modules/disks/components/disk-bulk-edit/disk-bulk-edit.component';
import { DiskFormComponent, DiskFormResponse } from 'app/pages/storage/modules/disks/components/disk-form/disk-form.component';
import {
  BulkUnlockSedDialog, BulkUnlockSedDialogData,
} from 'app/pages/storage/modules/disks/components/disk-list/bulk-unlock-sed-dialog/bulk-unlock-sed-dialog.component';
import { diskListElements } from 'app/pages/storage/modules/disks/components/disk-list/disk-list.elements';
import { ResetSedDialog } from 'app/pages/storage/modules/disks/components/disk-list/reset-sed-dialog/reset-sed-dialog.component';
import { UnlockSedDialog } from 'app/pages/storage/modules/disks/components/disk-list/unlock-sed-dialog/unlock-sed-dialog.component';
import { DiskWipeDialog } from 'app/pages/storage/modules/disks/components/disk-wipe-dialog/disk-wipe-dialog.component';
import { sedStatusLabel } from 'app/pages/storage/modules/disks/utils/sed-status-label.utils';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * A disk row with every display-only value resolved once, when the rows are built, so
 * translation and size formatting don't re-run per row per change detection. A runtime language
 * switch therefore reaches these only on the next reload — as it does the column titles, which
 * every list in the app builds with `translate.instant` at construction.
 */
interface DiskRow extends Disk {
  /** The pool as middleware reports it; `pool` holds the display text ("N/A", "name (Exported)"). */
  poolName: Disk['pool'];
  sizeText: string;
  sedStatusText: string;
  hddStandbyText: string;
  advPowerManagementText: string;
}

/**
 * Sort key for HDD Standby: minutes, with "Always On" (never spins down) after every interval and
 * a disk that reports no value at all (NVMe) before every one. The missing case is checked
 * explicitly — left to `Number`, `null` would coerce to `0` and `undefined` to `NaN`, which lodash
 * `sortBy` places arbitrarily.
 */
function toStandbyOrder(value: DiskStandby | null | undefined): number {
  if (value === DiskStandby.AlwaysOn) {
    return Infinity;
  }
  // `!value` covers null, undefined and '': every real standby value is a non-empty string.
  if (!value) {
    return -1;
  }
  const minutes = Number(value);
  return Number.isFinite(minutes) ? minutes : -1;
}

/** Sort key for Adv. Power Management: level, with "Disabled" and a missing value below every one. */
function toPowerLevelOrder(value: DiskPowerLevel | null | undefined): number {
  // `!value` covers null, undefined and '': every real power level is a non-empty string.
  if (value === DiskPowerLevel.Disabled || !value) {
    return -1;
  }
  const level = Number(value);
  return Number.isFinite(level) ? level : -1;
}

/**
 * Drops the display-only fields again at the boundary with the edit forms, which type
 * their input as `Disk` — the pre-migration screen stripped its own UI-only row state
 * (`selected`) here for the same reason. `pool` stays as the display text the row was
 * built with, as it was before the migration.
 */
function rowToDisk(row: DiskRow): Disk {
  const {
    poolName, sizeText, sedStatusText, hddStandbyText, advPowerManagementText, ...disk
  } = row;
  return disk;
}

@Component({
  selector: 'ix-disk-list',
  templateUrl: './disk-list.component.html',
  styleUrls: ['./disk-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    TableTextCellComponent,
    PageHeaderComponent,
    BasicSearchComponent,
    TableColumnPickerComponent,
    UiSearchDirective,
    TnButtonComponent,
    TnChipComponent,
    RequiresRolesDirective,
    TnEmptyComponent,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective,
    TnDetailRowDefDirective,
    TableDetailsRowComponent,
    TnTablePagerComponent,
    TranslateModule,
  ],
})
export class DiskListComponent {
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private tnDialog = inject(TnDialog);
  private translate = inject(TranslateService);
  private formPanel = inject(FormSidePanelService);
  private dialogService = inject(DialogService);
  private authService = inject(AuthService);
  private snackbar = inject(SnackbarService);
  private errorHandler = inject(ErrorHandlerService);
  protected emptyService = inject(EmptyService);
  private route = inject(ActivatedRoute);
  private location = inject(Location);
  private destroyRef = inject(DestroyRef);

  protected readonly requiredRoles = [Role.DiskWrite];
  protected readonly searchableElements = diskListElements;

  private readonly diskUpdates$ = new Subject<DiskFormResponse[number]>();

  protected readonly searchQuery = signal('');

  /**
   * The pool the page was opened for (a pool's "View Disks"). It narrows the rows before the
   * search box does, and is cleared from its chip, never by editing the search. It follows the
   * route too (see `followScopeInRoute`), since reaching the page again reuses this component.
   */
  protected readonly scopePool = signal<string | null>(this.route.snapshot.queryParamMap.get('pool') || null);
  protected readonly scopeLabel = computed(() => `${this.translate.instant('Pool')}: ${this.scopePool()}`);

  /** Tri-state: the column picker is only mounted once this is known (see the template). */
  protected readonly hasSedEntitlement = this.entitlements.entitled(EntitlementFeature.Sed);

  private disks: DiskRow[] = [];
  private unusedDisks: DetailsDisk[] = [];

  // SED status comes from `disk.details`; asking `disk.query` for it too probes each drive twice.
  private readonly disks$ = defer(() => forkJoin([
    this.api.call('disk.details').pipe(map(toDiskDetails)),
    this.api.query('disk.query', [], { extra: { pools: true, passwords: true } }).pipe(
      map((disks) => disks.map(toDisk)),
    ),
  ])).pipe(
    switchMap(([diskDetails, disks]) => {
      this.unusedDisks = [
        ...diskDetails.unused,
        ...diskDetails.used.filter((disk) => disk.exported_zpool),
      ];

      return this.getSedStatuses([...diskDetails.unused, ...diskDetails.used], disks).pipe(
        map((statuses) => {
          this.disks = disks.map((disk) => this.toRow({ ...disk, sed_status: statuses.get(disk.name) }));
          return this.scopedDisks();
        }),
      );
    }),
  );

  protected readonly dataProvider = new AsyncDataProvider<DiskRow>(this.disks$);

  protected readonly rows = dataProviderRows(this.dataProvider);
  protected readonly isLoading = dataProviderLoading(this.dataProvider);
  protected readonly currentPageCount = toSignal(this.dataProvider.currentPageCount$, { initialValue: 0 });
  protected readonly emptyType = toSignal(this.dataProvider.emptyType$, { initialValue: EmptyType.Loading });

  protected readonly emptyMessage = computed(
    () => this.emptyService.titleForType(this.emptyType(), emptyListTitles.disks),
  );

  protected readonly emptyDescription = computed(() => this.emptyService.descriptionForType(this.emptyType()));
  protected readonly emptyIcon = computed(() => this.emptyService.iconForType(this.emptyType()));

  // `tn-empty` renders its action whenever `actionText` is set, so keep the previous behavior of
  // only offering one for the no-results and error states — the other states had no button.
  protected readonly emptyActionText = computed<string | undefined>(() => {
    switch (this.emptyType()) {
      case EmptyType.NoSearchResults:
        return this.translate.instant('Reset');
      case EmptyType.Errors:
        return this.translate.instant('Retry');
      default:
        return undefined;
    }
  });

  /**
   * Two-way bound to the table's header state, so the arrow survives a table rebuild — the empty
   * state replaces the table whenever the list empties out, and searching down to zero results and
   * back would otherwise leave a fresh header with no arrow over rows that are still sorted.
   */
  protected readonly sortColumn = signal('');
  protected readonly sortDirection = signal<TnSortEvent['direction']>('');

  // By identifier, not row reference: a save rebuilds every row object.
  //
  // Behavior change: the pre-migration screen kept a page-1 selection alive while you paged or
  // searched, but tn-table clears its own selection whenever `[dataSource]` changes, so a
  // selection now covers only the rows on screen and the checkboxes and batch bar always agree.
  // Keeping that true is the job of `clearSelectionWhenRowsChange`.
  private readonly selectedIdentifiers = signal<ReadonlySet<string>>(new Set());

  protected readonly selectedDisks = computed(
    () => this.rows().filter((disk) => this.selectedIdentifiers().has(disk.identifier)),
  );

  /** Locked SEDs in the selection; the batch bar offers a bulk unlock while there are any. */
  protected readonly selectedLockedSedCount = computed(
    () => this.selectedDisks().filter((disk) => this.isSedLocked(disk)).length,
  );

  // Rendered twice — visibly in the batch bar and, for screen readers, in the live region that
  // outlives it — so the two can't word the count differently.
  protected readonly selectionCountText = computed(() => this.translate.instant(
    '{n, plural, one {# disk selected} other {# disks selected}}',
    { n: this.selectedDisks().length },
  ));

  /** Flipped by the first selection and never reset — see {@link selectionAnnouncement}. */
  private readonly hasSelectedBefore = signal(false);

  /**
   * What the live region says. Silent until the first selection, because a region that enters
   * the DOM already populated isn't announced — after that it closes the loop in both
   * directions, naming the count and saying so when the last disk is deselected (or when a
   * search or page drops the selection) rather than going quiet with nothing explaining why.
   */
  protected readonly selectionAnnouncement = computed(() => {
    if (this.selectedDisks().length) {
      return this.selectionCountText();
    }
    return this.hasSelectedBefore() ? this.translate.instant('No disks selected') : '';
  });

  // The ix-table column model is retained purely as picker metadata (visibility + saved
  // preferences) and to drive the hidden-column readout inside the expanded detail row;
  // tn-table renders its own cells from the templates below.
  protected readonly columns = signal(createTable<DiskRow>([
    column({
      title: this.translate.instant('Name'),
      propertyName: 'name',
    }),
    column({
      title: this.translate.instant('Serial'),
      propertyName: 'serial',
    }),
    column({
      title: this.translate.instant('Disk Size'),
      propertyName: 'size',
      getValue: (disk) => disk.sizeText,
      // Sort by the raw byte count, not by the formatted "5 GiB" text.
      sortBy: (disk) => disk.size,
    }),
    column({
      title: this.translate.instant('Pool'),
      propertyName: 'pool',
    }),
    column({
      title: this.translate.instant('Disk Type'),
      propertyName: 'type',
      hidden: true,
    }),
    column({
      title: this.translate.instant('Description'),
      propertyName: 'description',
      hidden: true,
    }),
    column({
      title: this.translate.instant('Model'),
      propertyName: 'model',
      hidden: true,
    }),
    column({
      title: this.translate.instant('Transfer Mode'),
      propertyName: 'transfermode',
      hidden: true,
    }),
    column({
      title: this.translate.instant('Rotation Rate (RPM)'),
      propertyName: 'rotationrate',
      hidden: true,
    }),
    column({
      title: this.translate.instant('HDD Standby'),
      propertyName: 'hddstandby',
      getValue: (row) => row.hddStandbyText,
      // The enum's values are minute counts held as strings, so sorting the rendered text puts
      // "120" before "20". Order by the number, with "Always On" (never spins down) last and a
      // disk that reports no standby value at all (NVMe) first — `Number(undefined)` is NaN,
      // which lodash orders unpredictably.
      sortBy: (row) => toStandbyOrder(row.hddstandby),
      hidden: true,
    }),
    column({
      title: this.translate.instant('Adv. Power Management'),
      propertyName: 'advpowermgmt',
      getValue: (row) => row.advPowerManagementText,
      // Same as HDD Standby: numeric levels stored as strings would sort "64" after "254".
      // "Disabled" (no power management at all) sorts below every level, as does a disk that
      // reports no level (NaN otherwise).
      sortBy: (row) => toPowerLevelOrder(row.advpowermgmt),
      hidden: true,
    }),
    column({
      title: this.translate.instant('Self-Encrypting Drive (SED)'),
      propertyName: 'sed_status',
      // The row's resolved status text, so the hidden-column readout in the details row shows
      // exactly what the table cell does — a live `| translate` there would drift from the
      // frozen cell text after a runtime language switch.
      getValue: (row) => row.sedStatusText,
      // Sort by that translated status, not by the raw SedStatus enum.
      sortBy: (row) => row.sedStatusText,
    }),
  ]));

  /**
   * The picker's columns with SED visibility layered on, so it follows the entitlement without touching
   * `hidden`, which belongs to the user's saved preference. On the rare entitlement change, a dropped
   * column resets saved preferences to defaults and a gained one starts hidden; both beat offering a
   * column that can't be shown.
   */
  protected readonly visibleColumns = computed(() => (
    this.hasSedEntitlement()
      ? this.columns()
      : this.columns().filter((col) => col.propertyName !== 'sed_status')
  ));

  protected readonly displayedColumns = computed(() => toDisplayedColumns(this.visibleColumns()));

  protected readonly hiddenColumns = computed<TableColumn<DiskRow>[]>(
    () => this.visibleColumns().filter((tableColumn) => tableColumn?.hidden),
  );

  protected readonly trackByIdentifier = (_: number, row: DiskRow): string => row.identifier;

  constructor() {
    this.clearSelectionWhenRowsChange();
    this.followScopeInRoute();

    this.dataProvider.load();

    this.diskUpdates$.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((diskUpdate) => {
      // find the edited disk inside our internal representation of the disks
      // and update it to match the new params.
      this.disks = this.disks.map((disk) => {
        if (disk.identifier === diskUpdate.identifier) {
          // Rebuild the row so its display-only fields reflect the edited values too. `toRow` reads
          // the raw pool, which the row keeps in `poolName`.
          return this.toRow({ ...disk, pool: disk.poolName, ...diskUpdate });
        }

        return disk;
      });

      // trigger a UI update by manually setting the rows in the data provider.
      // ultimately, if this is being called, we've already called the data provider's
      // `load` method and are just waiting for it to come back. this takes some time though (5-10s), so
      // we reconcile the local UI immediately so there is zero inconsistency.
      this.dataProvider.setRows(this.scopedDisks());
    });
  }

  protected onSelectionChange(disks: DiskRow[]): void {
    if (disks.length) {
      this.hasSelectedBefore.set(true);
    }
    this.selectedIdentifiers.set(new Set(disks.map((disk) => disk.identifier)));
  }

  /**
   * Test-id fragment for a row's action buttons. A method rather than a {@link DiskRow} field
   * so `rowToDisk` doesn't have to strip a test-id concern back off.
   */
  protected testIdTag(row: DiskRow): string {
    return normalizeTestIdString(row.name);
  }

  /**
   * The row's identity, for `[rowTestId]` on the table and for the ids the detail row prints its
   * values under. Distinct from {@link testIdTag}: those ids predate the tn-table migration and
   * carry the `disk-` prefix the ix-table column model gave them, so they keep it.
   *
   * A bound member rather than a method, because `[rowTestId]` takes the function itself — and
   * memoized, since the detail row calls it per value.
   */
  protected readonly rowTag = memoizedRowTag<DiskRow>((row) => `disk-${row.name}`);

  protected onSortChange(event: TnSortEvent): void {
    // Pass the column model so the derived columns keep sorting by their displayed
    // text (and Disk Size by its raw byte count), the way ix-table's head did.
    this.dataProvider.setSorting(
      mapTnSortToTableSort(event, this.displayedColumns(), { columns: this.visibleColumns() }),
    );
  }

  // The picker is handed `visibleColumns()`, so its answer is merged into the model rather
  // than replacing it: a column it was never shown (SED while not entitled) must survive.
  protected onColumnsChange(columns: TableColumn<DiskRow>[]): void {
    this.columns.update((current) => current.map((tableColumn) => (
      columns.find((changed) => changed.propertyName === tableColumn.propertyName) ?? tableColumn
    )));
  }

  protected onEmptyAction(): void {
    if (this.emptyType() === EmptyType.NoSearchResults) {
      this.onListFiltered('');
      return;
    }

    this.reload();
  }

  /**
   * Clears the selection whenever the displayed rows change, mirroring tn-table, which unticks its
   * checkboxes on every new `[dataSource]`. Our selection is held by id, so without this a row that left
   * and came back would return selected in the batch bar but unticked, and Edit would act on it.
   */
  private clearSelectionWhenRowsChange(): void {
    effect(() => {
      this.rows();
      untracked(() => this.selectedIdentifiers.set(new Set()));
    });
  }

  /**
   * Re-scopes the list when the route's `pool` changes under this same component: the Storage
   * header's Disks button, or Back and Forward between a scoped and an unscoped URL.
   */
  private followScopeInRoute(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const pool = params.get('pool') || null;
      if (pool === this.scopePool()) {
        return;
      }
      this.scopePool.set(pool);
      this.onListFiltered(this.searchQuery());
    });
  }

  /** Reloads the list. The selection goes with it — see {@link clearSelectionWhenRowsChange}. */
  private reload(): void {
    this.selectedIdentifiers.set(new Set());
    this.dataProvider.load();
  }

  protected edit(rows: DiskRow[]): void {
    const disks = rows.map((row) => rowToDisk(row));
    const result$ = disks.length > 1
      ? this.formPanel.open<DiskFormResponse>(DiskBulkEditComponent, {
          title: this.translate.instant('Bulk Edit Disks'),
          inputs: { disksToEdit: disks },
        })
      : this.formPanel.open<DiskFormResponse>(DiskFormComponent, {
          title: this.translate.instant('Edit Disk'),
          inputs: { diskToEdit: disks[0] },
        });

    result$.onSuccess((response) => {
      // this gets the updated disk data from the disk edit form (both single and bulk)
      // and emits it over `diskUpdates$`.
      response.forEach((upd) => this.diskUpdates$.next(upd));
      this.reload();
    }, this.destroyRef);
  }

  protected wipe(disk: Disk): void {
    const exportedPool = this.exportedPoolOf(disk);
    const dialog = this.tnDialog.open(DiskWipeDialog, {
      data: {
        diskName: disk.name,
        exportedPool,
      },
    });
    dialog.closed.pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.reload();
    });
  }

  protected unlock(disk: Disk): void {
    this.tnDialog.open(UnlockSedDialog, {
      data: { diskName: disk.name },
    }).closed.pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      // Read before reloading: the rows still hold which of the pool's other disks are locked.
      const poolName = this.exportedPoolOf(disk);
      const poolStillLocked = Boolean(poolName) && this.disks.some((other) => {
        return other.name !== disk.name && this.isSedLocked(other) && this.exportedPoolOf(other) === poolName;
      });

      this.reload();

      if (poolName && !poolStillLocked) {
        this.offerReimport(poolName);
      }
    });
  }

  /**
   * Every selected disk goes to the dialog, which lists the ones that aren't locked SEDs as skipped.
   * `disableClose`: Escape or a backdrop click would close with `undefined` — mid-job, or after a
   * partial unlock — and skip the reload; the dialog's own Cancel/Close reports what changed.
   */
  protected unlockSelected(rows: DiskRow[]): void {
    const data: BulkUnlockSedDialogData = { disks: rows.map((row) => rowToDisk(row)) };
    this.tnDialog.open(BulkUnlockSedDialog, { data, disableClose: true }).closed.pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.reload());
  }

  /**
   * After the last locked disk of a configured pool that failed to import at boot is unlocked, the
   * pool can be imported — but nothing on this page shows that pool, so ask here rather than leave
   * the user to find Import Again on the Storage Dashboard. Disks of a pool that is not configured
   * also report an `exported_zpool`; `pool.query` only knows configured ones, so those get no prompt.
   * Unlocking needs only `DISK_WRITE`, but `pool.reimport` needs `POOL_WRITE`: without it, no prompt.
   */
  private offerReimport(poolName: string): void {
    this.authService.hasRole([Role.PoolWrite]).pipe(
      take(1),
      filter(Boolean),
      switchMap(() => this.api.query('pool.query', [['name', '=', poolName], ['status', '=', PoolStatus.Offline]])),
      switchMap(([pool]) => {
        if (!pool) {
          return EMPTY;
        }
        return this.dialogService.confirm({
          title: this.translate.instant('Import Pool'),
          message: this.translate.instant(
            'The SED disks of pool {pool} are unlocked. Import the pool now to bring it back online?',
            { pool: poolName },
          ),
          buttonText: this.translate.instant('Import'),
          hideCheckbox: true,
        }).pipe(
          filter(Boolean),
          switchMap(() => this.dialogService.jobDialog(
            this.api.job('pool.reimport', [pool.id]),
            { title: this.translate.instant('Importing Pool') },
          ).afterClosed()),
        );
      }),
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.snackbar.success(this.translate.instant('Pool imported successfully.'));
      this.reload();
    });
  }

  private exportedPoolOf(disk: Disk): string | undefined {
    return this.unusedDisks.find((dev) => dev.devname === disk.devname)?.exported_zpool;
  }

  protected resetSed(disk: Disk): void {
    this.tnDialog.open(ResetSedDialog, {
      data: { diskName: disk.name },
    }).closed.pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.reload();
    });
  }

  protected isSedLocked(disk: Disk): boolean {
    return disk.sed && disk.sed_status === SedStatus.Locked;
  }

  /**
   * A PSID reset is a recovery path, so it is offered in every reported SED state (locked,
   * unlocked, uninitialized, failed), not only when the disk is locked. `sed_status` is only
   * kept with the SED entitlement (see `getSedStatuses`), so its presence also gates on that.
   */
  protected canResetSed(disk: Disk): boolean {
    return Boolean(disk.sed && disk.sed_status);
  }

  protected isUnusedDisk(disk: Disk): boolean {
    return !!this.unusedDisks.find((unusedDisk) => unusedDisk.name === disk.name);
  }

  protected onListFiltered(query: string): void {
    this.searchQuery.set(query);
    this.dataProvider.setFilter({ list: this.scopedDisks(), query, columnKeys: ['name', 'pool', 'serial', 'size'] });
  }

  /**
   * Drops the pool scope and shows every disk. The URL loses the pool too, without a navigation
   * that would rebuild the page and reload the disks.
   */
  protected clearScope(): void {
    this.scopePool.set(null);
    this.location.replaceState('/storage/disks');
    this.onListFiltered(this.searchQuery());
  }

  /**
   * The disks in the scope pool, matched exactly on the raw pool: `tank` must not match `tank2`,
   * nor the disks of an exported pool, which have no `pool` and only display under that name.
   */
  private scopedDisks(): DiskRow[] {
    const scope = this.scopePool();
    return scope ? this.disks.filter((disk) => disk.poolName === scope) : this.disks;
  }

  /**
   * SED statuses by disk name; none without the SED entitlement. A SED disk that `disk.details`
   * left out (it skips disks the OS cannot size) or returned without a status is probed here,
   * once its own sweep has finished.
   */
  private getSedStatuses(detailsDisks: DetailsDisk[], disks: Disk[]): Observable<Map<string, SedStatus>> {
    return this.entitlements.entitled$(EntitlementFeature.Sed).pipe(
      take(1),
      switchMap((hasSed) => {
        const statuses = new Map<string, SedStatus>();
        if (!hasSed) {
          return of(statuses);
        }

        const addStatuses = (from: (Disk | DetailsDisk)[]): void => from.forEach((disk) => {
          if (disk.sed_status) {
            statuses.set(disk.name, disk.sed_status);
          }
        });

        addStatuses(detailsDisks);
        const missing = disks.filter((disk) => disk.sed && !statuses.has(disk.name)).map((disk) => disk.name);
        if (!missing.length) {
          return of(statuses);
        }

        return this.api.query('disk.query', [['name', 'in', missing]], { extra: { sed_status: true } }).pipe(
          map((probed) => probed.map(toDisk)),
          // The statuses are supplementary: a failed probe must not cost the user the whole list.
          catchError((error: unknown) => {
            console.error(error);
            return of([] as Disk[]);
          }),
          map((probedDisks) => {
            addStatuses(probedDisks);
            return statuses;
          }),
        );
      }),
    );
  }

  private toRow(disk: Disk): DiskRow {
    return {
      ...disk,
      poolName: disk.pool,
      pool: this.getPoolColumn(disk),
      sizeText: buildNormalizedFileSize(disk.size),
      sedStatusText: this.translate.instant(sedStatusLabel(disk)),
      hddStandbyText: disk.hddstandby === DiskStandby.AlwaysOn
        ? this.translate.instant('Always On')
        : disk.hddstandby,
      advPowerManagementText: disk.advpowermgmt === DiskPowerLevel.Disabled
        ? this.translate.instant('Disabled')
        : disk.advpowermgmt,
    };
  }

  private getPoolColumn(diskToCheck: Disk): string {
    const unusedDisk = this.unusedDisks.find((disk) => disk.devname === diskToCheck.devname);
    if (unusedDisk?.exported_zpool) {
      return `${unusedDisk.exported_zpool} (${this.translate.instant('Exported')})`;
    }
    return diskToCheck.pool || this.translate.instant('N/A');
  }
}
