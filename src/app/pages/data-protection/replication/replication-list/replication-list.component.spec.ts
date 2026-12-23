import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  TnButtonHarness, TnDialog, TnSelectHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { of, Subject } from 'rxjs';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { fakeDate, restoreDate } from 'app/core/testing/utils/mock-clock.utils';
import { Direction } from 'app/enums/direction.enum';
import { JobState } from 'app/enums/job-state.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { Job } from 'app/interfaces/job.interface';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { selectJobs } from 'app/modules/jobs/store/job.selectors';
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
import { WebUiQueryEntity, WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReplicationFormComponent } from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { ReplicationListComponent } from 'app/pages/data-protection/replication/replication-list/replication-list.component';
import { ReplicationRestoreDialog } from 'app/pages/data-protection/replication/replication-restore-dialog/replication-restore-dialog.component';
import { DownloadService } from 'app/services/download.service';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectSystemConfigState } from 'app/store/system-config/system-config.selectors';
import { ReplicationWizardComponent } from '../replication-wizard/replication-wizard.component';

const tasks = [{
  id: 1,
  target_dataset: 'pewl',
  recursive: false,
  compression: null,
  speed_limit: null,
  enabled: false,
  direction: Direction.Push,
  transport: TransportMode.Local,
  source_datasets: [
    'pewl',
  ],
  exclude: [],
  naming_schema: [],
  name_regex: null,
  auto: true,
  only_matching_schedule: false,
  readonly: ReadOnlyMode.Set,
  allow_from_scratch: false,
  hold_pending_snapshots: false,
  retention_policy: RetentionPolicy.Source,
  lifetime_unit: null,
  lifetime_value: null,
  large_block: true,
  embed: false,
  compressed: true,
  retries: 5,
  logging_level: null,
  name: 'pewl - pewl',
  state: {
    state: TaskState.Hold,
    datetime: {
      $date: new Date('2026-01-19T23:59:10Z').getTime(),
    },
    reason: 'Pool pewl is offline.',
  },
  properties: true,
  replicate: false,
  encryption: false,
  has_encrypted_dataset_keys: true,
  periodic_snapshot_tasks: [
    {
      id: 1,
      dataset: 'pewl',
      recursive: false,
      lifetime_value: 2,
      lifetime_unit: LifetimeUnit.Week,
      enabled: true,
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
    },
  ] as PeriodicSnapshotTask[],
  also_include_naming_schema: [],
  schedule: null,
  restrict_schedule: null,
  job: null,
}] as ReplicationTask[];

