import { Location } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, DestroyRef, effect, ElementRef,
  inject, input, OnInit, output, signal, untracked, viewChild,
} from '@angular/core';
import { toSignal, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute, Router,
} from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCellDefDirective,
  TnDialog,
  TnHeaderCellDefDirective,
  TnIconButtonComponent,
  TnIconComponent,
  TnSortEvent,
  TnTableColumnDirective,
  TnTableComponent,
  TnTestIdDirective,
  TnTooltipDirective,
} from '@truenas/ui-components';
import { ImgFallbackModule } from 'ngx-img-fallback';
import {
  filter, forkJoin, map, Observable, switchMap,
} from 'rxjs';
import { appImagePlaceholder } from 'app/constants/catalog.constants';
import { installedAppsEmptyConfig } from 'app/constants/empty-configs';
import { NavigateAndHighlightService } from 'app/directives/navigate-and-interact/navigate-and-highlight.service';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { AppState } from 'app/enums/app-state.enum';
import { EmptyType } from 'app/enums/empty-type.enum';
import { Role } from 'app/enums/role.enum';
import { helptextApps } from 'app/helptext/apps/apps';
import { App, AppStartQueryParams, AppStats } from 'app/interfaces/app.interface';
import { CoreBulkResponse } from 'app/interfaces/core-bulk.interface';
import { EmptyConfig } from 'app/interfaces/empty-config.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { selectJob } from 'app/modules/jobs/store/job.selectors';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { LoaderService } from 'app/modules/loader/loader.service';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { NetworkSpeedPipe } from 'app/modules/pipes/network-speed/network-speed.pipe';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { toUniqueRowTag } from 'app/modules/tn-table/utils';
import { ignoreTranslation, TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppDeleteDialog } from 'app/pages/apps/components/app-delete-dialog/app-delete-dialog.component';
import { AppDeleteDialogInputData, AppDeleteDialogOutputData } from 'app/pages/apps/components/app-delete-dialog/app-delete-dialog.interface';
import { AppActionRequiredBadgeComponent } from 'app/pages/apps/components/installed-apps/app-action-required-badge/app-action-required-badge.component';
import { AppBulkUpdateComponent } from 'app/pages/apps/components/installed-apps/app-bulk-update/app-bulk-update.component';
import { AppStateCellComponent } from 'app/pages/apps/components/installed-apps/app-state-cell/app-state-cell.component';
import { AppUpdateCellComponent } from 'app/pages/apps/components/installed-apps/app-update-cell/app-update-cell.component';
import { InstalledAppsListBulkActionsComponent } from 'app/pages/apps/components/installed-apps/installed-apps-list/installed-apps-list-bulk-actions/installed-apps-list-bulk-actions.component';
import { appNotesCardAnchorId } from 'app/pages/apps/components/installed-apps/installed-apps.constants';
import { installedAppsElements } from 'app/pages/apps/components/installed-apps/installed-apps.elements';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { AppsStatsService } from 'app/pages/apps/store/apps-stats.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { AppsSort, InstalledAppsStore } from 'app/pages/apps/store/installed-apps-store.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState as WebuiAppState } from 'app/store';

enum SortableField {
  Application = 'application',
  State = 'state',
  Updates = 'updates',
}

type AppsTableColumn = SortableField | 'cpu' | 'ram' | 'io' | 'network' | 'controls';

interface ColumnSize {
  share: number;
  maxWidth?: number;
}

/**
 * How the table's width is split. `share` is a column's slice of the row, which is all a column
 * gets on a narrow table. `maxWidth` is the most content width a value column ever needs (its
 * widest value, such as a "- 1023.99 MiB" Block I/O half or "Revision available"), so on a wide
 * table it stops there and the Application column takes everything that is left. With shares
 * alone the stats grew into empty space while long app names stayed squeezed onto two lines.
 */
