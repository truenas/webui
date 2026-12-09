import { HarnessLoader } from '@angular/cdk/testing';
import { Spectator } from '@ngneat/spectator/jest';
import { TnSelectHarness } from '@truenas/ui-components';
import { throwError } from 'rxjs';
import { CompressionType } from 'app/enums/compression-type.enum';
import { Direction } from 'app/enums/direction.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { JobState } from 'app/enums/job-state.enum';
import { KeychainCredentialType } from 'app/enums/keychain-credential-type.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { LoggingLevel } from 'app/enums/logging-level.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  ReplicationFormComponent,
} from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { replicationFormFieldsMap } from 'app/pages/data-protection/replication/replication-form/replication-form.model';
import {
  localNodeProvider,
  remoteNodeProvider,
  ReplicationFormTestbed,
  setReplicationValue,
  setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  SourceSectionComponent,
} from 'app/pages/data-protection/replication/replication-form/sections/source-section/source-section.component';
import {
  TargetSectionComponent,
} from 'app/pages/data-protection/replication/replication-form/sections/target-section/target-section.component';
import {
  ReplicationWizardComponent,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.component';

/** A task with every section filled in, as `replication.query` returns it. */
const existingTask = {
  id: 123,
  name: 'existing',
  direction: Direction.Push,
  transport: TransportMode.Ssh,
  ssh_credentials: {
    id: 1,
    name: 'connection 1',
    type: KeychainCredentialType.SshCredentials,
    attributes: { username: 'root' },
  },
  retries: 7,
  logging_level: LoggingLevel.Info,
  sudo: false,
  enabled: true,
  compression: CompressionType.Lz4,
  speed_limit: 1024,
  large_block: false,
  compressed: true,
  source_datasets: ['tank/source'],
  recursive: true,
  exclude: ['tank/source/child'],
  properties: true,
  replicate: false,
  properties_override: { compression: 'lz4' },
  properties_exclude: ['mountpoint'],
  periodic_snapshot_tasks: [{ id: 1 }],
  restrict_schedule: null,
  naming_schema: [],
  also_include_naming_schema: ['manual-%Y-%m-%d_%H-%M'],
  name_regex: null,
  hold_pending_snapshots: true,
  target_dataset: 'tank/target',
  readonly: ReadOnlyMode.Set,
  encryption: true,
  encryption_inherit: false,
  encryption_key_format: EncryptionKeyFormat.Hex,
  encryption_key: 'abcdef',
  encryption_key_location: '$TrueNAS',
  allow_from_scratch: true,
  retention_policy: RetentionPolicy.Custom,
  lifetime_value: 3,
  lifetime_unit: LifetimeUnit.Day,
  auto: true,
  schedule: {
    minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '08:00', end: '20:00',
  },
  only_matching_schedule: true,
  state: { state: JobState.Success },
} as unknown as ReplicationTask;

/** What saving {@link existingTask} unchanged sends. */
const existingTaskPayload: Record<string, unknown> = {
  name: 'existing',
  direction: Direction.Push,
  transport: TransportMode.Ssh,
  retries: 7,
  logging_level: LoggingLevel.Info,
  sudo: false,
  enabled: true,
  ssh_credentials: 1,
  compression: CompressionType.Lz4,
  speed_limit: 1024,
  large_block: false,
  compressed: true,
  netcat_active_side: null,
  netcat_active_side_listen_address: null,
  netcat_active_side_port_min: null,
  netcat_active_side_port_max: null,
  netcat_passive_side_connect_address: null,
  source_datasets: ['tank/source'],
  recursive: true,
  exclude: ['tank/source/child'],
  properties: true,
  replicate: false,
  properties_override: { compression: 'lz4' },
  properties_exclude: ['mountpoint'],
  periodic_snapshot_tasks: [1],
  restrict_schedule: null,
  naming_schema: [],
  also_include_naming_schema: ['manual-%Y-%m-%d_%H-%M'],
  name_regex: null,
  hold_pending_snapshots: true,
  target_dataset: 'tank/target',
  readonly: ReadOnlyMode.Set,
  encryption: true,
  encryption_inherit: false,
  encryption_key_format: EncryptionKeyFormat.Hex,
  encryption_key: 'abcdef',
  encryption_key_location: '$TrueNAS',
  allow_from_scratch: true,
  retention_policy: RetentionPolicy.Custom,
  lifetime_value: 3,
  lifetime_unit: LifetimeUnit.Day,
  auto: true,
  schedule: {
    minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '08:00', end: '20:00',
  },
  only_matching_schedule: true,
};

function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('ReplicationFormComponent', () => {
  let testbed: ReplicationFormTestbed;
  let spectator: Spectator<ReplicationFormComponent>;
  let loader: HarnessLoader;
  let closedSpy: jest.SpyInstance;

  const setUp = async (replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({ replicationToEdit });
    spectator = testbed.spectator;
    loader = testbed.loader;
    closedSpy = jest.spyOn(spectator.component.closed, 'emit');
  };

  const getControl = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getSshSelect = (): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ ancestor: 'ix-ssh-credentials-select' }),
  );
  const save = async (): Promise<void> => {
    spectator.component.submit();
    await spectator.fixture.whenStable();
  };
  const settle = async (): Promise<void> => {
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };

  describe('creating a task', () => {
    beforeEach(async () => {
      await setUp();
    });

    it('offers to switch back to the wizard', () => {
      const switchAction = spectator.component.footerActions.find((action) => action.testId === 'switch-to-wizard');
      switchAction!.onClick();

      expect(spectator.inject(FormSidePanelService).swap).toHaveBeenCalledWith(
        ReplicationWizardComponent,
        expect.objectContaining({ wide: true, footerless: true }),
      );
    });

    it('creates a replication task from every section', async () => {
      await (await getControl('Name')).setValue('new task');
      await (await getSshSelect()).selectOption('connection 2');
      await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/source']);
      await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');
      expect(spectator.component.canSubmit()).toBe(true);

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.create', [{
        name: 'new task',
        direction: Direction.Push,
        transport: TransportMode.Ssh,
        retries: 5,
        logging_level: null,
        sudo: false,
        enabled: true,
        ssh_credentials: 2,
        compression: null,
        speed_limit: null,
        large_block: true,
        compressed: true,
        netcat_active_side: null,
        netcat_active_side_listen_address: null,
        netcat_active_side_port_min: null,
        netcat_active_side_port_max: null,
        netcat_passive_side_connect_address: null,
        source_datasets: ['tank/source'],
        recursive: false,
        exclude: [],
        properties: true,
        replicate: false,
        properties_override: {},
        properties_exclude: [],
        periodic_snapshot_tasks: [],
        restrict_schedule: null,
        naming_schema: [],
        also_include_naming_schema: [],
        name_regex: null,
        hold_pending_snapshots: false,
        target_dataset: 'tank/target',
        readonly: ReadOnlyMode.Require,
        encryption: false,
        allow_from_scratch: false,
        retention_policy: RetentionPolicy.None,
        lifetime_value: null,
        lifetime_unit: null,
        auto: true,
        schedule: null,
        only_matching_schedule: false,
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Replication task created.');
    });

    it('keeps Save disabled until every section is valid', async () => {
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getControl('Name')).setValue('new task');
      await (await getSshSelect()).selectOption('connection 1');
      await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/source']);
      expect(spectator.component.canSubmit()).toBe(false);

      await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('rolls an edit in any section up into the unsaved-changes guard', async () => {
      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      await (await getControl('Number of retries for failed replications')).setValue('2');

      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });

    it('sends validation errors from the API to the fields in their sections', async () => {
      const error = new Error('validation');
      jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(throwError(() => error));
      const errors = spectator.debugElement.injector.get(SignalFormErrors);
      jest.spyOn(errors, 'handleValidationErrors');

      await (await getControl('Name')).setValue('new task');
      await (await getSshSelect()).selectOption('connection 1');
      await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/source']);
      await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');
      await save();

      expect(errors.handleValidationErrors).toHaveBeenCalledWith(error, replicationFormFieldsMap);
      expect(replicationFormFieldsMap).toMatchObject({
        name: 'general.name',
        ssh_credentials: 'transport.ssh_credentials',
        source_datasets: 'source.source_datasets',
        target_dataset: 'target.target_dataset',
        schedule: 'schedule.schedule',
      });
      expect(closedSpy).not.toHaveBeenCalled();
    });

    it('counts the snapshots a push would replicate', async () => {
      await (await getSshSelect()).selectOption('connection 1');
      await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/source']);
      await setReplicationValue(testbed, 'source', 'also_include_naming_schema', ['%Y%m%d%H%M']);
      await settle();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'replication.count_eligible_manual_snapshots',
        [{
          datasets: ['tank/source'],
          naming_schema: ['%Y%m%d%H%M'],
          ssh_credentials: 1,
          transport: TransportMode.Ssh,
        }],
      );
      expect(spectator.query('.eligible-snapshots')).toHaveText(
        '3 of 5 existing snapshots of dataset tank/source would be replicated with this task.',
      );
    });

    it('opens the sudo dialog once, for an SSH connection that does not log in as root', async () => {
      const dialog = spectator.inject(DialogService);

      await (await getSshSelect()).selectOption('connection 1');
      expect(dialog.confirm).not.toHaveBeenCalled();

      await (await getSshSelect()).selectOption('non-root-ssh-connection');
      expect(dialog.confirm).toHaveBeenCalledWith({
        buttonText: 'Use Sudo For ZFS Commands',
        hideCheckbox: true,
        message: helptextReplicationWizard.sudoWarning,
        title: 'Sudo Enabled',
      });
      expect(testbed.model().general.sudo).toBe(true);

      await (await getSshSelect()).selectOption('connection 2');
      await (await getSshSelect()).selectOption('non-root-ssh-connection');
      expect(dialog.confirm).toHaveBeenCalledTimes(1);
    });

    it('clears the destination when another SSH connection is picked', async () => {
      await (await getSshSelect()).selectOption('connection 1');
      await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');

      await (await getSshSelect()).selectOption('connection 2');

      expect(testbed.model().target.target_dataset).toBeNull();
    });
  });

  describe('explorers', () => {
    beforeEach(async () => {
      await setUp();
      await setReplicationValue(testbed, 'transport', 'ssh_credentials', 1);
    });

    const providers = (): [unknown, unknown] => [
      spectator.query(SourceSectionComponent)!.nodeProvider(),
      spectator.query(TargetSectionComponent)!.nodeProvider(),
    ];

    it('push: from this system to the other end of the connection', () => {
      expect(providers()).toEqual([localNodeProvider, remoteNodeProvider]);
    });

    it('pull: from the other end of the connection to this system', async () => {
      await setReplicationValue(testbed, 'general', 'direction', Direction.Pull);

      expect(providers()).toEqual([remoteNodeProvider, localNodeProvider]);
    });

    it('local: this system on both sides, whichever the direction', async () => {
      await setReplicationValue(testbed, 'general', 'transport', TransportMode.Local);
      expect(providers()).toEqual([localNodeProvider, localNodeProvider]);

      await setReplicationValue(testbed, 'general', 'direction', Direction.Pull);
      expect(providers()).toEqual([localNodeProvider, localNodeProvider]);
    });
  });

  describe('editing a task', () => {
    it('saves an unchanged task as it was loaded', async () => {
      await setUp(existingTask);
      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.update', [123, existingTaskPayload]);
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Replication task saved.');
    });

    it('loads a frozen record, as one from the store is', async () => {
      await setUp(deepFreeze(structuredClone(existingTask)));
      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('replication.update', [123, existingTaskPayload]);
    });

    it('counts the eligible snapshots once for the loaded task', async () => {
      await setUp(existingTask);
      await settle();

      const calls = (spectator.inject(ApiService).call as jest.Mock).mock.calls
        .filter(([method]) => method === 'replication.count_eligible_manual_snapshots');
      expect(calls).toEqual([['replication.count_eligible_manual_snapshots', [{
        datasets: ['tank/source'],
        naming_schema: ['manual-%Y-%m-%d_%H-%M'],
        ssh_credentials: 1,
        transport: TransportMode.Ssh,
      }]]]);
    });

    it('keeps the loaded connection, destination and source edits when Transport changes', async () => {
      await setUp({
        ...existingTask,
        ssh_credentials: { id: 123, attributes: { username: 'user1' } },
      } as ReplicationTask);
      await setReplicationValue(testbed, 'source', 'recursive', false);

      await (await getControl('Transport')).setValue('SSH+NETCAT');

      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
      expect(testbed.model().transport.ssh_credentials).toBe(123);
      expect(testbed.model().target.target_dataset).toBe('tank/target');
      expect(testbed.model().source.recursive).toBe(false);
    });
  });
});