describe('ReplicationListComponent', () => {
  let spectator: Spectator<ReplicationListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;
  let restoreResizeObserver: () => void;

  const initialState = tasks[0].state;

  beforeEach(() => {
    // Run Now writes the job's state into the task it was given, which is this shared fixture.
    tasks[0].state = initialState;
    tasks[0].job = null;
    tasks[0].enabled = false;
    fakeDate(new Date('2026-01-20T00:00:00Z'));
    restoreResizeObserver = TnTableTesting.installResizeObserver();
  });

  afterEach(() => {
    restoreResizeObserver();
    restoreDate();
  });

  const createComponent = createComponentFactory({
    component: ReplicationListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
      BasicSearchComponent,
      TableDetailsRowComponent,
      TableColumnPickerComponent,
    ],
    providers: [
      mockAuth(),
      provideMockStore({
        selectors: [
          {
            selector: selectJobs,
            value: [{ id: 2, state: JobState.Success } as Job],
          },
          {
            selector: selectSystemConfigState,
            value: {},
          },
          {
            selector: selectPreferences,
            value: {},
          },
        ],
      }),
      mockApi([
        mockQuery('replication.query', tasks as unknown as WebUiQueryEntity<'replication.query'>[]),
        mockCall('replication.update', { ...tasks[0], enabled: true } as unknown as CallResponse<WebUiApiDirectory, 'replication.update'>),
        mockJob('replication.run', { state: JobState.Success }),
        mockCall('replication.delete', null),
      ]),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(true),
        })),
      }),
      mockProvider(DownloadService, {
        coreDownload: jest.fn(() => of(undefined)),
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Direction', 'Last Run', 'State', 'Enabled', 'Last Snapshot',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      ['pewl - pewl', 'PUSH', '1 min. ago', 'Hold', '', 'No snapshots sent yet'],
    ]);
  });

  it('expands the detail row when the row itself is clicked', async () => {
    expect(await table.isRowExpanded(0)).toBe(false);

    await table.clickRow(0);

    expect(await table.isRowExpanded(0)).toBe(true);
  });

  it('shows confirmation dialog when Run Now button is pressed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm');
    await table.toggleRowExpansion(0);

    const runNowButton = await loader.getHarness(TnButtonHarness.with({ label: 'Run Now' }));
    await runNowButton.click();

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      message: 'Replicate «pewl - pewl» now?',
      hideCheckbox: true,
    });

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('replication.run', [1]);
  });

  it('shows wizard when the add button is pressed', async () => {
    await table.toggleRowExpansion(0);

    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      ReplicationWizardComponent,
      {
        title: 'Replication Task Wizard',
        wide: true,
        footerless: true,
      },
    );
  });

  it('shows form to edit an existing interface when edit button is pressed', async () => {
    await table.toggleRowExpansion(0);

    const editButton = await loader.getHarness(TnButtonHarness.with({ label: 'Edit' }));
    await editButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      ReplicationFormComponent,
      {
        title: 'Edit Replication Task',
        wide: true,
        inputs: { replicationToEdit: expect.objectContaining(tasks[0]) },
      },
    );
  });

  it('deletes a task with confirmation when delete button is pressed', async () => {
    await table.toggleRowExpansion(0);

    const deleteButton = await loader.getHarness(TnButtonHarness.with({ label: 'Delete' }));
    await deleteButton.click();

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      message: 'Delete Replication Task <b>"pewl - pewl"</b>?',
      call: expect.any(Function),
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.delete', [1]);
  });

  it('shows dialog when Restore button is pressed', async () => {
    await table.toggleRowExpansion(0);

    jest.spyOn(spectator.inject(TnDialog), 'open');

    const editButton = await loader.getHarness(TnButtonHarness.with({ label: 'Restore' }));
    await editButton.click();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(ReplicationRestoreDialog, {
      data: 1,
    });
  });

  it('updates task enabled status once slide-toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(false);

    await toggle.toggle();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'replication.update',
      [1, { enabled: true }],
    );
  });

  it('disables the slide-toggle while the change is saving', async () => {
    const update$ = new Subject<CallResponse<WebUiApiDirectory, 'replication.update'>>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$);

    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    await toggle.toggle();
    expect(await toggle.isDisabled()).toBe(true);

    update$.error(new Error('Update failed'));
    expect(await toggle.isDisabled()).toBe(false);
    expect(await toggle.isChecked()).toBe(false);
  });

  // The visible `Enabled` column renders as a toggle from the template, but the picker can hide
  // it, and <ix-table-details-row> only prints text — so it falls back to plain yes/no there.
  it('renders the hidden Enabled column as text, not a toggle, in the detail row', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Enabled');
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).not.toContain('Enabled');

    await table.toggleRowExpansion(0);

    expect(spectator.query('ix-table-details-row')).toHaveText('Enabled');
    expect(await loader.getAllHarnesses(TnSlideToggleHarness)).toHaveLength(0);
  });

  // A detail row prints text, so every column whose cell formats its value in the template has to
  // say how to print it — otherwise the row shows a raw API code or an epoch number.
  it('prints the hidden State and Last Run columns the way their cells render them', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('State');
    await picker.selectOption('Last Run');
    spectator.detectChanges();

    await table.toggleRowExpansion(0);

    const detailsRow = spectator.query('ix-table-details-row');
    expect(detailsRow).toHaveText('State:Hold');
    expect(detailsRow).not.toHaveText(TaskState.Hold);
    expect(detailsRow).toHaveText('Last Run:1 min. ago');
  });

  it('checks if downloads encryption keys when button is pressed', async () => {
    await table.toggleRowExpansion(0);

    jest.spyOn(spectator.inject(TnDialog), 'open');

    const downloadKeysButtons = await loader.getHarness(TnButtonHarness.with({ label: 'Download Keys' }));
    await downloadKeysButtons.click();

    expect(spectator.inject(DownloadService).coreDownload).toHaveBeenCalledWith({
      arguments: [1],
      fileName: 'pewl - pewl_encryption_keys.json',
      method: 'pool.dataset.export_keys_for_replication',
      mimeType: 'application/json',
    });
  });

  it('titles a card by name, with its badge, when the picker hid the Name column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Name');
    expect(await table.getHeaderTexts()).not.toContain('Name');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardTitle(0)).toBe('pewl - pewlDisabled');
    await table.toggleCardDetail(0);
    expect(spectator.query('ix-table-details-row')).not.toHaveText('Name');
  });

  describe('in a narrow container', () => {
    beforeEach(() => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
    });

    it('shows each task as a card', async () => {
      expect(await table.getCardCount()).toBe(1);
      // The badge follows the name, because this task is disabled.
      expect(await table.getCardTitle(0)).toBe('pewl - pewlDisabled');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['state', 'direction', 'last-run']);
      expect(await table.getCardFieldValue(0, 'last-run')).toBe('1 min. ago');
      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);
    });

    it('shows the remaining column, the hidden columns and the row actions under Details', async () => {
      await table.toggleCardDetail(0);

      expect(await table.getCardFieldValue(0, 'last-snapshot')).toBe('No snapshots sent yet');
      expect(spectator.query('ix-table-details-row')).toHaveText('Target Datasetpewl');

      const deleteButton = await loader.getHarness(TnButtonHarness.with({ label: 'Delete' }));
      await deleteButton.click();
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.delete', [1]);
    });

    it('keeps the details open when the list replaces the task, as Run Now does', async () => {
      await table.toggleCardDetail(0);
      const runNowButton = await loader.getHarness(TnButtonHarness.with({ label: 'Run Now' }));
      await runNowButton.click();

      expect(await table.getCardFieldValue(0, 'state')).toBe('Completed');
      expect(spectator.query('ix-table-details-row')).toExist();
    });

    it('enables a disabled task from its details, once even when pressed again while saving', async () => {
      const update$ = new Subject<CallResponse<WebUiApiDirectory, 'replication.update'>>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$);

      await table.toggleCardDetail(0);
      const enableButton = await loader.getHarness(TnButtonHarness.with({ label: 'Enable' }));
      await enableButton.click();

      expect(call).toHaveBeenCalledWith('replication.update', [1, { enabled: true }]);
      expect(await enableButton.isDisabled()).toBe(true);

      update$.error(new Error('Update failed'));
      expect(await enableButton.isDisabled()).toBe(false);
    });

    it('disables an enabled task, which has no badge, from its details', async () => {
      tasks[0].enabled = true;
      spectator.component.dataProvider.load();
      spectator.detectChanges();

      expect(await table.getCardTitle(0)).toBe('pewl - pewl');

      await table.toggleCardDetail(0);
      const disableButton = await loader.getHarness(TnButtonHarness.with({ label: 'Disable' }));
      await disableButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.update', [1, { enabled: false }]);
    });
  });
});
