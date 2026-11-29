import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnExpansionPanelHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { ImgFallbackModule } from 'ngx-img-fallback';
import {
  NEVER, of, Subject, throwError,
} from 'rxjs';
import { FakeFormatDateTimePipe } from 'app/core/testing/classes/fake-format-datetime.pipe';
import { fakeSuccessfulJob } from 'app/core/testing/utils/fake-job.utils';
import { mockApi, mockCall, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { AppState } from 'app/enums/app-state.enum';
import { JobState } from 'app/enums/job-state.enum';
import { App } from 'app/interfaces/app.interface';
import { AppUpgradeSummary } from 'app/interfaces/application.interface';
import { CoreBulkQuery, CoreBulkResponse } from 'app/interfaces/core-bulk.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BulkListItemComponent } from 'app/modules/lists/bulk-list-item/bulk-list-item.component';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AppBulkUpdateComponent } from 'app/pages/apps/components/installed-apps/app-bulk-update/app-bulk-update.component';

const fakeAppOne = {
  name: 'test-app-one',
  version: '1',
  id: 'test-app-one',
  state: AppState.Running,
  upgrade_available: true,
  human_version: '2022.10_1.0.7',
  metadata: {
    app_version: '2022.10_1.0.8',
    icon: 'path-to-icon',
    train: 'stable',
  },
} as App;

const fakeAppTwo = {
  name: 'test-app-two',
  version: '1',
  id: 'test-app-two',
  state: AppState.Running,
  upgrade_available: true,
  human_version: '25_1.6.33',
  metadata: {
    app_version: '25_1.6.34',
    icon: 'path-to-icon',
    train: 'stable',
  },
} as App;

const fakeAppThree = {
  name: 'test-app-three',
  version: '1',
  id: 'test-app-three',
  state: AppState.Running,
  upgrade_available: true,
  human_version: '1.2.9',
  latest_version: '1.2.10',
  metadata: {
    app_version: '1.2.10',
    icon: 'path-to-icon',
    train: 'stable',
  },
} as App;

const fakeUpgradeSummary: AppUpgradeSummary = {
  changelog: '<h1>Changelog</h1>',
  available_versions_for_upgrade: [
    {
      version: '15.3.36',
      human_version: '24.0.6_15.3.36',
    },
    {
      version: '15.3.35',
      human_version: '24.0.6_15.3.35',
    },
    {
      version: '15.3.34',
      human_version: '24.0.6_15.3.34',
    },
  ],
  latest_version: '15.3.36',
  upgrade_version: '15.3.36',
  latest_human_version: '24.0.6_15.3.36',
  upgrade_human_version: '24.0.6_15.3.36',
};

function createFactory(apps: App[]): () => Spectator<AppBulkUpdateComponent> {
  return createComponentFactory({
    component: AppBulkUpdateComponent,
    imports: [
      ReactiveFormsModule,
      ImgFallbackModule,
    ],
    declarations: [
      BulkListItemComponent,
      FakeFormatDateTimePipe,
      // The real bar animates on an interval while a summary loads, and the typed double answers on a
      // microtask, so the bar would be running when the harness waits for the zone to settle.
      MockComponent(FakeProgressBarComponent),
    ],
    providers: [
      {
        provide: DIALOG_DATA,
        useValue: apps,
      },
      mockProvider(DialogRef),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockJob('core.bulk', { state: JobState.Success }),
        mockCall('app.upgrade_summary', fakeUpgradeSummary),
        mockJob('app.upgrade', {
          state: JobState.Success,
          result: fakeAppOne as unknown as WebUiQueryEntity<'app.query'>,
        }),
      ]),
      mockAuth(),
    ],
  });
}

describe('AppBulkUpdateComponent', () => {
  let spectator: Spectator<AppBulkUpdateComponent>;
  let loader: HarnessLoader;

  const createComponent = createFactory([fakeAppOne, fakeAppTwo, fakeAppThree]);

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('checks dialog confirmation text', () => {
    expect(spectator.fixture.nativeElement).toHaveText(
      'The following 3 applications will be updated. Are you sure you want to proceed?',
    );
  });

  it('does not start any app when none is stopped', async () => {
    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();

    expect(spectator.inject(ApiService).job).not.toHaveBeenCalledWith('core.bulk', ['app.start', expect.anything()]);
    expect(spectator.fixture.nativeElement).not.toHaveText('These stopped apps will be started');
  });

  it('checks for the correct payload and success toast', async () => {
    const panels = await loader.getAllHarnesses(TnExpansionPanelHarness);
    await panels[0].expand();
    spectator.detectChanges();
    const jobArguments: CoreBulkQuery = ['app.upgrade', [
      ['test-app-one', { app_version: '15.3.36' }],
      ['test-app-two'],
      ['test-app-three'],
    ]];

    const updatedButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updatedButton.click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('core.bulk', jobArguments);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Updating Apps. Please check on the progress in Task Manager.');
  });

  it('displays version correctly for apps without underscore in version string', () => {
    const nativeElement = spectator.fixture.nativeElement as HTMLElement;

    expect(nativeElement).toHaveText('test-app-three');
    expect(nativeElement).toHaveText('1.2.9');
    // Note: latest_version (1.2.10) is no longer shown in the header, only in expanded view
  });

  describe('getVersionInfo', () => {
    it('returns version info using upgrade summary when panel is expanded', async () => {
      const panels = await loader.getAllHarnesses(TnExpansionPanelHarness);
      await panels[0].expand();
      spectator.detectChanges();

      const result = spectator.component.getVersionInfo(fakeAppOne, 'test-app-one');

      expect(result).toEqual({
        currentAppVersion: '2022.10_1.0.7',
        currentCatalogVersion: '1',
        latestAppVersion: '24.0.6',
        latestCatalogVersion: '15.3.36',
        hasAppVersionChange: true,
      });
    });

    it('returns version info with app_version from available_versions_for_upgrade when selected', () => {
      const summaryWithAppVersion = {
        ...fakeUpgradeSummary,
        available_versions_for_upgrade: [
          { version: '15.3.36', human_version: '24.0.6_15.3.36', app_version: '24.0.6' },
          { version: '15.3.35', human_version: '24.0.5_15.3.35', app_version: '24.0.5' },
        ],
      } as AppUpgradeSummary;

      spectator.component.upgradeSummaryMap.set('test-app-one', summaryWithAppVersion);
      spectator.component.form.controls['test-app-one'].setValue('15.3.35', { emitEvent: false });

      const result = spectator.component.getVersionInfo(fakeAppOne, 'test-app-one');

      expect(result).toEqual({
        currentAppVersion: '2022.10_1.0.7',
        currentCatalogVersion: '1',
        latestAppVersion: '24.0.5',
        latestCatalogVersion: '15.3.35',
        hasAppVersionChange: true,
      });
    });

    it('falls back to app latest_version when no upgrade summary exists', () => {
      const result = spectator.component.getVersionInfo(fakeAppThree, 'test-app-three');

      expect(result).toEqual({
        currentAppVersion: '1.2.9',
        currentCatalogVersion: '1',
        latestAppVersion: '1.2.10',
        latestCatalogVersion: '1.2.10',
        hasAppVersionChange: true,
      });
    });
  });
});

