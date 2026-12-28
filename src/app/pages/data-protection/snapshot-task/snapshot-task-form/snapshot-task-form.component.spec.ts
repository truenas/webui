import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnCheckboxHarness, TnChipInputHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SchedulerHarness } from 'app/modules/scheduler/components/scheduler/scheduler.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { SnapshotTaskFormComponent } from 'app/pages/data-protection/snapshot-task/snapshot-task-form/snapshot-task-form.component';
import { StorageService } from 'app/services/storage.service';
import { TaskService } from 'app/services/task.service';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

describe('SnapshotTaskComponent', () => {
  const existingTask = {
    allow_empty: true,
    dataset: 'test',
    enabled: true,
    exclude: [],
    id: 1,
    lifetime_unit: LifetimeUnit.Week,
    lifetime_value: 2,
    naming_schema: 'auto-%Y-%m-%d_%H-%M',
    recursive: true,
    schedule: {
      begin: '00:00',
      dom: '*',
      dow: '*',
      end: '23:59',
      hour: '0',
      minute: '0',
      month: '*',
    },
    state: {
      state: 'PENDING',
    },
    vmware_sync: false,
  } as PeriodicSnapshotTask;

  let spectator: Spectator<SnapshotTaskFormComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;

  // A factory (not a shared array) so each TestBed gets its own `jest.fn()`s —
  // `ixFormTestingProviders()` and the service mocks must be fresh to avoid call counts
  // leaking between tests.
  const baseProviders = (): unknown[] => [
    mockAuth(),
    mockProvider(LocaleService, {
      timezone: 'America/New_York',
      getShortTimeFormat: () => 'HH:mm',
    }),
    mockApi([
      mockCall('pool.snapshottask.update_will_change_retention_for', {}),
      mockCall('pool.snapshottask.create', null),
      mockCall('pool.snapshottask.update', null),
    ]),
    mockProvider(DialogService),
    mockProvider(StorageService, {
      getDatasetNameOptions: jest.fn(() => of([
        { label: 'test', value: 'test' },
        { label: 'dev', value: 'dev' },
      ])),
    }),
    mockProvider(TaskService, {
      getTimeOptions: jest.fn(() => [
        { label: '00:00:00', value: '00:00' },
        { label: '09:15:00', value: '09:15' },
        { label: '23:59:00', value: '23:59' },
      ]),
    }),
    provideMockStore({
      selectors: [
        {
          selector: selectTimezone,
          value: 'America/New_York',
        },
      ],
    }),
    ...ixFormTestingProviders(),
  ];

  const createComponent = createComponentFactory({
    component: SnapshotTaskFormComponent,
    providers: [
      ...baseProviders(),
    ],
  });

  const labels: Record<string, string> = {
    dataset: 'Dataset',
    lifetime_value: 'Snapshot Lifetime',
    lifetime_unit: 'Unit',
    naming_schema: 'Naming Schema',
    recursive: 'Recursive',
    allow_empty: 'Allow Taking Empty Snapshots',
    enabled: 'Enabled',
  };
  const getControl = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );
  const getCheckbox = (name: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: labels[name] }),
  );
  // Exclude is the form's only chip input.
  const getChipInput = (): Promise<TnChipInputHarness> => loader.getHarness(TnChipInputHarness);
  const getScheduler = (): Promise<SchedulerHarness> => loader.getHarness(SchedulerHarness);

  describe('adds a new snapshot task', () => {
    beforeEach(() => {
      spectator = createComponent();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('adds a new snapshot task when new form is saved', async () => {
      await (await getControl('dataset')).setValue('test');
      await (await getControl('lifetime_value')).setValue('2');
      await (await getControl('lifetime_unit')).setValue(LifetimeUnit.Week);
      await (await getControl('naming_schema')).setValue('auto-%Y-%m-%d_%H-%M');
      await (await getCheckbox('recursive')).check();
      await (await getCheckbox('allow_empty')).uncheck();
      await (await getCheckbox('enabled')).check();

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
        allow_empty: false,
        dataset: 'test',
        enabled: true,
        exclude: [],
        lifetime_unit: LifetimeUnit.Week,
        lifetime_value: 2,
        naming_schema: 'auto-%Y-%m-%d_%H-%M',
        recursive: true,
        schedule: {
          dom: '*',
          dow: '*',
          hour: '0',
          minute: '0',
          month: '*',
        },
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('does not take a naming schema with a slash in it', async () => {
      await (await getControl('dataset')).setValue('test');
      await (await getControl('naming_schema')).setValue('auto/%Y');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getControl('naming_schema')).setValue('auto-%Y');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('sends Begin and End inside the schedule for an hourly task', async () => {
      await (await getControl('dataset')).setValue('test');
      await (await getScheduler()).setValue('0 * * * *');
      await (await loader.getHarness(TnFormControlHarness.with({ label: 'Begin' }))).setValue('09:15:00');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [
        expect.objectContaining({
          schedule: {
            minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '09:15', end: '23:59',
          },
        }),
      ]);
    });
  });

  describe('edits snapshot task', () => {
    beforeEach(() => {
      spectator = createComponent({ props: { taskToEdit: { ...existingTask, id: 1 } } });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing snapshot task when it is open for edit', async () => {
      expect(await (await getControl('dataset')).getValue()).toBe('test');
      expect(await (await getChipInput()).getChips()).toEqual([]);
      expect(await (await getCheckbox('recursive')).isChecked()).toBe(true);
      expect(await (await getControl('lifetime_value')).getValue()).toBe('2');
      expect(await (await getControl('lifetime_unit')).getValue()).toBe(LifetimeUnit.Week);
      expect(await (await getControl('naming_schema')).getValue()).toBe('auto-%Y-%m-%d_%H-%M');
      expect(await (await getScheduler()).getValue()).toBe('Daily At 00:00');
      expect(await (await getCheckbox('allow_empty')).isChecked()).toBe(true);
      expect(await (await getCheckbox('enabled')).isChecked()).toBe(true);
    });

    it('saves updated snapshot task when form opened for edit is saved', async () => {
      await (await getChipInput()).addChip('root');
      await (await getCheckbox('recursive')).uncheck();
      await (await getCheckbox('enabled')).uncheck();

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.update', [
        1,
        {
          allow_empty: true,
          dataset: 'test',
          lifetime_unit: LifetimeUnit.Week,
          lifetime_value: 2,
          naming_schema: 'auto-%Y-%m-%d_%H-%M',
          enabled: false,
          exclude: ['root'],
          recursive: false,
          fixate_removal_date: false,
          schedule: {
            dom: '*',
            dow: '*',
            hour: '0',
            minute: '0',
            month: '*',
          },
        },
      ]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('includes fixate_removal_date as false when no snapshots are affected', async () => {
      const apiService = spectator.inject(ApiService);

      await (await getCheckbox('allow_empty')).uncheck();

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(apiService.call).toHaveBeenCalledWith('pool.snapshottask.update', [
        1,
        expect.objectContaining({
          fixate_removal_date: false,
        }),
      ]);
    });

    it('shows retention warning when snapshots are affected', async () => {
      const mockSnapshots = ['snapshot1', 'snapshot2', 'snapshot3'];
      spectator.inject(MockApiService).mockCall(
        'pool.snapshottask.update_will_change_retention_for',
        { 'pool/dataset': mockSnapshots },
      );

      await (await getControl('lifetime_value')).setValue('5');

      // Wait for debounce and API call
      await new Promise((resolve) => {
        setTimeout(resolve, 300);
      });

      spectator.detectChanges();

      expect(spectator.query('.retention-warning .warning-text')).toHaveExactTrimmedText(
        'Warning: This change will affect the retention of 3 existing snapshots.',
      );
      expect(spectator.query('.retention-warning strong')).toHaveExactTrimmedText('3');
    });

    it('shows error message when retention check fails', async () => {
      // Mock console.error to avoid test framework warnings for expected errors
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();

      const mockError = new Error('API Error');
      spectator.inject(MockApiService).call.mockImplementation(() => {
        throw mockError;
      });

      await (await getControl('lifetime_value')).setValue('5');

      // Wait for debounce and API call
      await new Promise((resolve) => {
        setTimeout(resolve, 300);
      });

      spectator.detectChanges();

      const errorElement = spectator.query('.retention-warning.error');
      expect(errorElement).toBeTruthy();
      expect(errorElement.textContent).toContain('Unable to check if changes will affect snapshot retention');
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        '[SnapshotTaskForm] Failed to check retention changes:',
        mockError,
      );

      consoleErrorSpy.mockRestore();
    });
  });

  describe('when hosted in a side panel', () => {
    // Data
    // arrives via the `taskToEdit` input and the form closes through its `closed` output. Defined in
    // this describe so its TestBed override is scoped here and doesn't disable the SlideIn host above.
    const createPanelComponent = createComponentFactory({
      component: SnapshotTaskFormComponent,
      providers: [
        ...baseProviders(),
      ],
    });

    it('submits via submit() and emits closed on a successful save', async () => {
      const panelSpectator = createPanelComponent({
        props: { taskToEdit: { ...existingTask, id: 1 } },
      });
      panelSpectator.detectChanges();

      closedSpy = jest.fn();
      panelSpectator.component.closed.subscribe(closedSpy);

      // The container footer's Save calls submit() directly (no in-form Save button in panel mode).
      panelSpectator.component.submit();
      await panelSpectator.fixture.whenStable();

      expect(panelSpectator.inject(ApiService).call).toHaveBeenCalledWith(
        'pool.snapshottask.update',
        [1, expect.any(Object)],
      );
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });
});
