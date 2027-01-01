import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { MockComponent, MockPipe } from 'ng-mocks';
import { of, Subject } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CollectionChangeType } from 'app/enums/api.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { helptextSnapshotForm } from 'app/helptext/data-protection/snapshot/snapshot-form';
import { ApiEvent } from 'app/interfaces/api-message.interface';
import { PeriodicSnapshotTaskUi, PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { ScheduleDescriptionPipe } from 'app/modules/dates/pipes/schedule-description/schedule-description.pipe';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { IxTableHarness } from 'app/modules/ix-table/components/ix-table/ix-table.harness';
import {
  IxCellScheduleComponent,
} from 'app/modules/ix-table/components/ix-table-body/cells/ix-cell-schedule/ix-cell-schedule.component';
import {
  IxTableColumnsSelectorComponent,
} from 'app/modules/ix-table/components/ix-table-columns-selector/ix-table-columns-selector.component';
import {
  IxTableDetailsRowComponent,
} from 'app/modules/ix-table/components/ix-table-details-row/ix-table-details-row.component';
import { IxTableDetailsRowDirective } from 'app/modules/ix-table/directives/ix-table-details-row.directive';
import { LocaleService } from 'app/modules/language/locale.service';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { ApiService } from 'app/modules/websocket/api.service';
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
  let table: IxTableHarness;
  const event$ = new Subject<ApiEvent<PeriodicSnapshotTask>>();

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

  let tasks: PeriodicSnapshotTaskUi[];

  const slideInRef: SlideInRef<PeriodicSnapshotTaskUi | undefined, unknown> = {
    close: jest.fn(),
    requireConfirmationWhen: jest.fn(),
    getData: jest.fn((): undefined => undefined),
  };

  const createComponent = createComponentFactory({
    component: SnapshotTaskListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
      BasicSearchComponent,
      IxTableColumnsSelectorComponent,
      IxTableDetailsRowDirective,
      IxTableDetailsRowComponent,
    ],
    overrideComponents: [
      [
        IxCellScheduleComponent, {
          remove: { imports: [ScheduleDescriptionPipe] },
          add: { imports: [MockPipe(ScheduleDescriptionPipe, jest.fn(() => 'At 12:00 AM, every day'))] },
        },
      ],
    ],
    providers: [
      mockAuth(),
      mockProvider(ApiService, {
        call: jest.fn((method) => {
          if (method === 'pool.snapshottask.query') {
            return of(tasks);
          }
          if (method === 'pool.snapshottask.delete_will_change_retention_for') {
            return of({});
          }
          if (method === 'pool.snapshottask.delete') {
            return of(true);
          }
          return of(null);
        }),
        subscribe: jest.fn().mockReturnValue(event$),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of({ confirmed: true, secondaryCheckbox: false })),
      }),
      mockProvider(SlideIn, {
        open: jest.fn(() => of()),
      }),
      mockProvider(SlideInRef, slideInRef),
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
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

  beforeEach(async () => {
    tasks = snapshotTasksList;
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(IxTableHarness);
  });

  it('should show table rows', async () => {
    const expectedRows = [
      ['Pool/Dataset', 'Recursive', 'Naming Schema', 'When', 'Frequency', 'Enabled', 'State'],
      [
        'm60pool/manual-2024-02-05_11-19-clone',
        'No',
        'auto-%Y-%m-%d_%H-%M',
        'At 00:00',
        'At 12:00 AM, every day',
        'Yes',
        'Pending',
      ],
    ];

    const cells = await table.getCellTexts();
    expect(cells).toEqual(expectedRows);
  });

  it('shows form to edit an existing task when Edit button is pressed', async () => {
    await table.expandRow(0);

    const editButton = await loader.getHarness(MatButtonHarness.with({ text: 'Edit' }));
    await editButton.click();

    expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(
      SnapshotTaskFormComponent,
      {
        wide: true,
        data: snapshotTasksList[0],
      },
    );

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.query');
  });

  it('deletes a Cloud Sync with confirmation when Delete button is pressed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm');

    await table.expandRow(0);

    const deleteButton = await loader.getHarness(MatButtonHarness.with({ text: 'Delete' }));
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

    event$.next({
      collection: 'pool.snapshottask.query',
      id: snapshotTasksList[0].id,
      msg: CollectionChangeType.Changed,
      fields: { state: { state: TaskState.Finished } } as PeriodicSnapshotTask,
    });

    expect(spectator.component.dataProvider.load).toHaveBeenCalled();
  });

  it('shows the Begin and End of an hourly task in When', async () => {
    tasks = [{
      ...snapshotTasksList[0],
      schedule: {
        minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '10:00', end: '08:00',
      },
    } as PeriodicSnapshotTaskUi];
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(IxTableHarness);

    const cells = await table.getCellTexts();
    expect(cells[1][3]).toBe('From 10:00 to 08:00');
  });

  it('shows the Begin and End in When in the 12-hour format when it is preferred', async () => {
    tasks = [{
      ...snapshotTasksList[0],
      schedule: {
        minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '10:00', end: '17:30',
      },
    } as PeriodicSnapshotTaskUi];
    spectator.inject(LocaleService).getShortTimeFormat = () => 'hh:mm aa';
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(IxTableHarness);

    const cells = await table.getCellTexts();
    expect(cells[1][3]).toBe('From 10:00 AM to 05:30 PM');
  });

  it('sorts When by time of day, not by the 12-hour text', async () => {
    const daily = (id: number, hour: string, minute: string): PeriodicSnapshotTaskUi => ({
      ...snapshotTasksList[0],
      id,
      dataset: `tank/${id}`,
      schedule: {
        minute, hour, dom: '*', month: '*', dow: '*', begin: '00:00', end: '23:59',
      },
    } as PeriodicSnapshotTaskUi);
    tasks = [daily(1, '13', '15'), daily(2, '2', '0')];
    spectator.inject(LocaleService).getShortTimeFormat = () => 'hh:mm aa';
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(IxTableHarness);

    spectator.click(spectator.queryAll('th')[(await table.getHeaderTexts()).indexOf('When')]);

    const cells = await table.getCellTexts();
    expect(cells.slice(1).map((row) => row[3])).toEqual(['At 02:00 AM', 'At 01:15 PM']);
  });
});
