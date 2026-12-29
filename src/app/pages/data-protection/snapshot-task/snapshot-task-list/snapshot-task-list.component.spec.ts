import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider, SpectatorFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnChipHarness, TnSelectHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { MockComponent, MockPipe } from 'ng-mocks';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { helptextSnapshotForm } from 'app/helptext/data-protection/snapshot/snapshot-form';
import { PeriodicSnapshotTaskUi } from 'app/interfaces/periodic-snapshot-task.interface';
import { ScheduleDescriptionPipe } from 'app/modules/dates/pipes/schedule-description/schedule-description.pipe';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { LocaleService } from 'app/modules/language/locale.service';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import {
  TableColumnPickerComponent,
} from 'app/modules/tn-table/components/table-column-picker/table-column-picker.component';
import {
  TableDetailsRowComponent,
} from 'app/modules/tn-table/components/table-details-row/table-details-row.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  SnapshotTaskFormComponent,
} from 'app/pages/data-protection/snapshot-task/snapshot-task-form/snapshot-task-form.component';
import {
  SnapshotTaskListComponent,
} from 'app/pages/data-protection/snapshot-task/snapshot-task-list/snapshot-task-list.component';
import { TaskService } from 'app/services/task.service';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

describe('SnapshotTaskListComponent', () => {
  let spectator: Spectator<SnapshotTaskListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;
  let restoreResizeObserver: () => void;

  beforeEach(() => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
  });

  afterEach(() => restoreResizeObserver());

  const snapshotTasksList = [
    {
      id: 1,
      dataset: 'm60pool/manual-2024-02-05_11-19-clone',
      recursive: false,
      lifetime_value: 155,
      lifetime_unit: LifetimeUnit.Week,
      enabled: true,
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
        state: TaskState.Pending,
      },
    } as PeriodicSnapshotTaskUi,
  ];

  type Factory = SpectatorFactory<SnapshotTaskListComponent>;
  const createFactory = (tasks: PeriodicSnapshotTaskUi[]): Factory => createComponentFactory({
    component: SnapshotTaskListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
      BasicSearchComponent,
      TableColumnPickerComponent,
      TableDetailsRowComponent,
    ],
    overrideComponents: [
      [
        SnapshotTaskListComponent, {
          // Both arms: the template pipes `schedule` through it, and the column model calls the
          // provided instance so a detail row prints a description instead of `[object Object]`.
          remove: { imports: [ScheduleDescriptionPipe], providers: [ScheduleDescriptionPipe] },
          add: {
            imports: [MockPipe(ScheduleDescriptionPipe, jest.fn(() => 'At 12:00 AM, every day'))],
            providers: [mockProvider(ScheduleDescriptionPipe, { transform: () => 'At 12:00 AM, every day' })],
          },
        },
      ],
    ],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery(
          'pool.snapshottask.query',
          tasks as unknown as WebUiQueryEntity<'pool.snapshottask.query'>[],
        ),
        mockCall('pool.snapshottask.delete', true),
        mockCall('pool.snapshottask.delete_will_change_retention_for', {}),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of({ confirmed: true, secondaryCheckbox: false })),
      }),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockProvider(Location),
      mockProvider(TaskService, {
        getTaskNextRun: jest.fn(() => 'in about 10 hours'),
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectPreferences,
            value: {},
          },
        ],
      }),
    ],
  });

  describe('opened for every dataset', () => {
    const createComponent = createFactory(snapshotTasksList);

    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('should show table rows', async () => {
      expect(await table.getHeaderTexts()).toEqual([
        'Pool/Dataset', 'Recursive', 'Naming Schema', 'When', 'Frequency', 'Enabled', 'State',
      ]);
      expect(await table.getAllRowTexts()).toEqual([
        [
          'm60pool/manual-2024-02-05_11-19-clone',
          'No',
          'auto-%Y-%m-%d_%H-%M',
          'At 00:00',
          'At 12:00 AM, every day',
          'Yes',
          'Pending',
        ],
      ]);
    });

    it('expands the detail row when the row itself is clicked', async () => {
      expect(await table.isRowExpanded(0)).toBe(false);

      await table.clickRow(0);

      expect(await table.isRowExpanded(0)).toBe(true);
    });

    // A detail row prints text, so every column whose cell formats its value in the template has to
    // say how to print it — otherwise Frequency reads `[object Object]` and State reads `PENDING`.
    it('prints the hidden Frequency and State columns the way their cells render them', async () => {
      const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
      await picker.open();
      await picker.selectOption('Frequency');
      await picker.selectOption('State');
      spectator.detectChanges();

      await table.toggleRowExpansion(0);

      const detailsRow = spectator.query('ix-table-details-row');
      expect(detailsRow).toHaveText('Frequency:At 12:00 AM, every day');
      expect(detailsRow).toHaveText('State:Pending');
    });

    it('shows form to edit an existing task when Edit button is pressed', async () => {
      await table.toggleRowExpansion(0);

      const editButton = await loader.getHarness(TnButtonHarness.with({ label: 'Edit' }));
      await editButton.click();

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
        SnapshotTaskFormComponent,
        {
          title: 'Edit Periodic Snapshot Task',
          wide: true,
          inputs: { taskToEdit: snapshotTasksList[0] },
        },
      );

      expect(spectator.inject(ApiService).query).toHaveBeenCalledWith('pool.snapshottask.query');
    });

    it('deletes a Cloud Sync with confirmation when Delete button is pressed', async () => {
      jest.spyOn(spectator.inject(DialogService), 'confirm');

      await table.toggleRowExpansion(0);

      const deleteButton = await loader.getHarness(TnButtonHarness.with({ label: 'Delete' }));
      await deleteButton.click();

      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
        title: 'Confirmation',
        message: 'Delete Periodic Snapshot Task <b>"m60pool/manual-2024-02-05_11-19-clone - auto-%Y-%m-%d_%H-%M"</b>?',
        buttonColor: 'warn',
        buttonText: 'Delete',
        secondaryCheckbox: false,
        secondaryCheckboxText: helptextSnapshotForm.keepSnapshotsLabel,
      });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.delete', [1, { fixate_removal_date: false }]);
    });

    it('reloads the data provider when an event is received from pool.snapshottask.query', () => {
      const api = spectator.inject(ApiService);
      expect(api.subscribe).toHaveBeenCalledWith('pool.snapshottask.query');

      jest.spyOn(spectator.component.dataProvider, 'load');

      spectator.inject(MockApiService).emitEvent('pool.snapshottask.query', {
        msg: 'changed',
        id: snapshotTasksList[0].id,
        fields: { state: { state: TaskState.Finished } } as WebUiQueryEntity<'pool.snapshottask.query'>,
      });

      expect(spectator.component.dataProvider.load).toHaveBeenCalled();
    });
  });

  describe('in a narrow container', () => {
    // Two tasks on one dataset, which only their naming schemas tell apart.
    const narrowTasks = [
      { ...snapshotTasksList[0], dataset: 'tank/a', naming_schema: 'hourly-%H' },
      {
        ...snapshotTasksList[0], id: 2, dataset: 'tank/a', naming_schema: 'nightly-%H', enabled: false,
      },
    ];
    const createComponent = createFactory(narrowTasks);

    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    function narrow(): void {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
    }

    it('shows each task as a card titled by its dataset and naming schema', async () => {
      narrow();

      expect(await table.getCardCount()).toBe(2);
      expect(await table.getCardTitle(0)).toBe('tank/ahourly-%H');
      expect(await table.getCardTitle(1)).toBe('tank/anightly-%H');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state', 'frequency', 'enabled']);
      expect(await table.getCardFieldValue(0, 'frequency')).toBe('At 12:00 AM, every day');
      expect(await table.getCardFieldValue(1, 'enabled')).toBe('No');
    });

    it('shows the remaining columns, the hidden columns and the row actions under Details', async () => {
      narrow();
      await table.toggleCardDetail(0);

      expect(await table.getCardFieldValue(0, 'when')).toBe('At 00:00');
      const details = spectator.query('ix-table-details-row');
      expect(details).toHaveText('Keep snapshot for155 week(s)');
      expect(details).toHaveText('Last RunN/A');

      const deleteButton = await loader.getHarness(TnButtonHarness.with({ label: 'Delete' }));
      await deleteButton.click();
      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('pool.snapshottask.delete', [1, { fixate_removal_date: false }]);
    });

    it('keeps the details open when the list reloads', async () => {
      narrow();
      await table.toggleCardDetail(0);

      // Fresh rows with another state, so the test can tell that the reload has landed.
      spectator.inject(MockApiService).mockQuery(
        'pool.snapshottask.query',
        narrowTasks.map((task) => ({
          ...task, state: { state: TaskState.Finished },
        })) as unknown as WebUiQueryEntity<'pool.snapshottask.query'>[],
      );
      spectator.component.dataProvider.load();
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      expect(await table.getCardFieldValue(0, 'state')).toBe('Completed');
      expect(spectator.query('ix-table-details-row')).toExist();
    });

    it('keeps the title when the picker hid its columns, without repeating them under Details', async () => {
      const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
      await picker.open();
      await picker.selectOption('Pool/Dataset');
      await picker.selectOption('Naming Schema');
      expect(await table.getHeaderTexts()).not.toContain('Pool/Dataset');

      narrow();

      expect(await table.getCardTitle(0)).toBe('tank/ahourly-%H');
      await table.toggleCardDetail(0);
      const details = spectator.query('ix-table-details-row');
      expect(details).not.toHaveText('Pool/Dataset');
      expect(details).not.toHaveText('Naming Schema');
    });
  });

  describe('with an hourly task', () => {
    const hourlyTask = {
      ...snapshotTasksList[0],
      schedule: {
        minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '10:00', end: '08:00',
      },
    } as PeriodicSnapshotTaskUi;

    const createComponent = createFactory([hourlyTask]);

    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('shows the Begin and End of the task in When', async () => {
      expect(await table.getCellText(0, 'when')).toBe('From 10:00 to 08:00');
    });
  });

  describe('with an hourly task and the 12-hour time format preferred', () => {
    const createComponent = createFactory([{
      ...snapshotTasksList[0],
      schedule: {
        minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '10:00', end: '17:30',
      },
    } as PeriodicSnapshotTaskUi]);

    it('shows the Begin and End of the task in When in the 12-hour format', async () => {
      spectator = createComponent({
        providers: [mockProvider(LocaleService, { getShortTimeFormat: () => 'hh:mm aa' })],
      });
      table = await TestbedHarnessEnvironment.loader(spectator.fixture).getHarness(TnTableHarness);

      expect(await table.getCellText(0, 'when')).toBe('From 10:00 AM to 05:30 PM');
    });
  });

  describe('sorting When with the 12-hour time format preferred', () => {
    const daily = (id: number, hour: string, minute: string): PeriodicSnapshotTaskUi => ({
      ...snapshotTasksList[0],
      id,
      schedule: {
        minute, hour, dom: '*', month: '*', dow: '*', begin: '00:00', end: '23:59',
      },
    } as PeriodicSnapshotTaskUi);
    const createComponent = createFactory([daily(1, '13', '15'), daily(2, '2', '0')]);

    it('orders tasks by time of day, not by the 12-hour text', async () => {
      spectator = createComponent({
        providers: [mockProvider(LocaleService, { getShortTimeFormat: () => 'hh:mm aa' })],
      });
      table = await TestbedHarnessEnvironment.loader(spectator.fixture).getHarness(TnTableHarness);

      await table.clickSortHeader('when');

      expect((await table.getAllRowTexts()).map((row) => row[3])).toEqual(['At 02:00 AM', 'At 01:15 PM']);
    });
  });

  describe('opened for a dataset', () => {
    // The route names `tank/a`. Its child is in scope; a sibling whose name starts with it is
    // not, and neither is a task elsewhere whose naming schema holds it.
    const scopedTasks = [
      { ...snapshotTasksList[0], id: 11, dataset: 'tank/a' },
      { ...snapshotTasksList[0], id: 12, dataset: 'tank/a/child' },
      { ...snapshotTasksList[0], id: 13, dataset: 'tank/ab' },
      {
        ...snapshotTasksList[0], id: 14, dataset: 'tank/other', naming_schema: 'tank/a-%Y-%m-%d_%H-%M',
      },
    ] as PeriodicSnapshotTaskUi[];

    async function shownDatasets(): Promise<string[]> {
      const rows = await table.getAllRowTexts();
      return rows.map((row) => row[0]).sort((a, b) => a.localeCompare(b));
    }

    const createComponent = createFactory(scopedTasks);

    beforeEach(async () => {
      spectator = createComponent({
        providers: [
          { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'tank/a' } } } },
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('starts with an empty search box', () => {
      expect(spectator.query(BasicSearchComponent)?.query()).toBe('');
    });

    it('shows the dataset and its children, never a task matched only by its naming schema', async () => {
      expect(await shownDatasets()).toEqual(['tank/a', 'tank/a/child']);
    });

    it('shows only the dataset itself once Include child datasets is off', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ label: 'Include child datasets' }));
      await toggle.toggle();
      spectator.detectChanges();

      expect(await shownDatasets()).toEqual(['tank/a']);
    });

    it('lists every task, and drops the dataset from the URL, once the scope chip is cleared', async () => {
      const chip = await loader.getHarness(TnChipHarness.with({ label: 'tank/a' }));
      await chip.close();
      spectator.detectChanges();

      expect(await shownDatasets()).toEqual(['tank/a', 'tank/a/child', 'tank/ab', 'tank/other']);
      expect(spectator.inject(Location).replaceState).toHaveBeenCalledWith('/data-protection/snapshot');
    });
  });
});
