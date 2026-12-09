import { HarnessLoader } from '@angular/cdk/testing';
import {
  TnCheckboxHarness, TnFilePickerComponent, TnFilePickerHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { truenasDbKeyLocation } from 'app/constants/truenas-db-key-location.constant';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  localNodeProvider,
  remoteNodeProvider,
  ReplicationFormTestbed,
  setReplicationValue,
  setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  targetPayload,
} from 'app/pages/data-protection/replication/replication-form/sections/target-section/target-section.component';

describe('TargetSectionComponent', () => {
  let testbed: ReplicationFormTestbed;
  let loader: HarnessLoader;
  const generateHexKey = jest.fn(() => 'generated');

  const setUp = async (replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({
      replicationToEdit: replicationToEdit ? { id: 1, ...replicationToEdit } : undefined,
    });
    loader = await testbed.section('target');
  };

  const getControl = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const has = async (label: string): Promise<boolean> => {
    return Boolean(await loader.getHarnessOrNull(TnFormControlHarness.with({ label })))
      || Boolean(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label })));
  };
  const payload = (hasNodeProvider = true): ReturnType<typeof targetPayload> => {
    return targetPayload(testbed.model().target, { hasNodeProvider, generateHexKey });
  };

  it('shows default values when creating a new replication task', async () => {
    await setUp();

    expect(await (await getControl('Destination Dataset Read-only Policy')).getValue()).toBe('REQUIRE');
    expect(await (await getCheckbox('Encryption')).isChecked()).toBe(false);
    expect(await (await getCheckbox('Replication from scratch')).isChecked()).toBe(false);
    expect(await (await getControl('Snapshot Retention Policy')).getValue()).toBe('None');
  });

  it('shows existing values when editing a replication task', async () => {
    await setUp({
      target_dataset: 'tank/replication',
      readonly: ReadOnlyMode.Set,
      encryption: true,
      encryption_inherit: false,
      encryption_key_format: EncryptionKeyFormat.Passphrase,
      encryption_key: '12345678',
      encryption_key_location: truenasDbKeyLocation,
      allow_from_scratch: true,
    } as ReplicationTask);

    expect(await (await getControl('Destination Dataset Read-only Policy')).getValue()).toBe('SET');
    expect(await (await getCheckbox('Encryption')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Inherit Encryption')).isChecked()).toBe(false);
    expect(await (await getControl('Encryption Key Format')).getValue()).toBe('PASSPHRASE');
    expect(await (await getControl('Passphrase')).getValue()).toBe('12345678');
    expect(await (await getCheckbox('Store Encryption key in Sending TrueNAS database')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Replication from scratch')).isChecked()).toBe(true);
    expect(await (await getControl('Snapshot Retention Policy')).getValue()).toBe('None');
  });

  it('builds the destination part of the payload', async () => {
    await setUp();
    await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');
    await (await getControl('Destination Dataset Read-only Policy')).setValue('IGNORE');
    await (await getControl('Snapshot Retention Policy')).setValue('Same as Source');

    expect(payload()).toEqual({
      target_dataset: 'tank/target',
      readonly: ReadOnlyMode.Ignore,
      encryption: false,
      allow_from_scratch: false,
      retention_policy: RetentionPolicy.Source,
      lifetime_unit: null,
      lifetime_value: null,
    });
  });

  it('leaves the destination out while there is nothing to pick it from', async () => {
    await setUp();
    await setReplicationValue(testbed, 'target', 'target_dataset', 'tank/target');

    expect(payload(false)).toMatchObject({ target_dataset: undefined });
  });

  describe('explorer', () => {
    it('lists through the remote tree once an SSH connection is picked for a push', async () => {
      await setUp();
      remoteNodeProvider.mockClear();
      await setReplicationValue(testbed, 'transport', 'ssh_credentials', 1);

      const pickers = testbed.spectator.queryAll(TnFilePickerComponent);
      await pickers[pickers.length - 1].source()!.callbacks!.getChildren!('/');
      expect(remoteNodeProvider).toHaveBeenCalled();
    });

    it('lists through the local tree for a local replication', async () => {
      await setUp();
      localNodeProvider.mockClear();
      await setReplicationValue(testbed, 'general', 'transport', TransportMode.Local);

      const pickers = testbed.spectator.queryAll(TnFilePickerComponent);
      await pickers[pickers.length - 1].source()!.callbacks!.getChildren!('/');
      expect(localNodeProvider).toHaveBeenCalled();
    });

    it('disables the explorer, and skips its check, until there is a tree to pick from', async () => {
      await setUp();
      const explorer = await loader.getHarness(TnFilePickerHarness);

      expect(await explorer.isDisabled()).toBe(true);
      expect(testbed.tree().target.target_dataset().invalid()).toBe(false);

      await setReplicationValue(testbed, 'transport', 'ssh_credentials', 1);
      expect(await explorer.isDisabled()).toBe(false);
      expect(testbed.tree().target.target_dataset().invalid()).toBe(true);
    });
  });

  describe('encryption', () => {
    const encryptedTask = {
      encryption: true,
      encryption_inherit: false,
      encryption_key_location: truenasDbKeyLocation,
    } as ReplicationTask;

    it('hides encryption fields when Encryption inherit is selected', async () => {
      await setUp(encryptedTask);
      await (await getCheckbox('Inherit Encryption')).check();

      expect(await has('Encryption')).toBe(true);
      expect(await has('Inherit Encryption')).toBe(true);
      expect(await has('Encryption Key Format')).toBe(false);
      expect(await has('Generate Encryption Key')).toBe(false);
      expect(await has('Store Encryption key in Sending TrueNAS database')).toBe(false);

      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: true,
      });
    });

    it('shows encryption options when encryption is enabled', async () => {
      await setUp(encryptedTask);

      expect(await has('Encryption')).toBe(true);
      expect(await has('Inherit Encryption')).toBe(true);
      expect(await has('Encryption Key Format')).toBe(true);
      expect(await has('Generate Encryption Key')).toBe(true);
      expect(await has('Store Encryption key in Sending TrueNAS database')).toBe(true);

      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: false,
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key_location: truenasDbKeyLocation,
      });
    });

    it('offers a generated HEX key as soon as Encryption is ticked on a new task', async () => {
      await setUp();
      await (await getCheckbox('Encryption')).check();

      const keyFormat = await getControl('Encryption Key Format');
      expect(await keyFormat.getValue()).toBe('HEX');
      expect(await keyFormat.isDisabled()).toBe(false);
      expect(await (await getCheckbox('Generate Encryption Key')).isChecked()).toBe(true);
      expect(await has('Passphrase')).toBe(false);

      expect(payload()).toMatchObject({
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key: 'generated',
      });
    });

    it('shows Generate Encryption Key when HEX format is used', async () => {
      await setUp(encryptedTask);
      generateHexKey.mockClear();
      await (await getControl('Encryption Key Format')).setValue('HEX');
      await (await getCheckbox('Generate Encryption Key')).check();

      expect(await has('Generate Encryption Key')).toBe(true);
      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: false,
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key_location: truenasDbKeyLocation,
        encryption_key: 'generated',
      });
      expect(generateHexKey).toHaveBeenCalled();
    });

    it('shows field for entering key manually when HEX is used and Generate Key is unticked', async () => {
      await setUp(encryptedTask);
      await (await getCheckbox('Generate Encryption Key')).uncheck();
      await (await getControl('Encryption Key')).setValue('123456');

      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: false,
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key_location: truenasDbKeyLocation,
        encryption_key: '123456',
      });
    });

    it('shows encryption key location when `Store key in TrueNAS db` is unticked', async () => {
      await setUp(encryptedTask);
      await (await getCheckbox('Store Encryption key in Sending TrueNAS database')).uncheck();
      await (await getControl('Encryption Key Location in Target System')).setValue('/dbpath');

      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: false,
        encryption_key_format: EncryptionKeyFormat.Hex,
        encryption_key_location: '/dbpath',
      });
    });

    it('shows passphrase key when Passphrase encryption key is selected', async () => {
      await setUp(encryptedTask);
      await (await getControl('Encryption Key Format')).setValue('PASSPHRASE');
      await (await getControl('Passphrase')).setValue('mypass');

      expect(payload()).toMatchObject({
        encryption: true,
        encryption_inherit: false,
        encryption_key: 'mypass',
        encryption_key_format: EncryptionKeyFormat.Passphrase,
        encryption_key_location: truenasDbKeyLocation,
      });
    });
  });

  describe('snapshot retention policy', () => {
    it('takes Custom away, and moves off it, when the source picks snapshots by regular expression', async () => {
      await setUp();
      await (await getControl('Snapshot Retention Policy')).setValue('Custom');
      await setReplicationValue(testbed, 'source', 'schema_or_regex', SnapshotNamingOption.NameRegex);

      // The read-only policy select shows REQUIRE, so None is only the retention policy.
      const retentionPolicySelect = await loader.getHarness(TnSelectHarness.with({ displayText: 'None' }));
      expect(await retentionPolicySelect.getOptions()).toEqual(['Same as Source', 'None']);
      expect(testbed.model().target.retention_policy).toBe(RetentionPolicy.None);
    });

    it('shows snapshot lifetime fields when snapshot retention policy is custom', async () => {
      await setUp();
      await (await getControl('Snapshot Retention Policy')).setValue('Custom');
      await (await getControl('Snapshot Lifetime')).setValue('2');
      await (await getControl('Unit')).setValue('Week(s)');

      expect(payload()).toMatchObject({
        retention_policy: RetentionPolicy.Custom,
        lifetime_unit: LifetimeUnit.Week,
        lifetime_value: 2,
      });
    });

    it('only requires a lifetime for a Custom policy', async () => {
      await setUp();
      expect(testbed.tree().target.lifetime_value().invalid()).toBe(false);

      await (await getControl('Snapshot Retention Policy')).setValue('Custom');
      expect(testbed.tree().target.lifetime_value().invalid()).toBe(true);
    });
  });
});
