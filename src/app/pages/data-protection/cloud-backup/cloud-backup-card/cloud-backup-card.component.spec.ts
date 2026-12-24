import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import {
  delay, of, Subject, throwError,
} from 'rxjs';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { fakeDate, restoreDate } from 'app/core/testing/utils/mock-clock.utils';
import { JobState } from 'app/enums/job-state.enum';
import { JsonRpcError } from 'app/interfaces/api-message.interface';
import { CloudBackup } from 'app/interfaces/cloud-backup.interface';
import { ConfirmDeleteCallOptions } from 'app/interfaces/dialog.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { selectJobs } from 'app/modules/jobs/store/job.selectors';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  CloudBackupCardComponent,
} from 'app/pages/data-protection/cloud-backup/cloud-backup-card/cloud-backup-card.component';
import {
  CloudBackupFormComponent,
} from 'app/pages/data-protection/cloud-backup/cloud-backup-form/cloud-backup-form.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ApiCallError } from 'app/services/errors/error.classes';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectSystemConfigState } from 'app/store/system-config/system-config.selectors';

describe('CloudBackupCardComponent', () => {
  let spectator: Spectator<CloudBackupCardComponent>;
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

  const cloudBackups = [
    {
      id: 1,
      description: 'test one',
      path: '/mnt/nmnmn',
      pre_script: 'your_pre_script',
      snapshot: false,
      enabled: false,
      job: {
        state: JobState.Success,
        time_finished: {
          $date: new Date('2026-01-19T23:59:10Z').getTime(),
        },
      },
    },
    {
      id: 2,
      description: 'test two',
      path: '/mnt/nmnmn',
      pre_script: 'your_pre_script',
      snapshot: false,
      enabled: false,
      job: {
        state: JobState.Success,
        time_finished: {
          $date: new Date('2026-01-19T23:59:10Z').getTime(),
        },
      },
    },
  ] as CloudBackup[];

  const createComponent = createComponentFactory({
    component: CloudBackupCardComponent,
    imports: [],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('cloud_backup.query', cloudBackups as unknown as WebUiQueryEntity<'cloud_backup.query'>[]),
        mockCall('cloud_backup.delete', null),
        mockCall('cloud_backup.update', null),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(ErrorHandlerService),
      mockProvider(SnackbarService),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemConfigState,
            value: {},
          },
          {
            selector: selectPreferences,
            value: {},
          },
          {
            selector: selectJobs,
            value: [{
              state: JobState.Success,
              time_finished: {
                $date: new Date('2026-01-19T23:59:10Z').getTime(),
              },
            }],
          },
        ],
      }),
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
    expect(await table.getHeaderTexts()).toEqual(['Name', 'State', 'Enabled']);
    expect(await table.getAllRowTexts()).toEqual([
      ['test one', 'Completed', ''],
      ['test two', 'Completed', ''],
    ]);
  });

  it('repaints rows through the data provider when a backing job changes in the background', () => {
    const emissions: CloudBackup[][] = [];
    const subscription = spectator.component.dataProvider.currentPage$.subscribe((rows) => emissions.push(rows));
    const emissionsBefore = emissions.length;

    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectJobs, [{ state: JobState.Failed } as Job]);
    store$.refreshState();

    // The status pill is presentational now, so a fresh array must be pushed through
    // the provider (an in-place mutation would leave OnPush from repainting).
    expect(emissions.length).toBeGreaterThan(emissionsBefore);
    expect(emissions.at(-1)?.[0].job?.state).toBe(JobState.Failed);
    subscription.unsubscribe();
  });

  it('shows form to edit an existing Cloud Backup when Edit button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: /^Edit$/ });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      CloudBackupFormComponent,
      {
        title: 'Edit TrueCloud Backup Task',
        wide: true,
        inputs: { backupToEdit: cloudBackups[0] },
      },
    );
  });

  it('shows form to create new Cloud Backup when Add button is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      CloudBackupFormComponent,
      {
        title: 'Add TrueCloud Backup Task',
        wide: true,
        inputs: { backupToEdit: undefined },
      },
    );
  });

  it('still renders the role-gated Add button for users without the write role', async () => {
    spectator = createComponent({ detectChanges: false });
    spectator.inject(MockAuthService).hasRole.mockReturnValue(of(false));
    spectator.detectChanges();

    const gatedLoader = TestbedHarnessEnvironment.loader(spectator.fixture);
    const addButton = await gatedLoader.getHarness(TnButtonHarness.with({ label: 'Add' }));

    expect(addButton).toBeTruthy();
  });

  it('shows confirmation dialog when Run job button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: 'Run Now',
      message: 'Run «test one» Cloud Backup Task now?',
      hideCheckbox: true,
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('cloud_backup.sync', [1]);
  });

  it('shows success message when job completes successfully', async () => {
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(of({
      id: 1,
      state: JobState.Success,
    } as Job<void>));

    const snackbarSpy = jest.spyOn(spectator.inject(SnackbarService), 'success');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    // Wait for the observable to complete
    spectator.detectChanges();
    await spectator.fixture.whenStable();

    expect(snackbarSpy).toHaveBeenCalledWith(
      'Cloud Backup Task «test one» completed successfully.',
    );
  });

  it('shows success message when job finishes successfully', async () => {
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(of({
      id: 1,
      state: JobState.Success,
    } as Job<void>));

    const snackbarSpy = jest.spyOn(spectator.inject(SnackbarService), 'success');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    // Wait for the observable to complete
    spectator.detectChanges();
    await spectator.fixture.whenStable();

    expect(snackbarSpy).toHaveBeenCalledWith(
      'Cloud Backup Task «test one» completed successfully.',
    );
  });

  it('deletes a Cloud Backup with confirmation when Delete button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Confirmation',
      message: 'Delete Cloud Backup Task <b>"test one"</b>?',
      call: expect.any(Function),
      successMessage: 'Cloud Backup Task «test one» deleted.',
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloud_backup.delete', [1]);
  });

  it('updates Cloud Backup Enabled status once toggle is updated', async () => {
    const [toggle] = await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'cloud_backup.update',
      [1, { enabled: true }],
    );
  });

  it('sends only one update request when multiple toggles are updated', async () => {
    jest.spyOn(spectator.component.dataProvider, 'load').mockImplementation();
    jest.spyOn(spectator.inject(ApiService), 'call').mockImplementationOnce((method) => {
      if (method === 'cloud_backup.update') {
        return of(null).pipe(delay(10));
      }
      throw new Error(`Unexpected method: ${method}`);
    });

    const [toggle1, toggle2] = await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(spectator.component.dataProvider.load).toHaveBeenCalledTimes(0);
    jest.useFakeTimers();
    const checked = Promise.all([toggle1.check(), toggle2.check()]);
    await jest.advanceTimersByTimeAsync(10);
    await checked;
    jest.useRealTimers();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'cloud_backup.update',
      [1, { enabled: true }],
    );

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'cloud_backup.update',
      [2, { enabled: true }],
    );
    expect(spectator.component.dataProvider.load).toHaveBeenCalledTimes(1);
  });

  it('shows cloud backup update error', async () => {
    jest.spyOn(spectator.inject(ApiService), 'call').mockImplementationOnce((method) => {
      if (method === 'cloud_backup.update') {
        return throwError(() => new ApiCallError({
          data: {
            reason: 'cloud backup update error',
          },
        } as JsonRpcError));
      }
      throw new Error(`Unexpected method: ${method}`);
    });

    expect(spectator.inject(ErrorHandlerService).showErrorModal).not.toHaveBeenCalled();
    const [toggle] = await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    await toggle.check();
    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
  });

  it('navigates to the details page when View Details button is pressed', async () => {
    const router = spectator.inject(Router);
    const navigateSpy = jest.spyOn(router, 'navigate').mockImplementation();

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'View Details' });

    expect(navigateSpy).toHaveBeenCalledWith(['/data-protection', 'cloud-backup'], { fragment: '1' });
  });

  describe('in a narrow container', () => {
    beforeEach(() => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
    });

    it('shows each task as a card, with a badge on a disabled one instead of a switch', async () => {
      expect(await table.getCardCount()).toBe(2);
      expect(await table.getCardTitle(0)).toBe('test oneDisabled');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state']);
      expect(await table.getCardFieldValue(0, 'state')).toBe('Completed');
      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloud_backup.delete', [1]);
    });

    it('enables a disabled task from its menu, once even when pressed again while saving', async () => {
      const update$ = new Subject<unknown>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toEqual(['Edit', 'Run job', 'View Details', 'Enable', 'Delete']);
      await menu.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledWith('cloud_backup.update', [1, { enabled: true }]);

      const reopened = await openRowMenu();
      await reopened.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledTimes(1);
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(true);

      update$.error(new Error('Update failed'));
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(false);
    });

    it('disables an enabled task, which has no badge, from its menu', async () => {
      spectator.component.dataProvider.setRows([{ ...cloudBackups[0], enabled: true }]);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('test one');

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Disable' });

      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('cloud_backup.update', [1, { enabled: false }]);
    });
  });
});
