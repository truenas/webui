import { TnCheckboxHarness, TnInputHarness } from '@truenas/ui-components';
import { GiB } from 'app/constants/bytes.constant';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  DatasetFormTestbed, setupDatasetForm,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';
import {
  QuotasSectionComponent,
} from 'app/pages/datasets/components/dataset-form/sections/quotas-section/quotas-section.component';

describe('QuotasSectionComponent', () => {
  let testbed: DatasetFormTestbed;

  /**
   * Thresholds share their labels ("Quota warning alert at, %", "Inherit") between the two columns, so they
   * are told apart by position: each sits with its Inherit box in a `.with-inherit-field` row.
   */
  const thresholds = ['refquota_warning', 'refquota_critical', 'quota_warning', 'quota_critical'];
  const getInput = async (threshold: string): Promise<TnInputHarness> => {
    const inputs = await testbed.loader.getAllHarnesses(TnInputHarness.with({ ancestor: '.with-inherit-field' }));
    return inputs[thresholds.indexOf(threshold)];
  };
  const getInherit = async (threshold: string): Promise<TnCheckboxHarness> => {
    const boxes = await testbed.loader.getAllHarnesses(TnCheckboxHarness.with({ ancestor: '.with-inherit-field' }));
    return boxes[thresholds.indexOf(threshold)];
  };
  const getField = (label: string): Promise<TnFormControlHarness> => {
    return testbed.loader.getHarness(TnFormControlHarness.with({ label }));
  };

  beforeEach(async () => {
    testbed = await setupDatasetForm();
    await (await getField('Name')).setValue('new');
  });

  it('is only shown in advanced mode', async () => {
    expect(testbed.spectator.query(QuotasSectionComponent)).toExist();

    await testbed.toggleAdvanced();

    expect(testbed.spectator.query(QuotasSectionComponent)).not.toExist();
  });

  it('shows quota related fields for this dataset', async () => {
    expect(await (await getField('Quota for this dataset')).getValue()).toBe('');
    expect(await (await getInput('refquota_warning')).getValue()).toBe('80');
    expect(await (await getInput('refquota_critical')).getValue()).toBe('95');
    expect(await (await getField('Reserved space for this dataset')).getValue()).toBe('');
  });

  it('shows quota related fields for this and child datasets', async () => {
    expect(await (await getField('Quota for this dataset and all children')).getValue()).toBe('');
    expect(await (await getInput('quota_warning')).getValue()).toBe('80');
    expect(await (await getInput('quota_critical')).getValue()).toBe('95');
    expect(await (await getField('Reserved space for this dataset and all children')).getValue()).toBe('');
  });

  it('locks a threshold while its Inherit box is ticked', async () => {
    expect(await (await getInput('quota_warning')).isDisabled()).toBe(true);

    await (await getInherit('quota_warning')).uncheck();

    expect(await (await getInput('quota_warning')).isDisabled()).toBe(false);
  });

  it('accepts 0 in both quota fields and includes it in the payload', async () => {
    await (await getField('Quota for this dataset')).setValue('0');
    await (await getField('Quota for this dataset and all children')).setValue('0');

    expect(testbed.spectator.component.canSubmit()).toBe(true);
    expect(await testbed.save()).toEqual(expect.objectContaining({ refquota: 0, quota: 0 }));
  });

  it('rejects a quota between 0 and 1 GiB', async () => {
    await (await getField('Quota for this dataset')).setValue('512 MiB');

    expect(testbed.tree().quotas.refquota().errors()).toEqual([
      expect.objectContaining({ kind: 'min', message: 'Enter 0 to remove the quota, or a value of 1 GiB or larger.' }),
    ]);
    expect(testbed.spectator.component.canSubmit()).toBe(false);
  });

  it('sends the sizes that are set and the thresholds that are not inherited', async () => {
    await (await getInherit('refquota_warning')).uncheck();
    await (await getInherit('quota_critical')).uncheck();

    await (await getField('Reserved space for this dataset')).setValue('2G');
    await (await getInput('refquota_warning')).setValue('90');

    await (await getField('Quota for this dataset and all children')).setValue('3G');
    await (await getField('Reserved space for this dataset and all children')).setValue('2G');
    await (await getInput('quota_critical')).setValue('60');

    const payload = await testbed.save();
    expect(payload).toEqual(expect.objectContaining({
      quota: 3 * GiB,
      quota_critical: 60,
      refquota_warning: 90,
      refreservation: 2 * GiB,
      reservation: 2 * GiB,
    }));
    expect(payload).not.toHaveProperty('refquota');
    expect(payload).not.toHaveProperty('refquota_critical');
    expect(payload).not.toHaveProperty('quota_warning');
  });

  it('requires an alert threshold once Inherit is unticked', async () => {
    await (await getInherit('quota_warning')).uncheck();
    // The harness can't type an empty string; clearing the field is what the user does.
    testbed.spectator.typeInElement('', testbed.spectator.queryAll('.with-inherit-field tn-input input')[2]);
    await testbed.spectator.fixture.whenStable();

    expect(testbed.tree().quotas.quota_warning().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    expect(testbed.spectator.component.canSubmit()).toBe(false);
  });

  it('starts afresh after Basic Options takes it off screen, and stops gating Save meanwhile', async () => {
    await (await getField('Quota for this dataset')).setValue('512 MiB');
    expect(testbed.spectator.component.canSubmit()).toBe(false);

    await testbed.toggleAdvanced();
    expect(testbed.spectator.component.canSubmit()).toBe(true);

    await testbed.toggleAdvanced();
    expect(await (await getField('Quota for this dataset')).getValue()).toBe('');
  });
});
