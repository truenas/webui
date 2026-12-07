import { HarnessLoader } from '@angular/cdk/testing';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { Direction } from 'app/enums/direction.enum';
import { LoggingLevel } from 'app/enums/logging-level.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  ReplicationFormTestbed, setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  generalPayload,
} from 'app/pages/data-protection/replication/replication-form/sections/general-section/general-section.component';

describe('GeneralSectionComponent', () => {
  let testbed: ReplicationFormTestbed;
  let loader: HarnessLoader;

  const setUp = async (replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({ replicationToEdit });
    loader = await testbed.section('general');
  };

  const getControl = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );

  it('shows existing values when editing a replication', async () => {
    await setUp({
      id: 1,
      name: 'copy',
      direction: Direction.Pull,
      transport: TransportMode.Ssh,
      retries: 3,
      logging_level: LoggingLevel.Debug,
      enabled: false,
    } as ReplicationTask);

    expect(await (await getControl('Name')).getValue()).toBe('copy');
    expect(await (await getControl('Direction')).getValue()).toBe('PULL');
    expect(await (await getControl('Transport')).getValue()).toBe('SSH');
    expect(await (await getControl('Number of retries for failed replications')).getValue()).toBe('3');
    expect(await (await getControl('Logging Level')).getValue()).toBe('DEBUG');
    expect(await (await getCheckbox('Enabled')).isChecked()).toBe(false);
  });

  it('shows default values when creating a new replication', async () => {
    await setUp();

    expect(await (await getControl('Name')).getValue()).toBe('');
    expect(await (await getControl('Transport')).getValue()).toBe('SSH');
    expect(await (await getControl('Number of retries for failed replications')).getValue()).toBe('5');
    expect(await (await getCheckbox('Enabled')).isChecked()).toBe(true);
  });

  it('does not show Direction field when Transport is Local', async () => {
    await setUp();
    await (await getControl('Transport')).setValue('LOCAL');

    expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Direction' }))).toBeNull();
  });

  it('requires a name', async () => {
    await setUp();

    expect(testbed.tree().general.name().invalid()).toBe(true);
    await (await getControl('Name')).setValue('replication');
    expect(testbed.tree().general.name().invalid()).toBe(false);
  });

  it('builds the general fields of the payload', async () => {
    await setUp();
    await (await getControl('Name')).setValue('replication');
    await (await getControl('Direction')).setValue('PUSH');
    await (await getControl('Logging Level')).setValue('INFO');
    await (await getCheckbox('Use Sudo For ZFS Commands')).check();

    expect(generalPayload(testbed.model().general)).toEqual({
      name: 'replication',
      direction: Direction.Push,
      transport: TransportMode.Ssh,
      retries: 5,
      logging_level: LoggingLevel.Info,
      sudo: true,
      enabled: true,
    });
  });

  it('sends the default logging level as null', async () => {
    await setUp();

    expect(generalPayload(testbed.model().general)).toMatchObject({ logging_level: null });
  });
});