const columnSizes: Record<AppsTableColumn, ColumnSize> = {
  [SortableField.Application]: { share: 18 },
  [SortableField.State]: { share: 13, maxWidth: 100 },
  cpu: { share: 6, maxWidth: 42 },
  ram: { share: 12, maxWidth: 86 },
  io: { share: 12, maxWidth: 94 },
  network: { share: 15, maxWidth: 94 },
  [SortableField.Updates]: { share: 15, maxWidth: 130 },
  controls: { share: 10, maxWidth: 70 },
};

const columnSizeEntries = Object.entries(columnSizes) as [AppsTableColumn, ColumnSize][];
const totalColumnShare = columnSizeEntries.reduce((sum, [, { share }]) => sum + share, 0);

function mapColumns<T>(fn: (size: ColumnSize, column: AppsTableColumn) => T): Record<AppsTableColumn, T> {
  return Object.fromEntries(
    columnSizeEntries.map(([column, size]) => [column, fn(size, column)]),
  ) as Record<AppsTableColumn, T>;
}

/**
 * Set in installed-apps-list.component.scss: the checkbox column's width, and the horizontal
 * padding every other cell adds on top of the content width given to it.
 */
const selectColumnWidth = 38;
const cellPadding = 10;

/**
 * Kept in the history entry of a URL the list wrote when it picked the first app by itself. The
 * browser restores it on a reload or Back, so that URL is not taken for a link the user followed.
 */
interface AutoSelectedAppState {
  autoSelectedAppId?: string;
}

function doSortCompare(a: number | string, b: number | string, isAsc: boolean): number {
  return (a < b ? -1 : 1) * (isAsc ? 1 : -1);
}

@Component({
  selector: 'ix-installed-apps-list',
  templateUrl: './installed-apps-list.component.html',
  styleUrls: ['./installed-apps-list.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnTestIdDirective,
    InstalledAppsListBulkActionsComponent,
    FakeProgressBarComponent,
    BasicSearchComponent,
    TnIconComponent,
    TnTooltipDirective,
    TnTableComponent,
    TnTableColumnDirective,
    TnHeaderCellDefDirective,
    TnCellDefDirective,
    TnIconButtonComponent,
    RequiresRolesDirective,
    ImgFallbackModule,
    AppStateCellComponent,
    AppUpdateCellComponent,
    AppActionRequiredBadgeComponent,
    FileSizePipe,
    NetworkSpeedPipe,
    EmptyComponent,
    TranslateModule,
  ],
})

export class InstalledAppsListComponent implements OnInit {
  private api = inject(ApiService);
  private appService = inject(ApplicationsService);
  private cdr = inject(ChangeDetectorRef);
  private activatedRoute = inject(ActivatedRoute);
  private router = inject(Router);
  private tnDialog = inject(TnDialog);
  private dialogService = inject(DialogService);
  private snackbar = inject(SnackbarService);
  private translate = inject(TranslateService);
  private installedAppsStore = inject(InstalledAppsStore);
  private dockerStore = inject(DockerStore);
  private errorHandler = inject(ErrorHandlerService);
  private store$ = inject<Store<WebuiAppState>>(Store);
  private location = inject(Location);
  private appsStats = inject(AppsStatsService);
  private loader = inject(LoaderService);
  private destroyRef = inject(DestroyRef);
  private navigateAndHighlight = inject(NavigateAndHighlightService);

  readonly appId = toSignal<string | undefined>(this.activatedRoute.params.pipe(map((params) => params['appId'])));
  /** Passed down from `ix-master-detail-view` so the table's width floor can follow the layout. */
  readonly isMobileView = input(false);
  readonly toggleShowMobileDetails = output<boolean>();

  /**
   * Per-column floor below which the table scrolls horizontally instead of shrinking further.
   *
   * Only wanted in the single-column layout, where the table spans the viewport and fitting eight
   * columns into a phone width squashes every value to a couple of characters per line. In the
   * split layout the table shares the row with the details panel, so its container is already well
   * under any useful floor — applying one there would scroll the master pane on an ordinary
   * desktop. Empty opts out, leaving `[fixedLayout]` to fit the columns to the container and wrap.
   */
  protected readonly tableMinColumnWidth = computed(() => (this.isMobileView() ? '84px' : ''));

