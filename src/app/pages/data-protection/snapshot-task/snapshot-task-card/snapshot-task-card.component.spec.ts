import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnDialog, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { fakeDate, restoreDate } from 'app/core/testing/utils/mock-clock.utils';
import { helptextSnapshotForm } from 'app/helptext/data-protection/snapshot/snapshot-form';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { SnapshotTaskCardComponent } from 'app/pages/data-protection/snapshot-task/snapshot-task-card/snapshot-task-card.component';
import { SnapshotTaskFormComponent } from 'app/pages/data-protection/snapshot-task/snapshot-task-form/snapshot-task-form.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { selectSystemConfigState } from 'app/store/system-config/system-config.selectors';

describe('SnapshotTaskCardComponent', () => {
  let spectator: Spectator<SnapshotTaskCardComponent>;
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

  const snapshotTasks = [
    {
      id: 1,
      dataset: 'APPS/test2',
      recursive: false,
      lifetime_value: 2,
      lifetime_unit: 'WEEK',
      enabled: false,
      exclude: [],
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      allow_empty: true,
      schedule: {
        minute: '0',
        hour: '0',
        dom: '*',
        month: '*',
        dow: '*',
        begin: '00:00',
        end: '23:59',
      },
      vmware_sync: false,
      state: {
        state: 'PENDING',
        datetime: {
          $date: new Date('2026-01-19T23:59:10Z').getTime(),
        },
      },
      keepfor: '2 WEEK(S)',
      cron_schedule: '0 0 * * *',
      frequency: 'At 00:00, every day',
      next_run: 'in about 6 hours',
    } as PeriodicSnapshotTask,
  ];

  const createComponent = createComponentFactory({
    component: SnapshotTaskCardComponent,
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
            selector: selectSystemConfigState,
            value: {},
          },
        ],
      }),
      mockApi([
        mockCall('pool.snapshottask.delete_will_change_retention_for', {}),
        mockQuery('pool.snapshottask.query', snapshotTasks),
        mockCall('pool.snapshottask.delete', null),
        mockCall('pool.snapshottask.update', null),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of({ confirmed: true, secondaryCheckbox: false })),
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
      mockProvider(LoaderService, {
        withLoader: jest.fn(() => (source$: unknown) => source$),
      }),
      mockProvider(ErrorHandlerService),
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
    expect(await table.getHeaderTexts()).toEqual(['Pool/Dataset', 'State', 'Enabled']);
    expect(await table.getAllRowTexts()).toEqual([
      ['APPS/test2', 'Pending', ''],
    ]);
  });

  it('shows form to edit an existing Snapshot Task when Edit button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: /^Edit$/ });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SnapshotTaskFormComponent, {
      title: 'Edit Periodic Snapshot Task',
      wide: true,
      inputs: { taskToEdit: snapshotTasks[0] },
    });
  });

  it('shows form to create new Snapshot Task when Add button is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SnapshotTaskFormComponent, {
      title: 'Add Periodic Snapshot Task',
      wide: true,
      inputs: { taskToEdit: undefined },
    });
  });

  it('deletes a Snapshot Task with confirmation when Delete button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: 'Confirmation',
      message: 'Delete Periodic Snapshot Task <b>"APPS/test2 - auto-%Y-%m-%d_%H-%M"</b>?',
      buttonText: 'Delete',
      buttonColor: 'warn',
      secondaryCheckbox: false, // No snapshots in mock
      secondaryCheckboxText: helptextSnapshotForm.keepSnapshotsLabel,
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.delete', [1, { fixate_removal_date: false }]);
    expect(spectator.inject(LoaderService).withLoader).toHaveBeenCalled();
  });

  it('updates Snapshot Task Enabled status once toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'pool.snapshottask.update',
      [1, { enabled: true }],
    );
  });

  it('reverts the Enabled toggle when the update fails', async () => {
    // A pending subject keeps the update in flight so the optimistic flip is observable
    // before the error is delivered.
    const update$ = new Subject<unknown>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockImplementationOnce(() => update$);

    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    expect(await toggle.isChecked()).toBe(false);

    await toggle.check();
    expect(await toggle.isChecked()).toBe(true);

    update$.error(new Error('update failed'));
    spectator.detectChanges();

    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    expect(await toggle.isChecked()).toBe(false);
  });

  it('subscribes to pool.snapshottask.query websocket events on init', () => {
    expect(spectator.inject(ApiService).subscribe).toHaveBeenCalledWith('pool.snapshottask.query');
  });

  it('refreshes data when pool.snapshottask.query websocket event is received', () => {
    const component = spectator.component;
    const websocketMock = spectator.inject(MockApiService);
    const loadSpy = jest.spyOn(component.dataProvider, 'load');

    // Emit a websocket event
    websocketMock.emitEvent('pool.snapshottask.query', {
      msg: 'changed',
      id: 1,
      fields: { id: 1, state: { state: 'RUNNING' } } as WebUiQueryEntity<'pool.snapshottask.query'>,
    });

    // Verify dataProvider.load() was called
    expect(loadSpy).toHaveBeenCalled();
  });

  it('refreshes data when ADDED event is received', () => {
    const component = spectator.component;
    const websocketMock = spectator.inject(MockApiService);
    const loadSpy = jest.spyOn(component.dataProvider, 'load');

    // Emit ADDED event
    websocketMock.emitEvent('pool.snapshottask.query', {
      msg: 'added',
      id: 2,
      fields: {
        id: 2,
        dataset: 'APPS/test3',
        enabled: true,
        state: { state: 'PENDING' },
      } as WebUiQueryEntity<'pool.snapshottask.query'>,
    });

    // Verify dataProvider.load() was called
    expect(loadSpy).toHaveBeenCalled();
  });

  describe('in a narrow container', () => {
    beforeEach(() => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
    });

    it('shows each task as a card, with a badge on a disabled one instead of a switch', async () => {
      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('APPS/test2auto-%Y-%m-%d_%H-%MDisabled');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state']);
      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('pool.snapshottask.delete', [1, { fixate_removal_date: false }]);
    });

    it('enables a disabled task from its menu, once even when pressed again while saving', async () => {
      const update$ = new Subject<unknown>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toEqual(['Edit', 'Enable', 'Delete']);
      await menu.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledWith('pool.snapshottask.update', [1, { enabled: true }]);

      const reopened = await openRowMenu();
      await reopened.clickItem({ label: 'Enable' });
      expect(call).toHaveBeenCalledTimes(1);
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(true);

      update$.error(new Error('Update failed'));
      expect(await reopened.isItemDisabled({ label: 'Enable' })).toBe(false);
    });

    it('disables an enabled task, which has no badge, from its menu', async () => {
      spectator.component.dataProvider.setRows([{ ...snapshotTasks[0], enabled: true }]);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('APPS/test2auto-%Y-%m-%d_%H-%M');

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Disable' });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.update', [1, { enabled: false }]);
    });
  });
});
