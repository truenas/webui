import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { DatasetSource } from 'app/enums/dataset.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixManualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { ReplicationFormComponent } from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { WhatAndWhereModel } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';
import {
  ReplicationWizardTestbed, setupReplicationWizard,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.testing';
import {
  ReplicationWhatAndWhereComponent,
} from 'app/pages/data-protection/replication/replication-wizard/steps/replication-what-and-where/replication-what-and-where.component';

describe('ReplicationWhatAndWhereComponent', () => {
  let testbed: ReplicationWizardTestbed;

  /** What the step sends: its values, leaving out the fields that do not apply. */
  const payload = (): Partial<WhatAndWhereModel> => activeValue(testbed.tree().whatAndWhere);
  const field = <K extends keyof WhatAndWhereModel>(name: K): ReturnType<ReplicationWizardTestbed['tree']>['whatAndWhere'][K] => {
    return testbed.tree().whatAndWhere[name];
  };
  const isEnabled = (name: keyof WhatAndWhereModel): boolean => !field(name)().disabled();
  const setCheckbox = async (label: string, value: boolean): Promise<void> => {
    const checkbox = await testbed.checkbox(label);
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  };
  const setRadio = async (label: string): Promise<void> => {
    await (await testbed.radio(label)).check();
  };
  const pickRemoteSource = async (): Promise<void> => {
    await (await testbed.control('Source Location')).setValue('On a Different System');
    await (await testbed.sshConnection()).selectOption('non-root-ssh-connection');
  };
  const isNextDisabled = async (): Promise<boolean> => (await testbed.button('Next')).isDisabled();

  beforeEach(async () => {
    testbed = await setupReplicationWizard();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('a local source with custom snapshots, to a local encrypted destination', () => {
    beforeEach(async () => {
      await (await testbed.control('Source Location')).setValue('On this System');
      await (await testbed.control('Destination Location')).setValue('On this System');
      await setCheckbox('Recursive', true);
      await setCheckbox('Replicate Custom Snapshots', true);
      await setCheckbox('Encryption', true);
      await (await testbed.explorer('Source')).setValue(['pool1/', 'pool2/']);
      await (await testbed.explorer('Destination')).setValue('pool3/');
      await (await testbed.control('Encryption Key Format')).setValue('HEX');
    });

    it('generates payload which will inherit dataset encryption from its parent dataset', async () => {
      await setCheckbox('Inherit Encryption', true);
      await (await testbed.control('Snapshot Name Regular Expression')).setValue('.*');

      expect(payload()).toEqual({
        exist_replication: null,
        source_datasets_from: DatasetSource.Local,
        target_dataset_from: DatasetSource.Local,
        source_datasets: ['pool1/', 'pool2/'],
        target_dataset: 'pool3/',
        custom_snapshots: true,
        recursive: true,
        name_regex: '.*',
        encryption: true,
        encryption_inherit: true,
        name: 'pool1/,pool2/ - pool3/',
      });
    });

    it('sends only the fields that apply', () => {
      expect(payload()).toEqual({
        exist_replication: null,
        source_datasets_from: DatasetSource.Local,
        target_dataset_from: DatasetSource.Local,
        source_datasets: ['pool1/', 'pool2/'],
        target_dataset: 'pool3/',
        custom_snapshots: true,
        recursive: true,
        name_regex: '',
        encryption: true,
        encryption_inherit: false,
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key_generate: true,
        encryption_key_location_truenasdb: true,
        name: 'pool1/,pool2/ - pool3/',
      });
    });

    it('returns summary when getSummary() is called', () => {
      expect(testbed.spectator.query(ReplicationWhatAndWhereComponent)!.getSummary()).toEqual([
        { label: 'Source', value: 'pool1/,pool2/' },
        { label: 'Destination', value: 'pool3/' },
      ]);
    });

    it('shows the key fields for the format picked, and the key location once it is not the database', async () => {
      await setCheckbox('Generate Encryption Key', false);
      expect(isEnabled('encryption_key_hex')).toBe(true);

      await (await testbed.control('Encryption Key Format')).setValue('PASSPHRASE');
      expect(isEnabled('encryption_key_generate')).toBe(false);
      expect(isEnabled('encryption_key_hex')).toBe(false);
      expect(isEnabled('encryption_key_passphrase')).toBe(true);
      // Picking Passphrase ticks Generate again, ready for a switch back to HEX.
      expect(testbed.model().whatAndWhere.encryption_key_generate).toBe(true);

      expect(isEnabled('encryption_key_location')).toBe(false);
      await setCheckbox('Store Encryption key in Sending TrueNAS database', false);
      expect(isEnabled('encryption_key_location')).toBe(true);
    });

    it('when an existing name is entered, the "Next" button is disabled', async () => {
      await (await testbed.control('Task Name')).setValue('task1');
      expect(await isNextDisabled()).toBe(true);
      expect(field('name')().errors()).toEqual([
        expect.objectContaining({ kind: 'forbidden', message: 'The name "task1" is already in use.' }),
      ]);

      await (await testbed.control('Task Name')).setValue('task3');
      await (await testbed.control('Snapshot Name Regular Expression')).setValue('.*');
      expect(await isNextDisabled()).toBe(false);
    });

    it('counts by the name regex, not the default naming schema', async () => {
      const api = testbed.spectator.inject(MockApiService);
      api.call.mockClear();

      await (await testbed.control('Snapshot Name Regular Expression')).setValue('nas145356 media-.*');
      await testbed.settleCount();

      expect(api.call).toHaveBeenLastCalledWith('replication.count_eligible_manual_snapshots', [{
        datasets: ['pool1/', 'pool2/'],
        transport: TransportMode.Local,
        ssh_credentials: null,
        name_regex: 'nas145356 media-.*',
      }]);
    });

    it('names the task after its datasets as they change', async () => {
      await (await testbed.explorer('Destination')).setValue('pool4/');
      expect(testbed.model().whatAndWhere.name).toBe('pool1/,pool2/ - pool4/');

      await (await testbed.explorer('Source')).setValue(['a', 'b', 'c', 'd']);
      expect(testbed.model().whatAndWhere.name).toBe('a,...,d - pool4/');
    });
  });

  it('starts with Transport and sudo shown, and hides them once both ends are on this system', async () => {
    expect(isEnabled('transport')).toBe(true);
    expect(isEnabled('sudo')).toBe(true);

    await (await testbed.control('Source Location')).setValue('On this System');
    await (await testbed.control('Destination Location')).setValue('On this System');
    expect(isEnabled('transport')).toBe(false);
    expect(isEnabled('sudo')).toBe(false);

    await (await testbed.control('Destination Location')).setValue('On a Different System');
    expect(isEnabled('transport')).toBe(true);
    expect(isEnabled('sudo')).toBe(true);
  });

  it('opens sudo enabled dialog when choosing to existing ssh credential', async () => {
    await pickRemoteSource();

    expect(testbed.spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      buttonText: 'Use Sudo For ZFS Commands',
      hideCheckbox: true,
      message: helptextReplicationWizard.sudoWarning,
      title: 'Sudo Enabled',
    });
    expect(testbed.model().whatAndWhere.sudo).toBe(true);
  });

  it('loads from an existing replication task', async () => {
    await (await testbed.control('Source Location')).setValue('On this System');
    await (await testbed.control('Destination Location')).setValue('On this System');
    await setCheckbox('Recursive', true);
    await setCheckbox('Encryption', true);
    await (await testbed.control('Encryption Key Format')).setValue('HEX');

    await (await testbed.control('Load Previous Replication Task')).setValue('task1 (never ran)');

    expect(payload()).toEqual({
      exist_replication: 1,
      source_datasets_from: DatasetSource.Local,
      target_dataset_from: DatasetSource.Remote,
      source_datasets: [`${mntPath}/pool21`, `${mntPath}/pool22`],
      target_dataset: 'pool23',
      ssh_credentials_target: 123,
      custom_snapshots: false,
      recursive: true,
      encryption: true,
      encryption_inherit: false,
      encryption_key_format: EncryptionKeyFormat.Hex,
      encryption_key_generate: true,
      encryption_key_location_truenasdb: true,
      name: 'task1',
      // The loaded connection does not log in as root, so sudo is offered, and taken here.
      sudo: true,
      transport: TransportMode.Ssh,
    });
    expect(testbed.spectator.inject(DialogService).confirm).toHaveBeenCalledTimes(1);
  });

  it('clears the step when no previous task is picked any more', async () => {
    await (await testbed.control('Load Previous Replication Task')).setValue('task1 (never ran)');
    testbed.tree().whatAndWhere.exist_replication().value.set(null);
    testbed.spectator.detectChanges();
    await testbed.spectator.fixture.whenStable();

    expect(testbed.model().whatAndWhere).toMatchObject({
      source_datasets_from: null,
      target_dataset_from: null,
      source_datasets: [],
      target_dataset: null,
      name: '',
    });
    expect(isEnabled('transport')).toBe(false);
  });

  it('opens an advanced dialog when Advanced Replication Creation is pressed', async () => {
    await (await testbed.button('Advanced Replication Creation')).click();
    expect(
      testbed.spectator.inject(FormSidePanelService).swap,
    ).toHaveBeenCalledWith(ReplicationFormComponent, { title: 'Add Replication Task', wide: true });
  });

  describe('field availability based on source location', () => {
    it('for Local system: only name_regex is available when custom snapshots enabled', async () => {
      await (await testbed.control('Source Location')).setValue('On this System');
      await setCheckbox('Replicate Custom Snapshots', true);

      expect(isEnabled('schema_or_regex')).toBe(false);
      expect(isEnabled('naming_schema')).toBe(false);
      expect(isEnabled('name_regex')).toBe(true);
    });

    it('for Local system: name_regex is disabled when custom snapshots disabled', async () => {
      await (await testbed.control('Source Location')).setValue('On this System');
      await setCheckbox('Replicate Custom Snapshots', false);

      expect(isEnabled('schema_or_regex')).toBe(false);
      expect(isEnabled('naming_schema')).toBe(false);
      expect(isEnabled('name_regex')).toBe(false);
    });

    it('for Remote system: schema_or_regex, naming_schema are available, name_regex depends on selection', async () => {
      await pickRemoteSource();

      expect(isEnabled('schema_or_regex')).toBe(true);
      expect(isEnabled('naming_schema')).toBe(true);
      expect(isEnabled('name_regex')).toBe(false);
      // A pull lands on this system.
      expect(testbed.model().whatAndWhere.target_dataset_from).toBe(DatasetSource.Local);
      expect(isEnabled('target_dataset_from')).toBe(false);

      await setRadio('Snapshot Name Regular Expression');

      expect(isEnabled('name_regex')).toBe(true);
      expect(isEnabled('naming_schema')).toBe(false);
    });

    it('clears a Destination picked for a local source once the source moves to another system', async () => {
      await (await testbed.control('Source Location')).setValue('On this System');
      await (await testbed.control('Destination Location')).setValue('On this System');
      await (await testbed.explorer('Destination')).setValue('pool3/');

      await (await testbed.control('Source Location')).setValue('On a Different System');

      expect(testbed.model().whatAndWhere.target_dataset).toBe('');
    });

    it('for Remote system: Next is enabled once source, target and name are filled', async () => {
      await pickRemoteSource();
      await (await testbed.explorer('Source')).setValue(['pool1']);
      await (await testbed.explorer('Destination')).setValue('pool3/');
      await (await testbed.control('Task Name')).setValue('task3');

      expect(await isNextDisabled()).toBe(false);
    });

    it('checks the naming schema a remote source is picked by', async () => {
      await pickRemoteSource();
      await (await testbed.control('Naming Schema')).setValue('auto/%Y');

      expect(field('naming_schema')().errors()).toEqual([
        expect.objectContaining({ message: 'Forward slashes are not allowed' }),
      ]);
    });

    it('switching from Remote to Local disables schema_or_regex and naming_schema', async () => {
      await pickRemoteSource();
      await setRadio('Snapshot Name Regular Expression');

      await (await testbed.control('Source Location')).setValue('On this System');
      await setCheckbox('Replicate Custom Snapshots', true);

      expect(isEnabled('schema_or_regex')).toBe(false);
      expect(isEnabled('naming_schema')).toBe(false);
      expect(isEnabled('name_regex')).toBe(true);
      expect(testbed.model().whatAndWhere.schema_or_regex).toBe('NAMING_SCHEMA');
    });
  });

  describe('counting snapshots of a remote source', () => {
    const spacedSchema = 'media weekly-%Y-%m-%d_%H-%M';

    beforeEach(async () => {
      await pickRemoteSource();
      await (await testbed.explorer('Source')).setValue(['pool1', 'pool2']);
    });

    it('counts a remote source by the name regex when that option is selected', async () => {
      const api = testbed.spectator.inject(MockApiService);
      await setRadio('Snapshot Name Regular Expression');
      api.call.mockClear();

      await (await testbed.control('Snapshot Name Regular Expression')).setValue('media-.*');
      await testbed.settleCount();

      expect(api.call).toHaveBeenLastCalledWith('replication.count_eligible_manual_snapshots', [{
        datasets: ['pool1', 'pool2'],
        transport: TransportMode.Ssh,
        ssh_credentials: 123,
        name_regex: 'media-.*',
      }]);
    });

    it('counts a naming schema with a space as one schema', async () => {
      const api = testbed.spectator.inject(MockApiService);
      api.call.mockClear();

      await (await testbed.control('Naming Schema')).setValue(spacedSchema);
      await testbed.settleCount();

      expect(api.call).toHaveBeenCalledWith('replication.count_eligible_manual_snapshots', [
        expect.objectContaining({ naming_schema: [spacedSchema] }),
      ]);
    });

    it('shows the error of a failed count under Source, until a later count runs', async () => {
      const api = testbed.spectator.inject(MockApiService);

      api.mockCallError('replication.count_eligible_manual_snapshots', { reason: 'Invalid naming schema' });
      await (await testbed.control('Naming Schema')).setValue('media');
      await testbed.settleCount();
      expect(field('source_datasets')().errors()).toEqual([
        expect.objectContaining({ kind: ixManualValidateErrorKey }),
      ]);

      api.mockCall('replication.count_eligible_manual_snapshots', { total: 1, eligible: 1 });
      await (await testbed.control('Naming Schema')).setValue(spacedSchema);
      await testbed.settleCount();
      expect(field('source_datasets')().errors()).toEqual([]);
    });
  });
});
