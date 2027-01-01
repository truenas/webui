import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnDialog, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { fakeDate, restoreDate } from 'app/core/testing/utils/mock-clock.utils';
import { Direction } from 'app/enums/direction.enum';
import { JobState } from 'app/enums/job-state.enum';
import { RsyncMode } from 'app/enums/rsync-mode.enum';
import { ConfirmDeleteCallOptions } from 'app/interfaces/dialog.interface';
import { Job } from 'app/interfaces/job.interface';
import { RsyncTaskUi } from 'app/interfaces/rsync-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { selectJobs } from 'app/modules/jobs/store/job.selectors';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { RsyncTaskCardComponent } from 'app/pages/data-protection/rsync-task/rsync-task-card/rsync-task-card.component';
import { RsyncTaskFormComponent } from 'app/pages/data-protection/rsync-task/rsync-task-form/rsync-task-form.component';
import { selectSystemConfigState } from 'app/store/system-config/system-config.selectors';

describe('RsyncTaskCardComponent', () => {
  let spectator: Spectator<RsyncTaskCardComponent>;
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

  const rsyncTasks = [
    {
      id: 1,
      path: '/mnt/APPS',
      remotehost: 'asd',
      remoteport: null,
      remotemodule: 'asdad',
      desc: 'asd',
      user: 'test',
      enabled: false,
      mode: RsyncMode.Module,
      remotepath: '',
      direction: Direction.Push,
      delayupdates: true,
      job: {
        id: 1,
        state: JobState.Failed,
        time_finished: {
          $date: new Date('2026-01-19T23:59:10Z').getTime(),
        },
      },
      ssh_credentials: null,
      schedule: {
        minute: '0',
        hour: '*',
        dom: '*',
        month: '*',
        dow: '*',
      },
      locked: false,
      state: {
        state: 'FAILED',
      },
    } as unknown as RsyncTaskUi,
    {
      id: 2,
      path: '/mnt/DATA',
      remotehost: 'qwe',
      remotemodule: 'qweqwe',
      user: 'test',
      enabled: true,
      mode: RsyncMode.Module,
      direction: Direction.Push,
      // A task that has never run: middleware reports no job at all.
      job: null,
      ssh_credentials: null,
      schedule: {
        minute: '0',
        hour: '*',
        dom: '*',
        month: '*',
        dow: '*',
      },
      locked: false,
    } as unknown as RsyncTaskUi,
  ];

  const createComponent = createComponentFactory({
    component: RsyncTaskCardComponent,
    imports: [],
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
            value: rsyncTasks.map((task) => task.job).filter(Boolean),
          },
          {
            selector: selectSystemConfigState,
            value: {},
          },
        ],
      }),
      mockApi([
        mockCall('rsynctask.path_compatibility_checks', {}),
        mockQuery('rsynctask.query', rsyncTasks as unknown as WebUiQueryEntity<'rsynctask.query'>[]),
        mockCall('rsynctask.delete', null),
        mockCall('rsynctask.update', null),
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
    expect(await table.getHeaderTexts()).toEqual(['Path', 'State', 'Enabled']);
    expect(await table.getAllRowTexts()).toEqual([
      ['/mnt/APPS', 'Failed', ''],
      ['/mnt/DATA', 'Pending', ''],
    ]);
  });

  it('reloads so the row picks up a run started outside the card', () => {
    const loadSpy = jest.spyOn(spectator.component.dataProvider, 'load');

    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectJobs, [
      {
        id: 1, state: JobState.Failed, method: 'rsynctask.run', arguments: [1],
      } as Job,
      // A cron-scheduled run of task 2 that no row is watching.
      {
        id: 77, state: JobState.Success, method: 'rsynctask.run', arguments: [2],
      } as Job,
    ]);
    store$.refreshState();

    expect(loadSpy).toHaveBeenCalled();
  });

  it('repaints the row through the data provider when the backing job changes in the background', () => {
    const emissions: RsyncTaskUi[][] = [];
    const subscription = spectator.component.dataProvider.currentPage$.subscribe((rows) => emissions.push(rows));
    const emissionsBefore = emissions.length;

    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectJobs, [{ id: 1, state: JobState.Success } as Job]);
    store$.refreshState();

    // The status pill is presentational now, so a fresh array must be pushed through
    // the provider (an in-place mutation would leave OnPush from repainting).
    expect(emissions.length).toBeGreaterThan(emissionsBefore);
    expect(emissions.at(-1)?.[0].state).toEqual({ state: JobState.Success });
    subscription.unsubscribe();
  });

  it('shows form to edit an existing Rsync Task when Edit button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: /^Edit$/ });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      RsyncTaskFormComponent,
      {
        title: 'Edit Rsync Task',
        wide: true,
        inputs: { taskToEdit: rsyncTasks[0] },
      },
    );
  });

  it('shows form to create new Rsync Task when Add button is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      RsyncTaskFormComponent,
      {
        title: 'Add Rsync Task',
        wide: true,
        inputs: { taskToEdit: undefined },
      },
    );
  });

  it('shows confirmation dialog when Run Now button is pressed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Run job' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: 'Run Now',
      message: 'Run «asd - asdad» Rsync now?',
      hideCheckbox: true,
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('rsynctask.run', [1]);
  });

  it('deletes a Rsync Task with confirmation when Delete button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Confirmation',
      message: 'Delete Rsync Task <b>"asd - asdad"</b>?',
      call: expect.any(Function),
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.delete', [1]);
  });

  it('updates Rsync Task Enabled status once toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'rsynctask.update',
      [1, { enabled: true }, { force_path_conflicts: false }],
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

    it('shows each task as a card titled by path and host, with a badge on a disabled one', async () => {
      expect(await table.getCardCount()).toBe(2);
      expect(await table.getCardTitle(0)).toBe('/mnt/APPSasdDisabled');
      expect(await table.getCardTitle(1)).toBe('/mnt/DATAqwe');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state']);
      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.delete', [1]);
    });

    it('names the SSH connection in the title of a task that has no remote host', async () => {
      spectator.component.dataProvider.setRows([{
        ...rsyncTasks[1], remotehost: null, ssh_credentials: { id: 4, name: 'offsite' },
      } as unknown as RsyncTaskUi]);
      spectator.detectChanges();

      expect(await table.getCardTitle(0)).toBe('/mnt/DATAoffsite');
    });

    it('enables a disabled task from its menu, once even when pressed again while saving', async () => {
      const update$ = new Subject<unknown>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toEqual(['Edit', 'Run job', 'Enable', 'Delete']);
      await menu.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledWith('rsynctask.update', [1, { enabled: true }, { force_path_conflicts: false }]);

      const reopened = await openRowMenu();
      await reopened.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledTimes(1);
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(true);

      update$.error(new Error('Update failed'));
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(false);
    });

    it('disables an enabled task, which has no badge, from its menu', async () => {
      spectator.component.dataProvider.setRows([{ ...rsyncTasks[0], enabled: true }]);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('/mnt/APPSasd');

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Disable' });

      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('rsynctask.update', [1, { enabled: false }, { force_path_conflicts: false }]);
    });
  });
});
