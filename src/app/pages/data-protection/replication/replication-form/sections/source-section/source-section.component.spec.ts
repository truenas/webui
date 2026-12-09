import { HarnessLoader } from '@angular/cdk/testing';
import {
  TnCheckboxHarness, TnChipInputHarness, TnFilePickerComponent, TnFilePickerHarness, TnRadioHarness,
} from '@truenas/ui-components';
import { Direction } from 'app/enums/direction.enum';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SchedulerHarness } from 'app/modules/scheduler/components/scheduler/scheduler.harness';
import {
  ChipFieldHarness,
  localNodeProvider,
  ReplicationFormTestbed,
  remoteNodeProvider,
  setReplicationValue,
  setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  sourcePayload,
} from 'app/pages/data-protection/replication/replication-form/sections/source-section/source-section.component';

describe('SourceSectionComponent', () => {
  let testbed: ReplicationFormTestbed;
  let loader: HarnessLoader;

  const setUp = async (replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({
      replicationToEdit: replicationToEdit ? { id: 1, direction: Direction.Push, ...replicationToEdit } : undefined,
    });
    loader = await testbed.section('source');
  };

  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const hasCheckbox = async (label: string): Promise<boolean> => {
    return Boolean(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label })));
  };
  const getChips = async (label: string): Promise<TnChipInputHarness> => {
    return (await loader.getHarness(ChipFieldHarness.with({ label }))).chipInput();
  };
  const getControl = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckedRadioLabel = async (): Promise<string | null> => {
    const radios = await loader.getAllHarnesses(TnRadioHarness);
    for (const radio of radios) {
      if (await radio.isChecked()) {
        return radio.getLabelText();
      }
    }
    return null;
  };
  const setNameOrRegexRadio = async (label: string): Promise<void> => {
    await (await loader.getHarness(TnRadioHarness.with({ label }))).check();
  };
  const getScheduler = (label: string): Promise<SchedulerHarness> => loader.getHarness(
    SchedulerHarness.with({ label }),
  );
  const payload = (): ReturnType<typeof sourcePayload> => {
    return sourcePayload(testbed.model().source, testbed.model().general.direction === Direction.Push);
  };

  it('shows default values when creating a replication tasks', async () => {
    await setUp();

    expect(await (await getCheckbox('Recursive')).isChecked()).toBe(false);
    expect(await (await getCheckbox('Include Dataset Properties')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Full Filesystem Replication')).isChecked()).toBe(false);
    expect(await (await getChips('Properties Override')).getChips()).toEqual([]);
    expect(await (await getChips('Properties Exclude')).getChips()).toEqual([]);
    expect(await (await getControl('Periodic Snapshot Tasks')).getValue()).toBe('');
    expect(await (await getCheckbox('Replicate Specific Snapshots')).isChecked()).toBe(false);
    expect(await getCheckedRadioLabel()).toBe('Matching naming schema');
    expect(await (await getChips('Also Include Naming Schema')).getChips()).toEqual([]);
    expect(await (await getCheckbox('Save Pending Snapshots')).isChecked()).toBe(false);
  });

  it('shows values when editing a replication task', async () => {
    await setUp({
      source_datasets: ['tank/files'],
      replicate: true,
      properties_override: {
        property1: 'value1',
        property2: 'value2',
      } as Record<string, string>,
      properties_exclude: ['exclude1', 'exclude2'],
      periodic_snapshot_tasks: [
        { id: 1 },
        { id: 2 },
      ],
      restrict_schedule: {
        month: '*/2',
        hour: '*',
        minute: '*',
        dom: '*',
        dow: '*',
      },
      also_include_naming_schema: ['%Y-%m-%d'],
      hold_pending_snapshots: true,
    } as ReplicationTask);

    expect(await (await getCheckbox('Full Filesystem Replication')).isChecked()).toBe(true);
    expect(await (await getChips('Properties Override')).getChips()).toEqual(['property1=value1', 'property2=value2']);
    expect(await (await getChips('Properties Exclude')).getChips()).toEqual(['exclude1', 'exclude2']);
    expect(await (await getControl('Periodic Snapshot Tasks')).getValue()).toBe(
      'files - auto-%Y-%m - 2 WEEK (S) - Enabled, system - %Y-%m-%d - 1 DAY (S) - Disabled',
    );
    expect(await (await getCheckbox('Replicate Specific Snapshots')).isChecked()).toBe(true);
    expect(await (await getScheduler('By snapshot creation time')).getValue()).toBe(
      'Custom Every minute, every hour, every day, every 2 months',
    );
    expect(await getCheckedRadioLabel()).toBe('Matching naming schema');
    expect(await (await getChips('Also Include Naming Schema')).getChips()).toEqual(['%Y-%m-%d']);
    expect(await (await getCheckbox('Save Pending Snapshots')).isChecked()).toBe(true);
  });

  it('builds the source part of the payload', async () => {
    await setUp();
    await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/files']);
    await (await getCheckbox('Full Filesystem Replication')).check();
    await (await getControl('Periodic Snapshot Tasks')).setValue('files - auto-%Y-%m - 2 WEEK (S) - Enabled');
    await setNameOrRegexRadio('Matching regular expression');
    await (await getChips('Properties Exclude')).addChip('exclude1');
    await (await getCheckbox('Save Pending Snapshots')).check();
    await (await getControl('Matching regular expression')).setValue('test-.*');

    expect(payload()).toEqual({
      also_include_naming_schema: [],
      source_datasets: ['tank/files'],
      replicate: true,
      periodic_snapshot_tasks: [1],
      recursive: true,
      properties: true,
      exclude: [],
      properties_exclude: ['exclude1'],
      properties_override: {},
      name_regex: 'test-.*',
      hold_pending_snapshots: true,
      restrict_schedule: null,
    });
  });

  it('requires a source', async () => {
    await setUp();

    expect(testbed.tree().source.source_datasets().invalid()).toBe(true);
    await setReplicationValue(testbed, 'source', 'source_datasets', ['tank/files']);
    expect(testbed.tree().source.source_datasets().invalid()).toBe(false);
  });

  describe('explorer', () => {
    it('lists through the local tree for a push', async () => {
      await setUp();
      localNodeProvider.mockClear();

      await testbed.spectator.queryAll(TnFilePickerComponent)[0].source()!.callbacks!.getChildren!('/');
      expect(localNodeProvider).toHaveBeenCalled();
    });

    it('disables the explorer for a pull until an SSH connection is picked, then lists through it', async () => {
      await setUp();
      await setReplicationValue(testbed, 'general', 'direction', Direction.Pull);
      const explorer = await loader.getHarness(TnFilePickerHarness);
      expect(await explorer.isDisabled()).toBe(true);
      expect(testbed.tree().source.source_datasets().invalid()).toBe(false);

      remoteNodeProvider.mockClear();
      await setReplicationValue(testbed, 'transport', 'ssh_credentials', 1);
      expect(await explorer.isDisabled()).toBe(false);

      await testbed.spectator.queryAll(TnFilePickerComponent)[0].source()!.callbacks!.getChildren!('/');
      expect(remoteNodeProvider).toHaveBeenCalled();
    });
  });

  describe('field conditions', () => {
    it('does not show Periodic Snapshot Tasks for pull replications', async () => {
      await setUp();
      await setReplicationValue(testbed, 'general', 'direction', Direction.Pull);

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Periodic Snapshot Tasks' }))).toBeNull();
      expect(payload()).toMatchObject({ periodic_snapshot_tasks: [] });
    });

    it('shows Exclude Child Datasets when Recursive is ticked', async () => {
      await setUp();
      await (await getCheckbox('Recursive')).check();
      await (await getChips('Exclude Child Datasets')).addChip('pool1/files');
      await (await getChips('Exclude Child Datasets')).addChip('pool1/storage');

      expect(payload()).toMatchObject({
        recursive: true,
        exclude: [
          'pool1/files',
          'pool1/storage',
        ],
      });
    });

    it('shows property fields when Include Dataset Properties is ticked', async () => {
      await setUp();
      await (await getChips('Properties Override')).addChip('property1=value');
      await (await getChips('Properties Override')).addChip('property2=value');
      await (await getChips('Properties Exclude')).addChip('excluded');

      expect(payload()).toMatchObject({
        properties: true,
        properties_exclude: ['excluded'],
        properties_override: {
          property1: 'value',
          property2: 'value',
        },
      });
    });

    it('shows property fields and hides other fields when Full Filesystem Replication is ticked', async () => {
      await setUp();
      await (await getCheckbox('Full Filesystem Replication')).check();
      await (await getChips('Properties Override')).addChip('property1=value');
      await (await getChips('Properties Override')).addChip('property2=value');
      await (await getChips('Properties Exclude')).addChip('excluded');

      expect(await hasCheckbox('Recursive')).toBe(false);
      expect(await hasCheckbox('Include Dataset Properties')).toBe(false);

      expect(payload()).toMatchObject({
        replicate: true,
        exclude: [],
        properties: true,
        properties_exclude: ['excluded'],
        properties_override: {
          property1: 'value',
          property2: 'value',
        },
        recursive: true,
      });
    });

    it('flags a property override that is not <property>=<value>, only while the field is shown', async () => {
      await setUp();
      await (await getChips('Properties Override')).addChip('broken');

      const overrides = testbed.tree().source.properties_override;
      expect(overrides().errors()).toEqual([
        expect.objectContaining({ message: 'Invalid format. Expected format: <property>=<value>' }),
      ]);

      await (await getCheckbox('Include Dataset Properties')).uncheck();
      expect(overrides().invalid()).toBe(false);
    });
  });

  describe('naming schema or regex', () => {
    it('shows naming schema specific fields when `Matching naming schema` is selected for Push replications', async () => {
      await setUp();
      await setNameOrRegexRadio('Matching naming schema');
      await (await getChips('Also Include Naming Schema')).addChip('%Y%m%d%H%M');
      await (await getChips('Also Include Naming Schema')).addChip('%Y%m%d%H%M-2');

      expect(payload()).toMatchObject({
        naming_schema: [],
        also_include_naming_schema: ['%Y%m%d%H%M', '%Y%m%d%H%M-2'],
      });
    });

    it('shows naming schema specific fields when `Matching naming schema` is selected for Pull replications', async () => {
      await setUp();
      await setReplicationValue(testbed, 'general', 'direction', Direction.Pull);

      await setNameOrRegexRadio('Matching naming schema');
      await (await getChips('Matching naming schema')).addChip('%Y%m%d%H%M');
      await (await getChips('Matching naming schema')).addChip('%Y%m%d%H%M-2');

      expect(payload()).toMatchObject({
        naming_schema: ['%Y%m%d%H%M', '%Y%m%d%H%M-2'],
        also_include_naming_schema: [],
        name_regex: null,
      });
    });

    it('shows regex specific fields when `Matching regular expression` is selected', async () => {
      await setUp();
      await setNameOrRegexRadio('Matching regular expression');
      await (await getControl('Matching regular expression')).setValue('test-.*');

      const result = payload();
      expect(result).toMatchObject({
        name_regex: 'test-.*',
        also_include_naming_schema: [],
      });
      expect(Object.keys(result)).not.toContain('naming_schema');
    });

    it('keeps the legacy radio-group test ids', async () => {
      await setUp();
      const group = testbed.spectator.query('ix-replication-source-section tn-radio-group')!;
      const testIds = Array.from(group.querySelectorAll('[data-test]'))
        .map((element) => element.getAttribute('data-test'));

      expect(testIds).toEqual([
        'radio-group-schema-or-regex',
        'radio-button-schema-or-regex-matching-naming-schema',
        'radio-button-schema-or-regex-matching-regular-expression',
      ]);
    });
  });

  describe('Replicate Specific Snapshots', () => {
    beforeEach(async () => {
      await setUp();
      await (await getCheckbox('Replicate Specific Snapshots')).check();
    });

    it('shows schedule fields when Replicate Specific Snapshots is checked', async () => {
      await (await getScheduler('By snapshot creation time')).setValue('0 0 * * 0');

      expect(payload()).toMatchObject({
        restrict_schedule: {
          month: '*',
          dom: '*',
          dow: 'sun',
          hour: '0',
          minute: '0',

          begin: '00:00',
          end: '23:59',
        },
      });
    });

    it('shows Begin and End fields when Replicate Specific Snapshot is set and schedule is hourly', async () => {
      await (await getScheduler('By snapshot creation time')).setValue('0 * * * *');
      await (await getControl('Begin')).setValue('10:00:00');
      await (await getControl('End')).setValue('23:15:00');

      expect(payload()).toMatchObject({
        restrict_schedule: {
          month: '*',
          dow: '*',
          dom: '*',
          hour: '*',
          minute: '0',

          begin: '10:00',
          end: '23:15',
        },
      });
    });
  });
});
