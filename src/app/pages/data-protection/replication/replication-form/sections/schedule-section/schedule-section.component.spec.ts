import { HarnessLoader } from '@angular/cdk/testing';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SchedulerHarness } from 'app/modules/scheduler/components/scheduler/scheduler.harness';
import {
  ReplicationFormTestbed, setupReplicationForm,
} from 'app/pages/data-protection/replication/replication-form/replication-form.testing';
import {
  schedulePayload,
} from 'app/pages/data-protection/replication/replication-form/sections/schedule-section/schedule-section.component';

describe('ScheduleSectionComponent', () => {
  let testbed: ReplicationFormTestbed;
  let loader: HarnessLoader;

  const setUp = async (replicationToEdit?: ReplicationTask): Promise<void> => {
    testbed = await setupReplicationForm({ replicationToEdit });
    loader = await testbed.section('schedule');
  };

  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const hasCheckbox = async (label: string): Promise<boolean> => {
    return Boolean(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label })));
  };
  const getScheduler = (): Promise<SchedulerHarness> => loader.getHarness(SchedulerHarness);

  it('shows schedule fields when Schedule checkbox is ticked', async () => {
    await setUp();
    expect(await hasCheckbox('Only Replicate Snapshots Matching Schedule')).toBe(false);

    await (await getCheckbox('Schedule')).check();

    expect(await loader.getHarnessOrNull(SchedulerHarness)).not.toBeNull();
    expect(await hasCheckbox('Only Replicate Snapshots Matching Schedule')).toBe(true);
  });

  it('shows Begin and End fields when Hourly frequency is selected', async () => {
    await setUp();
    await (await getCheckbox('Schedule')).check();
    await (await getScheduler()).setValue('0 * * * *');
    await (await loader.getHarness(TnFormControlHarness.with({ label: 'Begin' }))).setValue('10:00:00');
    await (await loader.getHarness(TnFormControlHarness.with({ label: 'End' }))).setValue('23:15:00');

    expect(schedulePayload(testbed.model().schedule)).toEqual({
      auto: true,
      schedule: {
        minute: '0', hour: '*', dom: '*', month: '*', dow: '*', begin: '10:00', end: '23:15',
      },
      only_matching_schedule: false,
    });
  });

  it('shows defaults when creating a new replication', async () => {
    await setUp();

    expect(await (await getCheckbox('Run Automatically')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Schedule')).isChecked()).toBe(false);
    expect(schedulePayload(testbed.model().schedule)).toEqual({
      auto: true,
      schedule: null,
      only_matching_schedule: false,
    });
  });

  it('shows existing values when editing a replication', async () => {
    await setUp({
      id: 1,
      auto: true,
      schedule: {
        minute: '0',
        hour: '0',
        dom: '*',
        month: '*',
        dow: '*',
        begin: '10:00',
        end: '18:00',
      },
      only_matching_schedule: true,
    } as ReplicationTask);

    expect(await (await getCheckbox('Run Automatically')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Schedule')).isChecked()).toBe(true);
    expect(await (await getScheduler()).getValue()).toBe('Daily At 00:00 (12:00 AM)');
    expect(await (await getCheckbox('Only Replicate Snapshots Matching Schedule')).isChecked()).toBe(true);
  });

  it('builds the schedule part of the payload from an edited task', async () => {
    await setUp({
      id: 1,
      auto: true,
      schedule: {
        minute: '0',
        hour: '0',
        dom: '*/2',
        month: '*',
        dow: '*',
      },
      only_matching_schedule: true,
    } as ReplicationTask);

    expect(await (await getScheduler()).getValue()).toBe('Custom At 00:00 (12:00 AM), every 2 days');
    expect(schedulePayload(testbed.model().schedule)).toMatchObject({
      auto: true,
      only_matching_schedule: true,
    });
  });
});
