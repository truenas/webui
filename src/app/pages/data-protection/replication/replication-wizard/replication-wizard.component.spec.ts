import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnButtonHarness,
  TnCheckboxHarness,
  TnInputHarness,
  TnRadioHarness,
  TnSelectHarness,
  TnFilePickerHarness,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Direction } from 'app/enums/direction.enum';
import { JobState } from 'app/enums/job-state.enum';
import { KeychainCredentialType } from 'app/enums/keychain-credential-type.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { KeychainCredential } from 'app/interfaces/keychain-credential.interface';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { LocaleService } from 'app/modules/language/locale.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { SummaryComponent } from 'app/modules/summary/summary.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReplicationWizardComponent } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.component';
import { ReplicationWhatAndWhereComponent } from 'app/pages/data-protection/replication/replication-wizard/steps/replication-what-and-where/replication-what-and-where.component';
import { ReplicationWhenComponent } from 'app/pages/data-protection/replication/replication-wizard/steps/replication-when/replication-when.component';

const existingTask: ReplicationTask = {
  name: 'dataset',
  id: 123,
  recursive: false,
  retention_policy: RetentionPolicy.Source,
  state: {
    state: JobState.Running,
  },
  ssh_credentials: {
    attributes: {
      connect_timeout: 1,
      host: '',
      port: 1,
      private_key: 1,
      remote_host_key: '',
      username: 'root',
    },
    id: 5,
    name: 'test',
    type: KeychainCredentialType.SshCredentials,
  },
  direction: Direction.Pull,
  source_datasets: ['/tank/source'],
  name_regex: 'test-.*',
  target_dataset: '/tank/target',
  transport: TransportMode.Ssh,
  auto: true,
};

