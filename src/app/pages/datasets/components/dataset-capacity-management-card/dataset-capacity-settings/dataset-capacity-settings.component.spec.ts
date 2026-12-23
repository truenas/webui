import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { GiB } from 'app/constants/bytes.constant';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { DatasetDetails } from 'app/interfaces/dataset.interface';
import { ZfsProperty } from 'app/interfaces/zfs-property.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  DatasetCapacitySettingsComponent,
} from 'app/pages/datasets/components/dataset-capacity-management-card/dataset-capacity-settings/dataset-capacity-settings.component';

describe('DatasetCapacitySettingsComponent', () => {
  let spectator: Spectator<DatasetCapacitySettingsComponent>;
  let loader: HarnessLoader;

  const dataset = {
    id: 'root/path',
    name: 'root/path',
    refquota: { parsed: 50 * GiB },
    quota: { parsed: 100 * GiB },
    refreservation: { parsed: 10 * GiB },
    reservation: { parsed: 20 * GiB },
    user_properties: {
      refquota_warning: {
        parsed: 50,
        rawvalue: '50',
        value: '50',
        source: ZfsPropertySource.Local,
      },
      refquota_critical: {
        parsed: 0,
        rawvalue: '0',
        value: '0',
        source: ZfsPropertySource.Default,
      },
      quota_warning: {
        parsed: null,
        rawvalue: '',
        value: '',
        source: ZfsPropertySource.Local,
      },
      quota_critical: {
        parsed: 0,
        rawvalue: '0',
        value: '0',
        source: ZfsPropertySource.Inherited,
      },
    } as Record<string, ZfsProperty<string, string | number | null>>,
  } as DatasetDetails;

  const createComponent = createComponentFactory({
    component: DatasetCapacitySettingsComponent,
    providers: [
      mockApi([
        mockCall('zfs.resource.set', {} as CallResponse<WebUiApiDirectory, 'zfs.resource.set'>),
      ]),
      ...ixFormTestingProviders(),
      mockProvider(DialogService),
      mockAuth(),
    ],
  });

  const labels: Record<string, string> = {
    refquota: 'Quota for this dataset',
    quota: 'Quota for this dataset and all children',
    refreservation: 'Reserved space for this dataset',
    reservation: 'Reserved space for this dataset and all children',
  };
  // The thresholds share their labels across both columns, so their wrapper tells them apart.
  const thresholds: Record<string, { ancestor: string; label: string }> = {
    refquota_warning: { ancestor: '.refquota-warning-fields', label: 'Quota warning alert at, %' },
    refquota_critical: { ancestor: '.refquota-critical-fields', label: 'Quota critical alert at, %' },
    quota_warning: { ancestor: '.quota-warning-fields', label: 'Quota warning alert at, %' },
    quota_critical: { ancestor: '.quota-critical-fields', label: 'Quota critical alert at, %' },
  };

  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with(thresholds[name] ?? { label: labels[name] }),
  );
  const getCheckbox = (name: string): Promise<TnFormControlHarness> => {
    const { ancestor } = thresholds[name.replace(/_inherit$/, '')];
    return loader.getHarness(TnFormControlHarness.with({ ancestor, label: 'Inherit' }));
  };
  const isChecked = async (name: string): Promise<unknown> => (await getCheckbox(name)).getValue();
  // The `<tn-side-panel>` host owns the Save button and drives submission through `submit()`.
  const save = (): void => spectator.component.submit();

  beforeEach(() => {
    spectator = createComponent({ props: { datasetToEdit: dataset } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows current capacity settings for a dataset', async () => {
    const values = {
      refquota: await (await getInput('refquota')).getValue(),
      quota: await (await getInput('quota')).getValue(),
      refreservation: await (await getInput('refreservation')).getValue(),
      reservation: await (await getInput('reservation')).getValue(),
      refquotaWarning: await (await getInput('refquota_warning')).getValue(),
      refquotaCritical: await (await getInput('refquota_critical')).getValue(),
      quotaWarning: await (await getInput('quota_warning')).getValue(),
      quotaCritical: await (await getInput('quota_critical')).getValue(),
      refquotaWarningInherit: await isChecked('refquota_warning_inherit'),
      refquotaCriticalInherit: await isChecked('refquota_critical_inherit'),
      quotaWarningInherit: await isChecked('quota_warning_inherit'),
      quotaCriticalInherit: await isChecked('quota_critical_inherit'),
    };

    expect(values).toEqual({
      quota: '100 GiB',
      quotaCritical: '0',
      quotaCriticalInherit: true,
      quotaWarning: '80',
      quotaWarningInherit: false,
      refquota: '50 GiB',
      refquotaCritical: '0',
      refquotaCriticalInherit: true,
      refquotaWarning: '50',
      refquotaWarningInherit: false,
      refreservation: '10 GiB',
      reservation: '20 GiB',
    });
  });

  it('disables quota fields when inherit is checked', async () => {
    await (await getCheckbox('quota_warning_inherit')).setValue(true);
    expect(await (await getInput('quota_warning')).isDisabled()).toBe(true);

    await (await getCheckbox('quota_warning_inherit')).setValue(false);
    expect(await (await getInput('quota_warning')).isDisabled()).toBe(false);
  });

  it('requires a threshold that is not inherited and keeps it between 0 and 100', async () => {
    const quotaWarning = await getInput('quota_warning');

    await quotaWarning.setValue('');
    expect(spectator.component.canSubmit()).toBe(false);

    await quotaWarning.setValue('101');
    expect(spectator.component.canSubmit()).toBe(false);

    await quotaWarning.setValue('100');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('sends a threshold value changed under a checkbox that ends where it started', async () => {
    await (await getCheckbox('quota_critical_inherit')).setValue(false);
    await (await getInput('quota_critical')).setValue('90');
    await (await getCheckbox('quota_critical_inherit')).setValue(true);

    save();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('zfs.resource.set', [{
      path: 'root/path',
      properties: {},
      user_properties: {
        'org.freenas:quota_critical': '90',
      },
      inherit: [],
      force_size: false,
    }]);
  });

  it('saves updated capacity settings when form is submitted', async () => {
    await (await getCheckbox('quota_critical_inherit')).setValue(false);
    await (await getCheckbox('refquota_critical_inherit')).setValue(true);
    await (await getCheckbox('refquota_warning_inherit')).setValue(true);

    await (await getInput('quota')).setValue('110 GiB');
    await (await getInput('quota_warning')).setValue('50');
    await (await getInput('quota_critical')).setValue('90');
    await (await getInput('refreservation')).setValue('15 GiB');
    await (await getInput('reservation')).setValue('25 GiB');
    await (await getInput('refquota')).setValue('');

    const closed = jest.fn();
    spectator.component.closed.subscribe(closed);
    save();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('zfs.resource.set', [{
      path: 'root/path',
      properties: {
        quota: 110 * GiB,
        refquota: 0,
        refreservation: 15 * GiB,
        reservation: 25 * GiB,
      },
      user_properties: {
        'org.freenas:quota_critical': '90',
        'org.freenas:quota_warning': '50',
      },
      inherit: ['org.freenas:refquota_warning'],
      force_size: false,
    }]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(closed).toHaveBeenCalledWith(true);
  });

  it('accepts 0 in both quota fields and sends it as 0 to remove the quotas', async () => {
    await (await getInput('refquota')).setValue('0');
    await (await getInput('quota')).setValue('0');

    expect(spectator.component.canSubmit()).toBe(true);

    save();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('zfs.resource.set', [{
      path: 'root/path',
      properties: {
        refquota: 0,
        quota: 0,
      },
      user_properties: {},
      inherit: [],
      force_size: false,
    }]);
  });

  it('rejects a quota between 0 and 1 GiB', async () => {
    await (await getInput('quota')).setValue('512 MiB');

    expect(spectator.component.canSubmit()).toBe(false);
    expect(await (await getInput('quota')).getErrorMessage()).toBe('Enter 0 to remove the quota, or a value of 1 GiB or larger.');
  });

  it('only sends updated properties on form submit', async () => {
    await (await getCheckbox('quota_critical_inherit')).setValue(false);
    await (await getInput('quota')).setValue('105 GiB');
    await (await getInput('quota_critical')).setValue('93');

    save();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('zfs.resource.set', [{
      path: 'root/path',
      properties: {
        quota: 105 * GiB,
      },
      user_properties: {
        'org.freenas:quota_critical': '93',
      },
      inherit: [],
      force_size: false,
    }]);
  });
});