  protected readonly searchableElements = installedAppsElements;
  readonly isLoading = this.installedAppsStore.isLoading;

  readonly dataSource = signal<App[]>([]);
  selectedApp: App | undefined;
  readonly searchQuery = this.installedAppsStore.searchQuery;
  appJobs = new Map<string, Job<unknown, AppStartQueryParams>>();
  // Track the selection as ids and derive checkedApps from the live dataSource
  // rather than storing the App objects tn-table emits. The table is keyed by
  // trackByAppId, so the bulk-action getters (active/stoppedCheckedApps) always
  // read current state/upgrade_available for the selected ids instead of a
  // detached snapshot that could drift if the row objects are replaced.
  private readonly checkedAppIds = signal<Set<string>>(new Set());
  // Only the ticked apps the search leaves on screen: the keyed selection keeps a tick on a
  // row the search hides, and a bulk action must not reach an app the user cannot see.
  readonly checkedApps = computed(() => {
    const ids = this.checkedAppIds();
    return this.filteredApps().filter((app) => ids.has(app.id));
  });

  readonly sortingInfo = this.installedAppsStore.sortingInfo;

  protected readonly table = viewChild(TnTableComponent);
  private readonly tableElement = viewChild(TnTableComponent, { read: ElementRef });
  private readonly tableWidth = signal(0);

  /**
   * Column widths for the current table width (see `columnSizes`). Percentages until the table
   * has been measured, and in the mobile layout, where the table is wider than its container
   * (`tableMinColumnWidth`) and scrolls instead.
   */
  protected readonly columnWidths = computed((): Record<AppsTableColumn, string> => {
    const tableWidth = this.tableWidth();
    if (!tableWidth || this.isMobileView()) {
      return mapColumns(({ share }) => `${share}%`);
    }

    // Content widths: every cell adds `cellPadding` on top of the width it is given.
    const available = tableWidth - selectColumnWidth;
    const widths = mapColumns(({ share, maxWidth }) => {
      const shareWidth = Math.floor(available * share / totalColumnShare) - cellPadding;
      return maxWidth === undefined ? 0 : Math.min(maxWidth, shareWidth);
    });
    // Application gets the exact remainder. Left without a width, Chrome spreads the slack over
    // every column instead of handing it all to the one with no width.
    const cellsWidth = Object.values(widths).reduce((sum, width) => sum + width + cellPadding, 0);
    widths[SortableField.Application] = available - cellsWidth;
    return mapColumns((_, column) => `${widths[column]}px`);
  });

  readonly sortableField = SortableField;
  protected readonly requiredRoles = [Role.AppsWrite];
  protected readonly imagePlaceholder = appImagePlaceholder;
  protected readonly trackByAppId = (_: number, app: App): string => app.id;
  // Without a key tn-table tracks ticks by object identity and clears them whenever the list
  // re-emits, which the app status and stats events do every few seconds.
  protected readonly appSelectionKey = (app: App): string => app.id;

  protected readonly uniqueRowTag = (row: App): string => toUniqueRowTag(`app-${row.name}`);

  protected readonly displayedColumns = [
    SortableField.Application,
    SortableField.State,
    'cpu',
    'ram',
    'io',
    'network',
    SortableField.Updates,
    'controls',
  ];

  entityEmptyConf: EmptyConfig = {
    type: EmptyType.Loading,
    large: false,
    title: this.translate.instant(helptextApps.message.loading),
  };

  get isSelectedAppVisible(): boolean {
    return this.filteredApps().some((app) => app.id === this.selectedApp?.id);
  }

