import { TnRadioHarness } from '@truenas/ui-components';
import { DatasetSource } from 'app/enums/dataset.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { ScheduleMethod } from 'app/enums/schedule-method.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { WhenModel } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';
import {
  ReplicationWizardTestbed, setupReplicationWizard,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.testing';
import {
  ReplicationWhenComponent,
} from 'app/pages/data-protection/replication/replication-wizard/steps/replication-when/replication-when.component';

describe('ReplicationWhenComponent', () => {
  let testbed: ReplicationWizardTestbed;

  /** What the step sends: its values, leaving out the fields that do not apply. */
  const payload = (): Partial<WhenModel> => activeValue(testbed.tree().when);
  const setRadio = async (label: string): Promise<void> => {
    await (await testbed.radio(label)).check();
  };

  /** Fills What and Where with a local source and destination and moves on to When. */
  const reachWhen = async (): Promise<void> => {
    await (await testbed.control('Source Location')).setValue('On this System');
    await (await testbed.control('Destination Location')).setValue('On this System');
    await (await testbed.explorer('Source')).setValue(['pool1/']);
    await (await testbed.explorer('Destination')).setValue('pool3/');
    await (await testbed.button('Next')).click();
  };

  beforeEach(async () => {
    testbed = await setupReplicationWizard();
    await reachWhen();
    await setRadio('Custom');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sends the schedule, the source snapshot lifetime and the retention', () => {
    expect(payload()).toEqual({
      schedule_method: ScheduleMethod.Cron,
      schedule_picker: '0 0 * * *',
      source_lifetime_value: 2,
      source_lifetime_unit: LifetimeUnit.Week,
      retention_policy: RetentionPolicy.Custom,
      lifetime_value: 2,
      lifetime_unit: LifetimeUnit.Week,
    });
  });

  it('returns summary when getSummary() is called', () => {
    expect(testbed.spectator.query(ReplicationWhenComponent)!.getSummary()).toEqual([
      { label: 'Replication Schedule', value: 'Run On a Schedule' },
      { label: 'Source Snapshot Lifetime', value: '2 Week(s)' },
    ]);
  });

  it('asks about a read-only destination instead of a schedule when Run Once is selected', async () => {
    await setRadio('Run Once');

    expect(payload()).toEqual({
      schedule_method: ScheduleMethod.Once,
      readonly: true,
      retention_policy: RetentionPolicy.Custom,
      lifetime_value: 2,
      lifetime_unit: LifetimeUnit.Week,
    });
  });

  it('excludes source lifetime fields from payload when source is not local', () => {
    testbed.tree().whatAndWhere.source_datasets_from().value.set(null);
    testbed.spectator.detectChanges();

    expect(payload().source_lifetime_value).toBeUndefined();
    expect(payload().source_lifetime_unit).toBeUndefined();
  });

  it('refuses a lifetime under 1', async () => {
    await (await testbed.control('Source Snapshot Lifetime')).setValue('0');

    expect(testbed.tree().when.source_lifetime_value().invalid()).toBe(true);
    expect(await (await testbed.button('Save')).isDisabled()).toBe(true);
  });

  it('puts Custom retention back to Same as Source once the source is picked by regular expression', async () => {
    const whatAndWhere = testbed.tree().whatAndWhere;
    whatAndWhere.source_datasets_from().value.set(DatasetSource.Remote);
    testbed.spectator.detectChanges();
    whatAndWhere.schema_or_regex().value.set(SnapshotNamingOption.NameRegex);
    testbed.spectator.detectChanges();
    await testbed.spectator.fixture.whenStable();

    expect(testbed.model().when.retention_policy).toBe(RetentionPolicy.Source);
    expect(await testbed.loader.getHarnessOrNull(TnRadioHarness.with({ label: 'Custom' }))).toBeNull();
  });

  it('emits (save) when Save is selected', async () => {
    const when = testbed.spectator.query(ReplicationWhenComponent)!;
    jest.spyOn(when.save, 'emit');
    await (await testbed.button('Save')).click();
    expect(when.save.emit).toHaveBeenCalled();
  });
});
