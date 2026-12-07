import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { Direction } from 'app/enums/direction.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  ReplicationWizardTestbed, setupReplicationWizard,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.testing';

describe('ReplicationWizardComponent', () => {
  let testbed: ReplicationWizardTestbed;
  let closedSpy: jest.SpyInstance;

  beforeEach(async () => {
    testbed = await setupReplicationWizard();
    closedSpy = jest.spyOn(testbed.spectator.component.closed, 'emit');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  async function goToNextStep(): Promise<void> {
    await (await testbed.button('Next')).click();
  }

  async function setTnInput(label: string, value: string): Promise<void> {
    await (await testbed.control(label)).setValue(value);
  }

  async function selectTnOption(label: string, option: string): Promise<void> {
    await (await testbed.control(label)).setValue(option);
  }

  async function setTnCheckbox(label: string, value: boolean): Promise<void> {
    const checkbox = await testbed.checkbox(label);
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  }

  async function save(): Promise<void> {
    await (await testbed.button('Save')).click();
  }

  // The wizard reaches `FormSidePanelContainerComponent` through
  // `as unknown as Type<SidePanelForm>`, so the compiler cannot check that it still satisfies the
  // host contract. The container's closeGuard calls `hasUnsavedChanges()` un-chained — losing the
  // method is a TypeError on close, not a build error, so pin it here.
  describe('host contract', () => {
    it('reports no unsaved changes while both steps are pristine', () => {
      expect(testbed.spectator.component.hasUnsavedChanges()).toBe(false);
    });

    it('reports unsaved changes once a step is edited', async () => {
      await setTnInput('Task Name', 'new task');

      expect(testbed.spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });

  it('creates objects when wizard is submitted', async () => {
    await selectTnOption('Source Location', 'On this System');
    await selectTnOption('Destination Location', 'On this System');
    await setTnCheckbox('Recursive', false);
    await setTnCheckbox('Replicate Custom Snapshots', true);
    await setTnInput('Snapshot Name Regular Expression', '.*');
    await (await testbed.explorer('Source')).setValue(['pool1/', 'pool2/']);
    await (await testbed.explorer('Destination')).setValue('pool3/');

    await goToNextStep();

    await (await testbed.radio('Custom')).check();

    await save();

    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
      dataset: 'pool1/',
      enabled: true,
      lifetime_unit: LifetimeUnit.Week,
      lifetime_value: 2,
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
      schedule: {
        dom: '*', dow: '*', hour: '0', minute: '0', month: '*',
      },
    }]);

    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
      dataset: 'pool2/',
      enabled: true,
      lifetime_unit: LifetimeUnit.Week,
      lifetime_value: 2,
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
      schedule: {
        dom: '*', dow: '*', hour: '0', minute: '0', month: '*',
      },
    }]);

    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshot.create', [{
      dataset: 'pool1/',
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
    }]);

    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshot.create', [{
      dataset: 'pool2/',
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
    }]);

    // Not the last call: the first step's debounced live count can still land after Save.
    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.create', [{
      auto: true,
      direction: Direction.Push,
      encryption: false,
      lifetime_unit: LifetimeUnit.Week,
      lifetime_value: 2,
      name: 'pool1/,pool2/ - pool3/',
      name_regex: '.*',
      periodic_snapshot_tasks: [33, 33],
      readonly: ReadOnlyMode.Set,
      recursive: false,
      retention_policy: RetentionPolicy.Custom,
      source_datasets: ['pool1/', 'pool2/'],
      ssh_credentials: undefined,
      sudo: undefined,
      target_dataset: 'pool3/',
      transport: TransportMode.Local,
    }]);

    expect(testbed.spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Replication task created.');
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('uses custom source snapshot lifetime for periodic snapshot tasks', async () => {
    await selectTnOption('Source Location', 'On this System');
    await selectTnOption('Destination Location', 'On this System');
    await setTnCheckbox('Recursive', false);
    await setTnCheckbox('Replicate Custom Snapshots', true);
    await setTnInput('Snapshot Name Regular Expression', '.*');
    await (await testbed.explorer('Source')).setValue(['pool1/']);
    await (await testbed.explorer('Destination')).setValue('pool3/');

    await goToNextStep();

    await setTnInput('Source Snapshot Lifetime', '3');
    await selectTnOption('Unit', 'Hours');

    await (await testbed.radio('Custom')).check();

    await save();

    expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
      dataset: 'pool1/',
      enabled: true,
      lifetime_unit: LifetimeUnit.Hour,
      lifetime_value: 3,
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
      schedule: {
        dom: '*', dow: '*', hour: '0', minute: '0', month: '*',
      },
    }]);
  });

  it('counts a local source by its name regex on Save and creates no snapshot when some match', async () => {
    await selectTnOption('Source Location', 'On this System');
    await selectTnOption('Destination Location', 'On this System');
    await setTnCheckbox('Replicate Custom Snapshots', true);
    await setTnInput('Snapshot Name Regular Expression', 'nas145356 media-.*');
    await (await testbed.explorer('Source')).setValue(['tank/src']);
    await (await testbed.explorer('Destination')).setValue('pool3/');

    await goToNextStep();
    // Let the first step's debounced live count fire, so the only count left is the one Save makes.
    await testbed.settleCount();

    const api = testbed.spectator.inject(MockApiService);
    api.mockCall('replication.count_eligible_manual_snapshots', { total: 1, eligible: 1 });
    api.call.mockClear();
    await save();

    expect(api.call).toHaveBeenCalledWith('replication.count_eligible_manual_snapshots', [{
      datasets: ['tank/src'],
      transport: TransportMode.Local,
      ssh_credentials: null,
      name_regex: 'nas145356 media-.*',
    }]);
    expect(api.call).not.toHaveBeenCalledWith('pool.snapshot.create', expect.anything());
    expect(api.call).toHaveBeenCalledWith('replication.create', [
      expect.objectContaining({ direction: Direction.Push, name_regex: 'nas145356 media-.*' }),
    ]);
  });

  it('sends a naming schema with a space unsplit when a pull task is submitted', async () => {
    const spacedSchema = 'media weekly-%Y-%m-%d_%H-%M';
    await selectTnOption('Source Location', 'On a Different System');
    await (await testbed.sshConnection()).selectOption('root-ssh-connection');
    // Moving the radio away and back leaves the schema field, not the regex one, applying.
    await (await testbed.radio('Snapshot Name Regular Expression')).check();
    await (await testbed.radio('Naming Schema')).check();
    await setTnInput('Naming Schema', spacedSchema);
    await (await testbed.explorer('Source')).setValue(['remote/source']);
    await (await testbed.explorer('Destination')).setValue('pool3/');

    await goToNextStep();

    const api = testbed.spectator.inject(ApiService);
    jest.mocked(api.call).mockClear();
    await save();

    expect(api.call).toHaveBeenCalledWith('replication.count_eligible_manual_snapshots', [
      expect.objectContaining({ naming_schema: [spacedSchema] }),
    ]);
    expect(api.call).toHaveBeenCalledWith('replication.create', [
      expect.objectContaining({ direction: Direction.Pull, naming_schema: [spacedSchema] }),
    ]);
  });
});