  readonly filteredApps = computed(() => {
    const query = this.searchQuery();
    return this.dataSource()
      .filter((app) => app?.name?.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
  });

  get hasCheckedApps(): boolean {
    return this.checkedApps().length > 0;
  }

  get appsUpdateAvailable(): number {
    return this.dataSource()
      .filter((app) => app.upgrade_available).length;
  }

  get hasUpdates(): boolean {
    return this.dataSource().some((app) => app.upgrade_available);
  }

  get checkedAppsNames(): string[] {
    return this.checkedApps().map((app) => app.id);
  }

  get activeCheckedApps(): App[] {
    return this.checkedApps().filter(
      (app) => [AppState.Running, AppState.Deploying].includes(app.state),
    );
  }

  get stoppedCheckedApps(): App[] {
    return this.checkedApps().filter(
      (app) => [AppState.Stopped, AppState.Crashed].includes(app.state),
    );
  }

  constructor() {
    effect(() => {
      const pool = this.dockerStore.selectedPool();
      const isDockerStarted = this.dockerStore.isDockerStarted();
      const apps = this.installedAppsStore.installedApps();
      untracked(() => this.onInstalledAppsChanged(pool, isDockerStarted, apps));
    });

    // The table is only rendered while there are apps to list, so watch whichever one is there.
    effect((onCleanup) => {
      const element = this.tableElement()?.nativeElement as HTMLElement | undefined;
      if (!element) {
        return;
      }
      const observer = new ResizeObserver(([entry]) => this.tableWidth.set(entry.contentRect.width));
      observer.observe(element);
      onCleanup(() => observer.disconnect());
    });
  }

  ngOnInit(): void {
    this.listenForStatusUpdates();
  }

  protected onSelectionChange(apps: App[]): void {
    this.checkedAppIds.set(new Set(apps.map((app) => app.id)));
    this.cdr.markForCheck();
  }

  protected onSortChange(event: TnSortEvent): void {
    // tn-table has no disableClear, so a third click on a sorted column emits an
    // empty direction (the "cleared" state). Replicate the pre-migration
    // matSortDisableClear behaviour by falling back to the default sort rather than
    // silently ordering descending with no header indicator.
    const sort: AppsSort = event.direction
      ? { active: event.column, direction: event.direction }
      : { active: SortableField.Application, direction: 'asc' };
    // A clear empties the table's own sort. When the fallback column is the one just cleared,
    // `[sortColumn]` does not change and Angular never pushes it again, so set the table directly.
    this.table()?.sortColumn.set(sort.active);
    this.table()?.sortDirection.set(sort.direction);
    this.setDatasourceWithSort(sort);
    this.cdr.markForCheck();
  }

  private clearSelection(): void {
    // clearSelection(), not selection.clear(): with a selectionKey the latter only drops the
    // rows on screen, so an app ticked and then hidden by a search would come back ticked.
    this.table()?.clearSelection();
    this.checkedAppIds.set(new Set());
    this.cdr.markForCheck();
  }

  protected isAppStopped(app: App): boolean {
    return app.state === AppState.Stopped || app.state === AppState.Crashed;
  }

  protected hasStats(app: App, stats: AppStats | null | undefined): stats is AppStats {
    return app.state === AppState.Running && !!stats;
  }

  protected inProgress(app: App): boolean {
    return app.state === AppState.Deploying;
  }

  protected incomingTrafficBits(stats: AppStats): number {
    return stats.networks.reduce((sum, networkStats) => sum + this.bytesToBits(networkStats.rx_bytes), 0);
  }

  protected outgoingTrafficBits(stats: AppStats): number {
    return stats.networks.reduce((sum, networkStats) => sum + this.bytesToBits(networkStats.tx_bytes), 0);
  }

  private bytesToBits(bytes: number): number {
    return bytes == null ? 0 : bytes * 8;
  }

  viewDetails(app: App): void {
    // Use location.replaceState to update URL without triggering navigation
    // This prevents router scroll behavior from resetting the scroll position
    this.location.replaceState(`/apps/installed/${app.metadata.train}/${app.id}`);
    this.selectAppForDetails(app.id);
    this.toggleShowMobileDetails.emit(true);
  }

  protected showActionRequired(app: App): void {
    this.viewDetails(app);
    this.navigateAndHighlight.waitForElement(appNotesCardAnchorId, {
      block: 'start',
      inset: true,
    });
  }

  protected onListFiltered(query: string): void {
    this.installedAppsStore.setSearchQuery(query);

    if (!this.filteredApps().length) {
      this.showLoadStatus(EmptyType.NoSearchResults);
    }
  }

  private showLoadStatus(
    type: EmptyType.FirstUse | EmptyType.NoPageData | EmptyType.Errors | EmptyType.NoSearchResults,
  ): void {
    switch (type) {
      case EmptyType.FirstUse:
      case EmptyType.NoPageData:
        this.entityEmptyConf = { ...installedAppsEmptyConfig };
        this.entityEmptyConf.button = {
          label: this.translate.instant('Check Available Apps'),
          action: () => this.redirectToAvailableApps(),
        };
        break;
      case EmptyType.Errors:
        this.entityEmptyConf.title = this.translate.instant(helptextApps.message.notRunning);
        this.entityEmptyConf.message = undefined;
        break;
      case EmptyType.NoSearchResults:
        this.entityEmptyConf.title = this.translate.instant(helptextApps.message.noSearchResults);
        this.entityEmptyConf.message = undefined;
        this.entityEmptyConf.button = {
          label: this.translate.instant('Reset Search'),
          action: () => {
            this.resetSearch();
            this.cdr.markForCheck();
          },
        };
        break;
    }

    this.entityEmptyConf.type = type;
  }

  private onInstalledAppsChanged(pool: string | null, isDockerStarted: boolean | null, apps: App[]): void {
    if (!pool || !isDockerStarted || !apps.length) {
      this.dataSource.set([]);
      if (!pool) {
        this.showLoadStatus(EmptyType.FirstUse);
      } else if (!isDockerStarted) {
        this.showLoadStatus(EmptyType.Errors);
      } else {
        this.showLoadStatus(EmptyType.NoPageData);
      }
      this.cdr.markForCheck();
      this.redirectToInstalledApps();
      return;
    }

    this.setDatasourceWithSort(this.sortingInfo(), apps);
    // Preserve the user's current selection across data refreshes (e.g. after
    // start/stop, which changes installedApps). viewDetails() updates the URL
    // via replaceState without touching the route params, so this.appId() only
    // reflects the initial deep-link — falling back to it on every refresh would
    // snap the selection back to the wrong app (or selectFirstApp) and rewrite
    // the URL. Only use it when nothing is selected yet.
    const deepLinkedAppId = this.selectedApp ? undefined : this.appId();
    this.selectAppForDetails(this.selectedApp?.id ?? deepLinkedAppId ?? null);
    // Only the user opens the mobile details: by tapping an app, or by following a link that
    // names one. A refresh keeps the selection behind the list, or the details reopen every
    // few seconds as the app states and stats come in. A URL selectFirstApp() wrote is no link.
    if (
      deepLinkedAppId
      && this.selectedApp?.id === deepLinkedAppId
      && (this.location.getState() as AutoSelectedAppState | null)?.autoSelectedAppId !== deepLinkedAppId
    ) {
      this.toggleShowMobileDetails.emit(true);
    }
    this.cdr.markForCheck();
  }

  start(name: string): void {
    this.dialogService.jobDialog(
      this.appService.startApplication(name),
      { title: this.translate.instant('Starting App'), description: ignoreTranslation(name), canMinimize: true },
    )
      .afterClosed()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job: Job<void, AppStartQueryParams> | undefined) => {
        // Job will be undefined if the user minimizes the dialog before completion.
        // When minimized, we intentionally don't track the job here because
        // listenForStatusUpdates() will pick it up via WebSocket events and add it to appJobs.
        // This ensures the UI stays in sync even for minimized jobs.
        if (job) {
          this.appJobs.set(name, job);
          this.setDatasourceWithSort(this.sortingInfo());
          this.cdr.markForCheck();
        }
      });
  }

  stop(name: string): void {
    this.dialogService.jobDialog(
      this.appService.stopApplication(name),
      { title: this.translate.instant('Stopping App'), description: ignoreTranslation(name), canMinimize: true },
    )
      .afterClosed()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job: Job<void, AppStartQueryParams> | undefined) => {
        // Job will be undefined if the user minimizes the dialog before completion.
        // When minimized, we intentionally don't track the job here because
        // listenForStatusUpdates() will pick it up via WebSocket events and add it to appJobs.
        // This ensures the UI stays in sync even for minimized jobs.
        if (job) {
          this.appJobs.set(name, job);
          this.setDatasourceWithSort(this.sortingInfo());
          this.cdr.markForCheck();
        }
      });
  }

  restart(name: string): void {
    this.dialogService.jobDialog(
      this.appService.restartApplication(name),
      { title: this.translate.instant('Restarting App'), description: ignoreTranslation(name), canMinimize: true },
    )
      .afterClosed()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job: Job<unknown, AppStartQueryParams> | undefined) => {
        // Job will be undefined if the user minimizes the dialog before completion.
        // When minimized, we intentionally don't track the job here because
        // listenForStatusUpdates() will pick it up via WebSocket events and add it to appJobs.
        // This ensures the UI stays in sync even for minimized jobs.
        if (job) {
          this.appJobs.set(name, job);
          this.setDatasourceWithSort(this.sortingInfo());
          this.cdr.markForCheck();
        }
      });
  }

  openStatusDialog(name: string): void {
    const jobId = this.appJobs.get(name)?.id;
    if (!jobId) {
      return;
    }
    const job$ = this.store$.select(selectJob(jobId)).pipe(filter((job) => !!job));
    this.dialogService.jobDialog(job$, { title: ignoreTranslation(name), canMinimize: true })
      .afterClosed()
      .pipe(this.errorHandler.withErrorHandler(), takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  onBulkStart(): void {
    this.runBulkStartStop('app.start', this.stoppedCheckedApps, this.translate.instant('Starting Apps'));
  }

  onBulkStop(): void {
    this.runBulkStartStop('app.stop', this.activeCheckedApps, this.translate.instant('Stopping Apps'));
  }

  /**
   * One `core.bulk` job behind one job dialog, however many apps are selected: a dialog per app
   * stacks a backdrop per app. Each app's own job still reaches its row through `listenForStatusUpdates()`.
   */
  private runBulkStartStop(method: 'app.start' | 'app.stop', apps: App[], title: TranslatedString): void {
    if (apps.length) {
      const names = apps.map((app) => app.name);
      this.dialogService.jobDialog(
        this.api.job('core.bulk', [method, names.map((name) => [name])]),
        { title, description: ignoreTranslation(names.join(', ')), canMinimize: true },
      )
        .afterClosed()
        .pipe(
          this.errorHandler.withErrorHandler(),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((job: Job<CoreBulkResponse[]> | undefined) => {
          // Undefined when the dialog was minimized before the job finished.
          const errorMessages = job ? this.getErrorMessages(job.result) : '';
          if (errorMessages) {
            this.dialogService.error({ title: helptextApps.bulkActions.title, message: errorMessages });
          }
        });
    }
    this.snackbar.success(this.translate.instant(helptextApps.bulkActions.finished));
    this.clearSelection();
  }

  onBulkUpdate(updateAll = false): void {
    const apps = updateAll
      ? this.dataSource().filter((app) => app.upgrade_available)
      : this.checkedApps();
    this.tnDialog.open(AppBulkUpdateComponent, { data: apps })
      .closed
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        // Clear selection whether the dialog was confirmed or dismissed, to stay
        // consistent with onBulkStart/onBulkStop and the pre-migration behavior.
        this.clearSelection();
      });
  }

  onBulkDelete(): void {
    forkJoin(this.checkedAppsNames.map((appName) => this.appService.checkIfAppIxVolumeExists(appName)))
      .pipe(
        this.loader.withLoader(),
        switchMap((ixVolumesExist) => {
          return this.tnDialog.open<
            AppDeleteDialog,
            AppDeleteDialogInputData,
            AppDeleteDialogOutputData
          >(AppDeleteDialog, {
            data: {
              name: this.checkedAppsNames.join(', '),
              showRemoveVolumes: ixVolumesExist.some(Boolean),
            },
          }).closed;
        }),
        filter(Boolean),
        switchMap((options) => this.executeBulkDeletion(options)),
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((job: Job<CoreBulkResponse[]>) => this.handleDeletionResult(job));
  }

  setDatasourceWithSort(sort: AppsSort, apps?: App[]): void {
    this.installedAppsStore.setSortingInfo(sort);
    // `apps` is the override list (e.g. a fresh load); when omitted we re-sort the
    // current rows. Use ?? (not a truthy-length check) so an explicit empty array
    // clears the table instead of resurrecting stale rows.
    const sourceArray = apps ?? this.dataSource();
    this.dataSource.set([...sourceArray].sort((a, b) => {
      const isAsc = sort.direction === 'asc';

      switch (sort.active as SortableField) {
        case SortableField.Application:
          return doSortCompare(a.name, b.name, isAsc);
        case SortableField.State:
          return doSortCompare(a.state, b.state, isAsc);
        case SortableField.Updates:
          return doSortCompare(
            a.upgrade_available ? 1 : 0,
            b.upgrade_available ? 1 : 0,
            isAsc,
          );
        default:
          return doSortCompare(a.name, b.name, isAsc);
      }
    }));
  }

  private executeBulkDeletion(options: AppDeleteDialogOutputData): Observable<Job<CoreBulkResponse[]>> {
    const bulkDeletePayload = this.checkedAppsNames.map((name) => [
      name,
      {
        remove_images: options.removeImages,
        remove_ix_volumes: options.removeVolumes,
      },
    ]);

    return this.dialogService.jobDialog(
      this.api.job('core.bulk', ['app.delete', bulkDeletePayload]),
      { title: this.translate.instant(helptextApps.apps.deleting) },
    ).afterClosed();
  }

  private handleDeletionResult(job: Job<CoreBulkResponse[]>): void {
    if (!this.dataSource().length) {
      this.redirectToInstalledApps();
    }

    this.dialogService.closeAllDialogs();
    const errorMessages = this.getErrorMessages(job.result);

    if (errorMessages) {
      this.dialogService.error({ title: helptextApps.bulkActions.title, message: errorMessages });
    }

    this.clearSelection();
  }

  private getErrorMessages(results: CoreBulkResponse[]): string {
    const errors = results.filter((item) => item.error).map((item) => `<li>${item.error}</li>`);

    return errors.length ? `<ul>${errors.join('')}</ul>` : '';
  }

  private selectAppForDetails(appId: string | null): void {
    if (!this.dataSource().length) {
      return;
    }

    const selectedApp = appId && this.dataSource().find((app) => app.id === appId);
    if (selectedApp) {
      this.selectedApp = selectedApp;
      this.cdr.markForCheck();

      return;
    }

    this.selectFirstApp();
  }

  private selectFirstApp(): void {
    const [firstApp] = this.dataSource();
    if (firstApp.metadata.train && firstApp.id) {
      const state: AutoSelectedAppState = { autoSelectedAppId: firstApp.id };
      this.location.replaceState(['/apps', 'installed', firstApp.metadata.train, firstApp.id].join('/'), '', state);
    } else {
      this.location.replaceState(['/apps', 'installed'].join('/'));
    }

    this.selectedApp = firstApp;
    this.cdr.markForCheck();
  }

  private resetSearch(): void {
    this.onListFiltered('');
  }

  private redirectToInstalledApps(): void {
    this.router.navigate(['/apps', 'installed']);
  }

  private redirectToAvailableApps(): void {
    this.router.navigate(['/apps', 'available']);
  }

  private listenForStatusUpdates(): void {
    this.appService
      .getInstalledAppsStatusUpdates()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        const [name] = event.fields.arguments;
        this.appJobs.set(name, event.fields);
        this.setDatasourceWithSort(this.sortingInfo());
        this.cdr.markForCheck();
      });
  }

  protected getAppStats(name: string): AppStats | undefined {
    return this.appsStats.getStatsForApp(name);
  }
}
