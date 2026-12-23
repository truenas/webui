import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Location } from '@angular/common';
import { signal, WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import {
  byRole, createRoutingFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { TnDialog, TnIconButtonHarness, TnTableHarness } from '@truenas/ui-components';
import { MockDeclaration } from 'ng-mocks';
import { ImgFallbackDirective } from 'ngx-img-fallback';
import { NgxPopperjsContentComponent, NgxPopperjsDirective, NgxPopperjsLooseDirective } from 'ngx-popperjs';
import { of } from 'rxjs';
import { mockApi, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { AppState } from 'app/enums/app-state.enum';
import { JobState } from 'app/enums/job-state.enum';
import { App } from 'app/interfaces/app.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyComponent } from 'app/modules/empty/empty.component';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { LayoutService } from 'app/modules/layout/layout.service';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppDeleteDialog } from 'app/pages/apps/components/app-delete-dialog/app-delete-dialog.component';
import { AppBulkUpdateComponent } from 'app/pages/apps/components/installed-apps/app-bulk-update/app-bulk-update.component';
import { AppDetailsPanelComponent } from 'app/pages/apps/components/installed-apps/app-details-panel/app-details-panel.component';
import { InstalledAppsListBulkActionsComponent } from 'app/pages/apps/components/installed-apps/installed-apps-list/installed-apps-list-bulk-actions/installed-apps-list-bulk-actions.component';
import { InstalledAppsListComponent } from 'app/pages/apps/components/installed-apps/installed-apps-list/installed-apps-list.component';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { AppsStatsService } from 'app/pages/apps/store/apps-stats.service';
import { AppsStore } from 'app/pages/apps/store/apps-store.service';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { AppsSort, AppsSortDirection, InstalledAppsStore } from 'app/pages/apps/store/installed-apps-store.service';

describe('InstalledAppsListComponent', () => {
  let spectator: Spectator<InstalledAppsListComponent>;
  let applicationsService: ApplicationsService;
  let loader: HarnessLoader;
  let installedApps: WritableSignal<App[]>;

  const apps = [
    {
      id: 'ix-test-app-1',
      name: 'test-app-1',
      metadata: {
        name: 'rude-cardinal',
        train: 'test-catalog-train',
      },
      state: AppState.Running,
      upgrade_available: true,
    },
    {

      id: 'ix-test-app-2',
      name: 'test-app-2',
      metadata: {
        name: 'rude-cardinal',
        train: 'test-catalog-train',
      },
      state: AppState.Stopped,
      upgrade_available: true,
    },
  ] as App[];

  const createComponent = createRoutingFactory({
    component: InstalledAppsListComponent,
    imports: [
      FakeProgressBarComponent,
      ImgFallbackDirective,
      NgxPopperjsContentComponent,
      NgxPopperjsLooseDirective,
      NgxPopperjsDirective,
    ],
    declarations: [
      EmptyComponent,
      BasicSearchComponent,
      MockDeclaration(AppDetailsPanelComponent),
    ],
    providers: [
      mockProvider(DockerStore, {
        isDockerStarted: signal(true),
        selectedPool: signal('pool'),
      }),
      {
        provide: InstalledAppsStore,
        useFactory: () => {
          const searchQuery = signal('');
          const sortingInfo = signal<AppsSort>({ active: 'application', direction: 'asc' });
          installedApps = signal(apps);
          return {
            isLoading: signal(false),
            installedApps,
            searchQuery,
            sortingInfo,
            setSearchQuery: jest.fn((query: string) => searchQuery.set(query)),
            setSortingInfo: jest.fn((info: AppsSort) => sortingInfo.set(info)),
          };
        },
      },
      mockProvider(AppsStore, {
        isLoading: signal(false),
        availableApps: signal([]),
      }),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of({ result: [{ error: 'test error' }] }),
        })),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(null),
        })),
      }),
      mockProvider(LayoutService, {
        navigatePreservingScroll: jest.fn(() => of()),
      }),
      mockProvider(Router, {
        events: of(),
        navigate: jest.fn().mockResolvedValue(true),
      }),
      mockProvider(ApplicationsService, {
        restartApplication: jest.fn(() => of(null)),
        startApplication: jest.fn(() => of(null)),
        stopApplication: jest.fn(() => of(null)),
        getInstalledAppsStatusUpdates: jest.fn(() => of({
          fields: { arguments: ['test-app', { replica_count: 1 }], state: JobState.Success },
        })),
        checkIfAppIxVolumeExists: jest.fn(() => of(true)),
      }),
      mockApi([
        mockJob('core.bulk', { state: JobState.Success }),
      ]),
      mockAuth(),
      mockProvider(AppsStatsService, {
        getStatsForApp: jest.fn(),
      }),
    ],
    params: { appId: 'webdav', train: 'community' },
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    applicationsService = spectator.inject(ApplicationsService);
  });

  async function selectAllApps(): Promise<void> {
    const table = await loader.getHarness(TnTableHarness);
    await table.toggleSelectAll();
    spectator.detectChanges();
  }

  it('shows a list of apps', async () => {
    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getRowCount()).toBe(2);
  });

  describe('column widths', () => {
    // What a real resize does: every observer watching the table hears about it — tn-table's own
    // as well as the component's.
    function resizeTable(width: number): void {
      const observerMock = jest.mocked(ResizeObserver).mock;
      const table = spectator.query('tn-table');
      observerMock.results.forEach(({ value }, index) => {
        const observer = value as ResizeObserver;
        if (jest.mocked(observer.observe).mock.calls.some(([target]) => target === table)) {
          observerMock.calls[index][0]([{ contentRect: { width } } as ResizeObserverEntry], observer);
        }
      });
      spectator.detectChanges();
    }

    function getColumnWidths(): Record<string, string> {
      return Object.fromEntries(
        spectator.queryAll('th')
          .filter((header) => header.textContent.trim())
          .map((header) => [header.textContent.trim(), header.style.width]),
      );
    }

    it('caps the value columns on a wide table and gives the rest to Application', () => {
      resizeTable(1132);

      expect(getColumnWidths()).toEqual({
        Application: '398px',
        Status: '100px',
        CPU: '42px',
        RAM: '86px',
        'Block I/O': '94px',
        Network: '94px',
        Updates: '130px',
        Controls: '70px',
      });
    });

    it('splits a narrow table between the columns by their share', () => {
      resizeTable(620);

      expect(getColumnWidths()).toEqual({
        Application: '97px',
        Status: '64px',
        CPU: '24px',
        RAM: '59px',
        'Block I/O': '59px',
        Network: '76px',
        Updates: '76px',
        Controls: '47px',
      });
    });

    it('keeps percentages in the mobile layout, where the table scrolls instead', () => {
      spectator.setInput('isMobileView', true);
      resizeTable(390);

      expect(getColumnWidths()).toMatchObject({ Application: '18%', Status: '13%', Controls: '10%' });
    });
  });

  it('shows an empty list when there are no search results', () => {
    expect(spectator.query(EmptyComponent)).not.toExist();

    spectator.query(BasicSearchComponent)!.query.set('test-app-3');
    spectator.detectChanges();

    expect(spectator.query('tn-table')).not.toExist();
    expect(spectator.query(EmptyComponent)).toExist();
  });

  it('shows details', async () => {
    const locationSpy = jest.spyOn(spectator.inject(Location), 'replaceState');
    const table = await loader.getHarness(TnTableHarness);
    await table.clickRow(0);

    expect(locationSpy).toHaveBeenCalledWith('/apps/installed/test-catalog-train/ix-test-app-1');
    expect(spectator.component.selectedApp).toEqual(apps[0]);
  });

  it('keeps the selected app (and URL) when the list refreshes, e.g. after start/stop', async () => {
    const table = await loader.getHarness(TnTableHarness);
    await table.clickRow(1);
    expect(spectator.component.selectedApp).toEqual(apps[1]);

    const locationSpy = jest.spyOn(spectator.inject(Location), 'replaceState');

    // Simulate the installedApps update that follows a start/stop.
    installedApps.set([...apps]);
    spectator.detectChanges();

    expect(spectator.component.selectedApp).toEqual(apps[1]);
    expect(locationSpy).not.toHaveBeenCalled();
  });

  describe('mobile layout', () => {
    let openDetails: jest.Mock;

    beforeEach(() => {
      spectator.setInput('isMobileView', true);
      openDetails = jest.fn();
      spectator.output('toggleShowMobileDetails').subscribe(openDetails);
    });

    it('does not open any app\'s details when the list refreshes before the user picks one', () => {
      installedApps.set(apps.map((app) => ({ ...app })));
      spectator.detectChanges();
      installedApps.set(apps.map((app) => ({ ...app, state: AppState.Deploying })));
      spectator.detectChanges();

      expect(openDetails).not.toHaveBeenCalled();
    });

    it('keeps the app the user picked without opening its details again when the list refreshes', async () => {
      const table = await loader.getHarness(TnTableHarness);
      await table.clickRow(1);
      expect(openDetails).toHaveBeenCalledTimes(1);
      expect(openDetails).toHaveBeenCalledWith(true);

      installedApps.set(apps.map((app) => ({ ...app })));
      spectator.detectChanges();
      installedApps.set(apps.map((app) => ({ ...app, state: AppState.Stopped })));
      spectator.detectChanges();

      expect(spectator.component.selectedApp?.id).toBe('ix-test-app-2');
      expect(openDetails).toHaveBeenCalledTimes(1);
    });
  });

  describe('mobile layout, opened at a URL that names an app', () => {
    // The list in this file was opened at an app that is not installed, so it picked the first
    // app and wrote its URL. Each test opens the page again at a URL, as a reload or Back would.
    function openMobileListAt(appId: string): {
      fixture: ComponentFixture<InstalledAppsListComponent>;
      openDetails: jest.Mock;
    } {
      spectator.setRouteParam('appId', appId);
      spectator.setRouteParam('train', 'test-catalog-train');
      const fixture = TestBed.createComponent(InstalledAppsListComponent);
      fixture.componentRef.setInput('isMobileView', true);
      const openDetails = jest.fn();
      fixture.componentInstance.toggleShowMobileDetails.subscribe(openDetails);
      fixture.detectChanges();
      return { fixture, openDetails };
    }

    it('opens the details of the app a link names, once', () => {
      spectator.inject(Location).replaceState('/apps/installed/test-catalog-train/ix-test-app-2');

      const { fixture, openDetails } = openMobileListAt('ix-test-app-2');
      installedApps.set(apps.map((app) => ({ ...app, state: AppState.Deploying })));
      fixture.detectChanges();

      expect(fixture.componentInstance.selectedApp?.id).toBe('ix-test-app-2');
      expect(openDetails).toHaveBeenCalledTimes(1);
      expect(openDetails).toHaveBeenCalledWith(true);
    });

    it('does not open the details when the page is opened again at the URL it wrote for the first app', () => {
      expect(spectator.component.selectedApp?.id).toBe('ix-test-app-1');

      const { fixture, openDetails } = openMobileListAt('ix-test-app-1');

      expect(fixture.componentInstance.selectedApp?.id).toBe('ix-test-app-1');
      expect(openDetails).not.toHaveBeenCalled();
    });
  });

  it('keeps the ticked apps when the list refreshes with new app objects', async () => {
    const table = await loader.getHarness(TnTableHarness);
    await table.toggleRowSelection(1);
    expect(spectator.component.checkedApps().map((app) => app.name)).toEqual(['test-app-2']);

    installedApps.set(apps.map((app) => ({ ...app })));
    spectator.detectChanges();

    expect(await table.isRowSelected(1)).toBe(true);
    expect(spectator.component.checkedApps().map((app) => app.name)).toEqual(['test-app-2']);
  });

  it('leaves a ticked app hidden by a search out of a bulk action, and does not bring it back', async () => {
    const table = await loader.getHarness(TnTableHarness);
    // test-app-1 is the running one, so Stop would reach it if hidden ticks counted.
    await table.toggleRowSelection(0);

    spectator.inject(InstalledAppsStore).setSearchQuery('test-app-2');
    spectator.detectChanges();
    await table.toggleRowSelection(0);
    expect(spectator.component.checkedApps().map((app) => app.name)).toEqual(['test-app-2']);

    spectator.query(InstalledAppsListBulkActionsComponent)!.bulkStop.emit();
    expect(spectator.inject(ApiService).job).not.toHaveBeenCalled();

    spectator.inject(InstalledAppsStore).setSearchQuery('');
    spectator.detectChanges();

    expect(await table.getSelectedRowCount()).toBe(0);
    expect(spectator.component.checkedApps()).toEqual([]);
  });

  it('starts application', async () => {
    const startButton = await loader.getHarness(TnIconButtonHarness.with({ name: 'play-circle' }));
    await startButton.click();
    expect(applicationsService.startApplication).toHaveBeenCalledWith('test-app-2');
  });

  it('stops application', async () => {
    const stopButton = await loader.getHarness(TnIconButtonHarness.with({ name: 'stop-circle' }));
    await stopButton.click();
    expect(applicationsService.stopApplication).toHaveBeenCalledWith('test-app-1');
  });

  it('restarts application', async () => {
    const restartButton = await loader.getHarness(TnIconButtonHarness.with({ name: 'restart' }));
    await restartButton.click();
    expect(applicationsService.restartApplication).toHaveBeenCalledWith('test-app-1');
  });

  it('names each row button after its app', () => {
    expect(spectator.query(byRole('button', { name: 'Restart test-app-1' }))).toExist();
    expect(spectator.query(byRole('button', { name: 'Stop test-app-1' }))).toExist();
    expect(spectator.query(byRole('button', { name: 'Start test-app-2' }))).toExist();
  });

  it('keeps the icon out of the Updates column header name', () => {
    expect(spectator.query('.has-updates-icon')).toHaveAttribute('aria-hidden', 'true');
  });

  describe('bulk start and stop', () => {
    function setAppsInState(state: AppState): void {
      installedApps.set(['app-a', 'app-b', 'app-c'].map((name) => ({
        ...apps[0], id: `ix-${name}`, name, state,
      })));
      spectator.detectChanges();
    }

    it('starts several applications in one job behind one dialog', async () => {
      setAppsInState(AppState.Stopped);
      await selectAllApps();
      spectator.query(InstalledAppsListBulkActionsComponent)!.bulkStart.emit();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalledTimes(1);
      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalledWith(expect.anything(), {
        title: 'Starting Apps', description: 'app-a, app-b, app-c', canMinimize: true,
      });
      expect(spectator.inject(ApiService).job).toHaveBeenCalledTimes(1);
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('core.bulk', [
        'app.start', [['app-a'], ['app-b'], ['app-c']],
      ]);
      expect(applicationsService.startApplication).not.toHaveBeenCalled();
    });

    it('stops several applications in one job behind one dialog', async () => {
      setAppsInState(AppState.Running);
      await selectAllApps();
      spectator.query(InstalledAppsListBulkActionsComponent)!.bulkStop.emit();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalledTimes(1);
      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalledWith(expect.anything(), {
        title: 'Stopping Apps', description: 'app-a, app-b, app-c', canMinimize: true,
      });
      expect(spectator.inject(ApiService).job).toHaveBeenCalledTimes(1);
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('core.bulk', [
        'app.stop', [['app-a'], ['app-b'], ['app-c']],
      ]);
      expect(applicationsService.stopApplication).not.toHaveBeenCalled();
    });

    it('only stops the selected apps that are running', async () => {
      await selectAllApps();
      spectator.query(InstalledAppsListBulkActionsComponent)!.bulkStop.emit();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('core.bulk', ['app.stop', [['test-app-1']]]);
    });

    it('shows the apps that failed once the job finishes', async () => {
      setAppsInState(AppState.Stopped);
      await selectAllApps();
      spectator.query(InstalledAppsListBulkActionsComponent)!.bulkStart.emit();

      // The mocked job dialog closes with one failed app.
      expect(spectator.inject(DialogService).error).toHaveBeenCalledWith({
        title: 'Bulk actions', message: '<ul><li>test error</li></ul>',
      });
    });
  });

  it('derives the active/stopped checked apps from the current row state', async () => {
    await selectAllApps();

    // test-app-1 is Running and test-app-2 is Stopped, so the bulk-action partition
    // must come from the live data, not from how the rows looked when first rendered.
    expect(spectator.component.activeCheckedApps.map((app) => app.name)).toEqual(['test-app-1']);
    expect(spectator.component.stoppedCheckedApps.map((app) => app.name)).toEqual(['test-app-2']);
  });

  it('updates several applications', async () => {
    await selectAllApps();
    spectator.query(InstalledAppsListBulkActionsComponent)!.bulkUpdate.emit();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(AppBulkUpdateComponent, { data: apps });
  });

  it('leaves a ticked app hidden by a search out of a bulk update', async () => {
    const table = await loader.getHarness(TnTableHarness);
    await table.toggleRowSelection(0);

    spectator.inject(InstalledAppsStore).setSearchQuery('test-app-2');
    spectator.detectChanges();
    await table.toggleRowSelection(0);

    spectator.query(InstalledAppsListBulkActionsComponent)!.bulkUpdate.emit();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(AppBulkUpdateComponent, {
      data: [expect.objectContaining({ name: 'test-app-2' })],
    });
  });

  it('removes several applications', async () => {
    jest.spyOn(spectator.inject(TnDialog), 'open').mockReturnValue({
      closed: of({ removeVolumes: true, removeImages: true }),
    } as DialogRef);

    await selectAllApps();
    spectator.query(InstalledAppsListBulkActionsComponent)!.bulkDelete.emit();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(AppDeleteDialog, {
      data: {
        name: 'ix-test-app-1, ix-test-app-2',
        showRemoveVolumes: true,
      },
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('core.bulk', [
      'app.delete',
      [
        [
          'ix-test-app-1',
          { remove_images: true, remove_ix_volumes: true },
        ],
        [
          'ix-test-app-2',
          { remove_images: true, remove_ix_volumes: true },
        ],
      ],
    ]);
  });

  it('re-sorts the current rows when no apps override is passed', () => {
    const component = spectator.component;
    component.dataSource.set([...apps]);

    component.setDatasourceWithSort({ active: 'application', direction: 'asc' as AppsSortDirection });

    expect(component.dataSource()).toHaveLength(2);
    expect(component.dataSource()[0].name).toBe('test-app-1');
    expect(component.dataSource()[1].name).toBe('test-app-2');
  });

  it('clears the table when called with an explicitly empty apps array', () => {
    const component = spectator.component;
    component.dataSource.set([...apps]);

    component.setDatasourceWithSort({ active: 'application', direction: 'asc' as AppsSortDirection }, []);

    expect(component.dataSource()).toHaveLength(0);
  });

  it('handles sortChanged with valid apps array correctly', () => {
    const component = spectator.component;
    const newApps = [{
      id: 'ix-new-app',
      name: 'new-app',
      metadata: { name: 'new-app', train: 'test' },
      state: AppState.Running,
      upgrade_available: false,
    }] as App[];

    component.setDatasourceWithSort({ active: 'application', direction: 'asc' as AppsSortDirection }, newApps);

    expect(component.dataSource()).toHaveLength(1);
    expect(component.dataSource()[0].name).toBe('new-app');
  });

  it('falls back to the default application/asc sort when tn-table clears the direction', () => {
    const store = spectator.inject(InstalledAppsStore);

    spectator.triggerEventHandler('tn-table', 'sortChange', { column: 'state', direction: '' });

    expect(store.setSortingInfo).toHaveBeenLastCalledWith({ active: 'application', direction: 'asc' });
  });

  it('shows the default sort on Application again after clearing a sort on Application', async () => {
    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getSortDirection('application')).toBe('ascending');

    await table.clickSortHeader('application');
    expect(await table.getSortDirection('application')).toBe('descending');

    await table.clickSortHeader('application');
    expect(await table.getSortDirection('application')).toBe('ascending');

    await table.clickSortHeader('application');
    await table.clickSortHeader('application');
    expect(await table.getSortDirection('application')).toBe('ascending');
  });
});
