import { HarnessLoader } from '@angular/cdk/testing';
import { TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { GiB } from 'app/constants/bytes.constant';
import { NetcatMode } from 'app/enums/netcat-mode.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  ReplicationFormTestbed, setReplicationValue, setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  transportPayload,
} from 'app/pages/data-protection/replication/replication-form/sections/transport-section/transport-section.component';

describe('TransportSectionComponent', () => {
  let testbed: ReplicationFormTestbed;
  let loader: HarnessLoader;

  const setUp = async (transport: TransportMode, replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({
      replicationToEdit: replicationToEdit ? { id: 1, transport, ...replicationToEdit } : undefined,
    });
    if (!replicationToEdit) {
      await setReplicationValue(testbed, 'general', 'transport', transport);
    }
    loader = await testbed.section('transport');
  };

  const getControl = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const getSshSelect = (): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ ancestor: 'ix-ssh-credentials-select' }),
  );
  const getSpeedLimit = (): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: /^Limit/ }),
  );
  const payload = (): ReturnType<typeof transportPayload> => {
    return transportPayload(testbed.model().transport, testbed.model().general.transport);
  };

  describe('SSH transport', () => {
    it('shows defaults for new replication', async () => {
      await setUp(TransportMode.Ssh);

      expect(await (await getSshSelect()).getDisplayText()).toBe('Select an option');
      expect(await (await getControl('Stream Compression')).getValue()).toBe('Disabled');
      expect(await (await getSpeedLimit()).getValue()).toBe('');
      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(true);
    });

    it('requires an SSH connection', async () => {
      await setUp(TransportMode.Ssh);

      expect(testbed.tree().transport.ssh_credentials().invalid()).toBe(true);
      await (await getSshSelect()).selectOption('connection 1');
      expect(testbed.tree().transport.ssh_credentials().invalid()).toBe(false);
    });

    it('shows existing values when editing a replication', async () => {
      await setUp(TransportMode.Ssh, {
        ssh_credentials: {
          id: 1,
        },
        speed_limit: 2 * GiB,
        large_block: true,
        compressed: false,
      } as ReplicationTask);

      expect(await (await getSshSelect()).getDisplayText()).toBe('connection 1');
      expect(await (await getControl('Stream Compression')).getValue()).toBe('Disabled');
      expect(await (await getSpeedLimit()).getValue()).toBe('2 GiB');
      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(false);
    });

    it('builds the transport part of the payload', async () => {
      await setUp(TransportMode.Ssh);
      await (await getSshSelect()).selectOption('connection 2');
      await (await getControl('Stream Compression')).setValue('lz4 (fastest)');

      expect(payload()).toEqual({
        ssh_credentials: 2,
        compression: 'LZ4',
        compressed: true,
        large_block: true,
        speed_limit: null,
        netcat_active_side: null,
        netcat_active_side_listen_address: null,
        netcat_active_side_port_max: null,
        netcat_active_side_port_min: null,
        netcat_passive_side_connect_address: null,
      });
    });

    it('includes speed_limit as null when not provided in SSH mode', async () => {
      await setUp(TransportMode.Ssh);
      await (await getSshSelect()).selectOption('connection 1');
      await (await getSpeedLimit()).setValue('1GiB');
      expect(payload()).toHaveProperty('speed_limit', 1 * GiB);

      // An empty size field maps to a null byte count in the model.
      await setReplicationValue(testbed, 'transport', 'speed_limit', null);
      expect(payload()).toHaveProperty('speed_limit', null);
    });

    it('sends compression: null in payload when it is disabled', async () => {
      await setUp(TransportMode.Ssh);
      await (await getControl('Stream Compression')).setValue('Disabled');

      expect(payload()).toMatchObject({
        compression: null,
      });
    });
  });

  describe('SSH+NETCAT transport', () => {
    it('shows defaults for new replication', async () => {
      await setUp(TransportMode.Netcat);

      expect(await (await getSshSelect()).getDisplayText()).toBe('Select an option');
      expect(await (await getControl('Netcat Active Side')).getValue()).toBe('LOCAL');
      expect(await (await getControl('Netcat Active Side Listen Address')).getValue()).toBe('');
      expect(await (await getControl('Netcat Active Side Min Port')).getValue()).toBe('');
      expect(await (await getControl('Netcat Active Side Max Port')).getValue()).toBe('');
      expect(await (await getControl('Netcat Active Side Connect Address')).getValue()).toBe('');
      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(true);
    });

    it('shows existing values when editing a replication', async () => {
      await setUp(TransportMode.Netcat, {
        ssh_credentials: {
          id: 2,
        },
        netcat_active_side: NetcatMode.Remote,
        netcat_active_side_listen_address: '0.0.0.0',
        netcat_active_side_port_min: 1000,
        netcat_active_side_port_max: 2000,
        netcat_passive_side_connect_address: '127.0.0.1',
        large_block: false,
      } as ReplicationTask);

      expect(await (await getSshSelect()).getDisplayText()).toBe('connection 2');
      expect(await (await getControl('Netcat Active Side')).getValue()).toBe('REMOTE');
      expect(await (await getControl('Netcat Active Side Listen Address')).getValue()).toBe('0.0.0.0');
      expect(await (await getControl('Netcat Active Side Min Port')).getValue()).toBe('1000');
      expect(await (await getControl('Netcat Active Side Max Port')).getValue()).toBe('2000');
      expect(await (await getControl('Netcat Active Side Connect Address')).getValue()).toBe('127.0.0.1');
      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(false);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(true);
    });

    it('leaves out the netcat fields that are empty', async () => {
      await setUp(TransportMode.Netcat);
      await (await getSshSelect()).selectOption('connection 1');
      await (await getControl('Netcat Active Side')).setValue('LOCAL');
      await (await getControl('Netcat Active Side Listen Address')).setValue('0.0.0.0');
      await (await getControl('Netcat Active Side Min Port')).setValue('1000');
      await (await getCheckbox('Allow Compressed WRITE Records')).uncheck();

      expect(payload()).toEqual({
        ssh_credentials: 1,
        netcat_active_side: 'LOCAL',
        netcat_active_side_listen_address: '0.0.0.0',
        netcat_active_side_port_min: 1000,
        compressed: false,
        large_block: true,
        speed_limit: null,
      });
    });

    it('sends every netcat field that is filled', async () => {
      await setUp(TransportMode.Netcat);
      await (await getSshSelect()).selectOption('connection 1');
      await (await getControl('Netcat Active Side')).setValue('LOCAL');
      await (await getControl('Netcat Active Side Listen Address')).setValue('0.0.0.0');
      await (await getControl('Netcat Active Side Min Port')).setValue('1000');
      await (await getControl('Netcat Active Side Max Port')).setValue('2000');
      await (await getControl('Netcat Active Side Connect Address')).setValue('127.0.0.1');
      await (await getCheckbox('Allow Blocks Larger than 128KB')).uncheck();
      await (await getCheckbox('Allow Compressed WRITE Records')).uncheck();

      expect(payload()).toEqual({
        ssh_credentials: 1,
        netcat_active_side: 'LOCAL',
        netcat_active_side_listen_address: '0.0.0.0',
        netcat_active_side_port_max: 2000,
        netcat_active_side_port_min: 1000,
        netcat_passive_side_connect_address: '127.0.0.1',
        compressed: false,
        large_block: false,
        speed_limit: null,
      });
    });
  });

  describe('LOCAL transport', () => {
    it('shows defaults for new replication, and no SSH connection to fill', async () => {
      await setUp(TransportMode.Local);

      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(true);
      expect(await loader.getHarnessOrNull(TnSelectHarness.with({ ancestor: 'ix-ssh-credentials-select' }))).toBeNull();
      expect(testbed.tree().transport.ssh_credentials().invalid()).toBe(false);
    });

    it('shows existing values when editing a replication', async () => {
      await setUp(TransportMode.Local, {
        large_block: false,
        compressed: true,
      } as ReplicationTask);

      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isChecked()).toBe(false);
      expect(await (await getCheckbox('Allow Compressed WRITE Records')).isChecked()).toBe(true);
    });

    it('disables Large Blocks checkbox if existing replication has it set to true', async () => {
      await setUp(TransportMode.Local, {
        large_block: true,
      } as ReplicationTask);

      expect(await (await getCheckbox('Allow Blocks Larger than 128KB')).isDisabled()).toBe(true);
    });

    it('builds the transport part of the payload, locked Large Blocks included', async () => {
      await setUp(TransportMode.Local, {
        large_block: true,
        compressed: true,
      } as ReplicationTask);

      expect(payload()).toEqual({
        large_block: true,
        compressed: true,
        netcat_active_side: null,
        netcat_active_side_listen_address: null,
        netcat_active_side_port_max: null,
        netcat_active_side_port_min: null,
        netcat_passive_side_connect_address: null,
        ssh_credentials: null,
      });
    });
  });
});