describe('AppBulkUpdateComponent with stopped apps', () => {
  let spectator: Spectator<AppBulkUpdateComponent>;
  let loader: HarnessLoader;

  const createComponent = createFactory([
    fakeAppOne,
    { ...fakeAppTwo, state: AppState.Stopped },
    { ...fakeAppThree, state: AppState.Stopped },
  ]);

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  // The double scripts one job per method, and this flow runs `core.bulk` twice: to start, then to update.
  function mockBulkResults(results: CoreBulkResponse[]): void {
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(of(fakeSuccessfulJob(results)));
  }

  it('tells the user which stopped apps will be started', () => {
    expect(spectator.fixture.nativeElement).toHaveText(
      'Apps must be running to be updated. These stopped apps will be started first and stay running afterwards: test-app-two, test-app-three',
    );
  });

  it('starts the stopped apps and then updates every app', async () => {
    mockBulkResults([{ error: null, result: null }, { error: null, result: null }]);

    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();
    await spectator.fixture.whenStable();

    const job = spectator.inject(ApiService).job;
    expect(job).toHaveBeenNthCalledWith(1, 'core.bulk', ['app.start', [['test-app-two'], ['test-app-three']]]);
    expect(job).toHaveBeenNthCalledWith(2, 'core.bulk', ['app.upgrade', [
      ['test-app-one'],
      ['test-app-two'],
      ['test-app-three'],
    ]]);
    expect(spectator.inject(DialogRef).close).toHaveBeenCalledWith(true);
  });

  it('cannot be closed while stopped apps are starting', async () => {
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(NEVER);

    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();

    const cancelButton = await loader.getHarness(TnButtonHarness.with({ label: 'Cancel' }));
    expect(await cancelButton.isDisabled()).toBe(true);
    expect(spectator.inject(DialogRef).disableClose).toBe(true);
  });

  it('still updates the started apps when the dialog goes away while they start', async () => {
    const startJob$ = new Subject<Job<CoreBulkResponse[]>>();
    jest.spyOn(spectator.inject(ApiService), 'job')
      .mockReturnValueOnce(startJob$)
      .mockReturnValue(of(fakeSuccessfulJob([])));

    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();
    spectator.fixture.destroy();
    startJob$.next(fakeSuccessfulJob([{ error: null, result: null }, { error: null, result: null }]));
    startJob$.complete();

    expect(spectator.inject(ApiService).job).toHaveBeenLastCalledWith('core.bulk', ['app.upgrade', [
      ['test-app-one'],
      ['test-app-two'],
      ['test-app-three'],
    ]]);
  });

  it('does not start apps again when the update is retried', async () => {
    jest.spyOn(spectator.inject(ApiService), 'job')
      .mockReturnValueOnce(of(fakeSuccessfulJob([{ error: null, result: null }, { error: null, result: null }])))
      .mockReturnValueOnce(throwError(() => new Error('Update failed')))
      .mockReturnValue(of(fakeSuccessfulJob([])));

    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();
    expect(spectator.fixture.nativeElement).not.toHaveText('These stopped apps will be started');

    await updateButton.click();

    const job = spectator.inject(ApiService).job;
    expect(job).toHaveBeenCalledTimes(3);
    expect(job).toHaveBeenLastCalledWith('core.bulk', ['app.upgrade', expect.anything()]);
  });

  it('reports an app that fails to start and still updates the rest', async () => {
    mockBulkResults([{ error: 'Container failed to start', result: null }, { error: null, result: null }]);

    const updateButton = await loader.getHarness(TnButtonHarness.with({ label: 'Update' }));
    await updateButton.click();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).job).toHaveBeenLastCalledWith('core.bulk', ['app.upgrade', [
      ['test-app-one'],
      ['test-app-three'],
    ]]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(spectator.inject(DialogRef).close).toHaveBeenCalledWith(true);
    expect(spectator.inject(DialogService).error).toHaveBeenCalledWith([{
      title: 'Could not start test-app-two, so it was not updated',
      message: 'Container failed to start',
    }]);
  });
});
