import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnDialog, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { fakeDate, restoreDate } from 'app/core/testing/utils/mock-clock.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { Direction } from 'app/enums/direction.enum';
import { JobState } from 'app/enums/job-state.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { TransferMode } from 'app/enums/transfer-mode.enum';
import { CloudSyncTaskUi } from 'app/interfaces/cloud-sync-task.interface';
import { ConfirmDeleteCallOptions } from 'app/interfaces/dialog.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { selectJobs } from 'app/modules/jobs/store/job.selectors';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import {
  CloudSyncRestoreDialog,
} from 'app/pages/data-protection/cloudsync/cloudsync-restore-dialog/cloudsync-restore-dialog.component';
import {
  CloudSyncTaskCardComponent,
} from 'app/pages/data-protection/cloudsync/cloudsync-task-card/cloudsync-task-card.component';
import { CloudSyncWizardComponent } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.component';
import { TaskService } from 'app/services/task.service';
import { selectSystemConfigState } from 'app/store/system-config/system-config.selectors';

describe('CloudSyncTaskCardComponent', () => {
  let spectator: Spectator<CloudSyncTaskCardComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;
  let restoreResizeObserver: () => void;

  beforeEach(() => {
    fakeDate(new Date('2026-01-20T00:00:00Z'));
    restoreResizeObserver = TnTableTesting.installResizeObserver();
  });

  afterEach(() => {
    restoreResizeObserver();
    restoreDate();
  });

  const cloudsyncTasks = [
    {
      id: 3,
      description: 'custom-cloudsync',
      path: '/mnt/APPS',
      include: [
        '//**',
        '/Folder1/**',
      ],
      transfers: 4,
      args: '',
      enabled: false,
      direction: Direction.Pull,
      transfer_mode: TransferMode.Copy,
      credentials: {
        id: 1,
        name: 'Google Drive',
        provider: {
          type: CloudSyncProviderName.GoogleDrive,
          client_id: '',
          client_secret: '',
          token: '',
          team_drive: '',
        } as Record<string, string>,
      },
      schedule: {
        minute: '0',
        hour: '0',
        dom: '*',
        month: '*',
        dow: '*',
      },
      locked: false,
      credential: 'Google Drive',
      next_run_time: '2023-09-19T21:00:00.000Z',
      next_run: 'in about 21 hours',
      state: {
        state: TaskState.Running,
      },
      job: {
        id: 1,
        state: JobState.Success,
        time_finished: {
          $date: new Date('2026-01-19T23:59:10Z').getTime(),
        },
      },
    } as unknown as CloudSyncTaskUi,
  ];

  const createComponent = createComponentFactory({
    component: CloudSyncTaskCardComponent,
    providers: [
      mockAuth(),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectJobs,
            value: [{
              state: JobState.Success,
              id: 1,
              time_finished: cloudsyncTasks[0].job!.time_finished,
            } as Job],
          },
          {
            selector: selectSystemConfigState,
            value: {},
          },
        ],
      }),
      mockApi([
        mockCall('cloudsync.path_compatibility_checks', {}),
        mockQuery('cloudsync.query', cloudsyncTasks as unknown as WebUiQueryEntity<'cloudsync.query'>[]),
        mockCall('cloudsync.delete', null),
        mockCall('cloudsync.update', null),
        mockJob('cloudsync.sync', { state: JobState.Success }),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(true),
        })),
      }),
      mockProvider(LocaleService),
      mockProvider(TaskService, {
        getTaskNextTime: jest.fn(() => new Date(new Date().getTime() + (25 * 60 * 60 * 1000))),
      }),
      mockProvider(SnackbarService),
    ],
  });

  function openRowMenu(): Promise<TnMenuHarness> {
    return openRowActionsMenu(spectator.fixture);
  }

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual(['Description', 'State', 'Enabled']);
    expect(await table.getAllRowTexts()).toEqual([
      ['custom-cloudsync', 'Completed', ''],
    ]);
  });

  it('repaints the row through the data provider when the backing job changes in the background', () => {
    const emissions: CloudSyncTaskUi[][] = [];
    const subscription = spectator.component.dataProvider.currentPage$.subscribe((rows) => emissions.push(rows));
    const emissionsBefore = emissions.length;

    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectJobs, [{ id: 1, state: JobState.Failed } as Job]);
    store$.refreshState();

    // The status pill is presentational now, so a fresh array must be pushed through
    // the provider (an in-place mutation would leave OnPush from repainting).
    expect(emissions.length).toBeGreaterThan(emissionsBefore);
    expect(emissions.at(-1)?.[0].state).toEqual({ state: JobState.Failed });
    subscription.unsubscribe();
  });

  it('shows form to edit an existing CloudSync Task when Edit button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: /^Edit$/ });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      CloudSyncFormComponent,
      {
        title: 'Edit Cloud Sync Task',
        wide: true,
        inputs: {
          taskToEdit: expect.objectContaining({
            id: 3,
            description: 'custom-cloudsync',
            enabled: false,
            direction: 'PULL',
            // The data will have additional transformed fields like frequency_sort_key, etc.
          }),
        },
      },
    );
  });

  it('shows form to create new CloudSync Task when Add button is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      CloudSyncWizardComponent,
      { title: 'Cloud Sync Task Wizard', wide: true, footerless: true },
    );
  });

  it('shows confirmation dialog when Run Now button is pressed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm');
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: 'Run Now',
      message: 'Run «custom-cloudsync» Cloud Sync Task now?',
      hideCheckbox: true,
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('cloudsync.sync', [3]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Cloud Sync Task «custom-cloudsync» has started.');
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Cloud Sync Task «custom-cloudsync» completed successfully.');
  });

  it('shows success message when job completes successfully', async () => {
    const successJob = {
      id: 1,
      state: JobState.Success,
      time_finished: { $date: new Date().getTime() },
    } as Job<void>;

    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(of(successJob));
    const snackbarSpy = jest.spyOn(spectator.inject(SnackbarService), 'success');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    expect(snackbarSpy).toHaveBeenCalledWith(
      'Cloud Sync Task «custom-cloudsync» completed successfully.',
    );
  });

  it('shows success message when job finishes successfully', async () => {
    const finishedJob = {
      id: 1,
      state: JobState.Success,
      time_finished: { $date: new Date().getTime() },
    } as Job<void>;

    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(of(finishedJob));
    const snackbarSpy = jest.spyOn(spectator.inject(SnackbarService), 'success');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    expect(snackbarSpy).toHaveBeenCalledWith(
      'Cloud Sync Task «custom-cloudsync» completed successfully.',
    );
  });

  it('shows confirmation dialog when Dry Run button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Dry Run' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: 'Test Cloud Sync',
      message: 'Start a dry run test of this cloud sync task? The system will connect to the cloud service provider and simulate transferring a file. No data will be sent or received.',
      hideCheckbox: true,
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('cloudsync.sync', [3, { dry_run: true }]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Cloud Sync Task «custom-cloudsync» has started.');
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Cloud Sync Task «custom-cloudsync» dry run completed successfully.');
  });

  it('shows dialog when Restore button is pressed', async () => {
    jest.spyOn(spectator.inject(TnDialog), 'open');
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Restore' });

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(CloudSyncRestoreDialog, {
      data: 3,
    });
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Cloud Sync «custom-cloudsync» has been restored.');
  });

  it('deletes a CloudSync Task with confirmation when Delete button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Confirmation',
      message: 'Delete Cloud Sync Task <b>"custom-cloudsync"</b>?',
      call: expect.any(Function),
      successMessage: 'Cloud Sync Task «custom-cloudsync» deleted.',
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.delete', [3]);
  });

  it('updates CloudSync Task Enabled status once toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'cloudsync.update',
      [3, { enabled: true }, { force_path_conflicts: false }],
    );
  });

  it('keeps the toggle disabled while saving and reverts it when the save fails', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    const request$ = new Subject<never>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(request$ as never);

    await toggle.check();
    expect(await toggle.isDisabled()).toBe(true);
    request$.error(new Error('nope'));

    expect(await toggle.isChecked()).toBe(false);
    expect(await toggle.isDisabled()).toBe(false);
  });

  describe('in a narrow container', () => {
    beforeEach(() => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
    });

    it('shows each task as a card, with a badge on a disabled one instead of a switch', async () => {
      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('custom-cloudsyncDisabled');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state']);
      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.delete', [3]);
    });

    it('enables a disabled task from its menu, once even when pressed again while saving', async () => {
      const update$ = new Subject<unknown>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toEqual(['Edit', 'Run job', 'Dry Run', 'Restore', 'Enable', 'Delete']);
      await menu.clickItem({ label: 'Enable' });
      // An enabled pull writes to its path, so the conflict check comes before the save.
      expect(call).toHaveBeenCalledWith('cloudsync.path_compatibility_checks', [['/mnt/APPS']]);

      const reopened = await openRowMenu();
      await reopened.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledTimes(1);
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(true);

      update$.error(new Error('Check failed'));
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(false);
    });

    it('saves both Enable and Disable, and shows no badge on an enabled task', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Enable' });
      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('cloudsync.update', [3, { enabled: true }, { force_path_conflicts: false }]);

      spectator.component.dataProvider.setRows([{ ...cloudsyncTasks[0], enabled: true }]);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('custom-cloudsync');

      const enabledMenu = await openRowMenu();
      await enabledMenu.clickItem({ label: 'Disable' });
      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('cloudsync.update', [3, { enabled: false }, { force_path_conflicts: false }]);
    });
  });
});