describe('ReplicationWizardComponent', () => {
  let spectator: Spectator<ReplicationWizardComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;
  let nextButton: TnButtonHarness | null;
  const createComponent = createComponentFactory({
    component: ReplicationWizardComponent,
    imports: [
      ReactiveFormsModule,
    ],
    declarations: [
      ReplicationWhatAndWhereComponent,
      ReplicationWhenComponent,
      MockComponent(SummaryComponent),
    ],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('keychaincredential.query', [
          { id: 7, name: 'root-ssh-connection', attributes: { username: 'root' } },
        ] as KeychainCredential[]),
        mockQuery('replication.query', []),
        mockCall('replication.count_eligible_manual_snapshots', { total: 0, eligible: 0 }),
        mockCall('replication.target_unmatched_snapshots', {}),
        mockQuery('pool.snapshottask.query', []),
        mockCall('pool.snapshottask.create', { id: 33 } as PeriodicSnapshotTask),
        mockCall('pool.snapshot.create', null),
        mockCall('replication.create', existingTask as unknown as CallResponse<WebUiApiDirectory, 'replication.create'>),
      ]),
      mockProvider(SnackbarService),
      mockProvider(LocaleService),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    closedSpy = jest.spyOn(spectator.component.closed, 'emit');
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await updateStepHarnesses();
  });

  async function updateStepHarnesses(): Promise<void> {
    // tn-stepper renders only the active step's content, so the single visible
    // Next button resolves straight from the document-root loader. The last step
    // has no Next button, so tolerate its absence.
    nextButton = await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Next' }));
  }

  async function goToNextStep(): Promise<void> {
    await nextButton!.click();
    await updateStepHarnesses();
  }

  function setTnInput(name: string, value: string): Promise<void> {
    return loader.getHarness(TnInputHarness.with({ selector: `[formControlName="${name}"]` }))
      .then((input) => input.setValue(value));
  }

  function selectTnOption(name: string, label: string): Promise<void> {
    return loader.getHarness(TnSelectHarness.with({ selector: `[formControlName="${name}"]` }))
      .then((select) => select.selectOption(label));
  }

  async function setTnCheckbox(name: string, value: boolean): Promise<void> {
    const checkbox = await loader.getHarness(TnCheckboxHarness.with({ selector: `[formControlName="${name}"]` }));
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  }

  // The wizard reaches `FormSidePanelContainerComponent` through
  // `as unknown as Type<SidePanelForm>`, so the compiler cannot check that it still satisfies the
  // host contract. The container's closeGuard calls `hasUnsavedChanges()` un-chained — losing the
  // method is a TypeError on close, not a build error, so pin it here.
  describe('host contract', () => {
    it('reports no unsaved changes while both steps are pristine', () => {
      expect(spectator.component.hasUnsavedChanges()).toBe(false);
    });

    it('reports unsaved changes once a step is dirty', () => {
      spectator.query(ReplicationWhatAndWhereComponent)!.form.markAsDirty();

      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });

  it('creates objects when wizard is submitted', async () => {
    await selectTnOption('source_datasets_from', 'On this System');
    await selectTnOption('target_dataset_from', 'On this System');
    await setTnCheckbox('recursive', false);
    await setTnCheckbox('custom_snapshots', true);
    await setTnInput('name_regex', '.*');
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="source_datasets"]' }))).setValue(['pool1/', 'pool2/']);
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="target_dataset"]' }))).setValue('pool3/');

    await goToNextStep();

    await (await loader.getHarness(TnRadioHarness.with({ label: 'Custom' }))).check();

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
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

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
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

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshot.create', [{
      dataset: 'pool1/',
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
    }]);

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshot.create', [{
      dataset: 'pool2/',
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      recursive: false,
    }]);

    // Not the last call: the first step's debounced live count can still land after Save.
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.create', [{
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

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Replication task created.');
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('uses custom source snapshot lifetime for periodic snapshot tasks', async () => {
    await selectTnOption('source_datasets_from', 'On this System');
    await selectTnOption('target_dataset_from', 'On this System');
    await setTnCheckbox('recursive', false);
    await setTnCheckbox('custom_snapshots', true);
    await setTnInput('name_regex', '.*');
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="source_datasets"]' }))).setValue(['pool1/']);
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="target_dataset"]' }))).setValue('pool3/');

    await goToNextStep();

    await setTnInput('source_lifetime_value', '3');
    await selectTnOption('source_lifetime_unit', 'Hours');

    await (await loader.getHarness(TnRadioHarness.with({ label: 'Custom' }))).check();

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.snapshottask.create', [{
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
    await selectTnOption('source_datasets_from', 'On this System');
    await selectTnOption('target_dataset_from', 'On this System');
    await setTnCheckbox('custom_snapshots', true);
    await setTnInput('name_regex', 'nas145356 media-.*');
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="source_datasets"]' }))).setValue(['tank/src']);
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="target_dataset"]' }))).setValue('pool3/');

    await goToNextStep();
    // Let the first step's debounced live count fire, so the only count left is the one Save makes.
    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });

    const api = spectator.inject(MockApiService);
    api.mockCall('replication.count_eligible_manual_snapshots', { total: 1, eligible: 1 });
    api.call.mockClear();
    await (await loader.getHarness(TnButtonHarness.with({ label: 'Save' }))).click();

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
    await selectTnOption('source_datasets_from', 'On a Different System');
    await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('root-ssh-connection');
    // A remote source starts with the regex field enabled as well; moving the radio away and back turns it off.
    await (await loader.getHarness(TnRadioHarness.with({ label: 'Snapshot Name Regular Expression' }))).check();
    await (await loader.getHarness(TnRadioHarness.with({ label: 'Naming Schema' }))).check();
    await setTnInput('naming_schema', spacedSchema);
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="source_datasets"]' }))).setValue(['remote/source']);
    await (await loader.getHarness(TnFilePickerHarness.with({ selector: '[formControlName="target_dataset"]' }))).setValue('pool3/');

    await goToNextStep();

    const api = spectator.inject(ApiService);
    jest.mocked(api.call).mockClear();
    await (await loader.getHarness(TnButtonHarness.with({ label: 'Save' }))).click();

    expect(api.call).toHaveBeenCalledWith('replication.count_eligible_manual_snapshots', [
      expect.objectContaining({ naming_schema: [spacedSchema] }),
    ]);
    expect(api.call).toHaveBeenCalledWith('replication.create', [
      expect.objectContaining({ direction: Direction.Pull, naming_schema: [spacedSchema] }),
    ]);
  });
});
