import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnSelectHarness } from '@truenas/ui-components';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  OpenstackSwiftProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/openstack-swift-provider-form/openstack-swift-provider-form.component';

describe('OpenstackSwiftProviderFormComponent', () => {
  let spectator: Spectator<OpenstackSwiftProviderFormComponent>;
  let loader: HarnessLoader;
  let details: DetailsTableHarness;
  const createComponent = createComponentFactory({
    component: OpenstackSwiftProviderFormComponent,
  });

  const labels: Record<string, string> = {
    user: 'User Name',
    key: 'API Key or Password',
    auth: 'Authentication URL',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  async function setEditable(label: string, value: string): Promise<void> {
    const editable = await details.getHarnessForItem(label, EditableHarness);
    await editable.setFirstControlValue(value);
  }

  async function setEditableSelect(label: string, optionLabel: string): Promise<void> {
    await (await details.getHarnessForItem(label, EditableHarness)).open();
    await (await details.getHarnessForItem(label, TnSelectHarness)).selectOption(optionLabel);
  }

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    details = await TestbedHarnessEnvironment.harnessForFixture(spectator.fixture, DetailsTableHarness);
  });

  it('show existing provider attributes when they are set as form values', async () => {
    spectator.component.setValues({
      user: 'username',
      key: 'password',
      auth: 'http://openstack.com/auth',
      auth_version: 0,
      tenant: 'tenant',
      tenant_id: '243',
      auth_token: 'token',
      region: 'Africa',
      storage_url: 'http://openstack.com/storage',
      endpoint_type: 'internal',
    });

    expect(await (await getInput('user')).getValue()).toBe('username');
    expect(await (await getInput('key')).getValue()).toBe('password');
    expect(await (await getInput('auth')).getValue()).toBe('http://openstack.com/auth');

    const detailValues = await details.getValues();
    expect(detailValues).toEqual({
      AuthVersion: 'Auto(vX)',
      'Tenant Name': 'tenant',
      'Tenant ID': '243',
      'Auth Token': 'token',
      'Region Name': 'Africa',
      'Storage URL': 'http://openstack.com/storage',
      'Endpoint Type': 'Internal',
    });
  });

  it('returns form attributes for submission when getSubmitAttributes() is called', async () => {
    await (await getInput('user')).setValue('johny');
    await (await getInput('key')).setValue('A12345');
    await (await getInput('auth')).setValue('http://new.openstack.com/auth');

    await setEditableSelect('AuthVersion', 'v2');
    await setEditable('Tenant Name', 'john-tenant');
    await setEditable('Tenant ID', '123');
    await setEditable('Auth Token', 'T1234');
    await setEditable('Region Name', 'Europe');
    await setEditable('Storage URL', 'http://new.openstack.com/storage');
    await setEditableSelect('Endpoint Type', 'Public');

    const values = spectator.component.getSubmitAttributes();
    expect(values).toEqual({
      user: 'johny',
      key: 'A12345',
      auth: 'http://new.openstack.com/auth',
      auth_version: 2,

      tenant: 'john-tenant',
      tenant_id: '123',
      auth_token: 'T1234',
      region: 'Europe',
      storage_url: 'http://new.openstack.com/storage',
      endpoint_type: 'public',
    });
  });

  it('shows and returns additional attributes when AuthVersion is v3', async () => {
    await (await getInput('user')).setValue('johny');
    await (await getInput('key')).setValue('A12345');
    await (await getInput('auth')).setValue('http://new.openstack.com/auth');

    await setEditableSelect('AuthVersion', 'v3');
    await setEditable('User ID', 'johny-user');
    await setEditable('User Domain', 'accountants');
    await setEditable('Tenant Domain', 'tenant-domain');

    const values = spectator.component.getSubmitAttributes();
    expect(values).toMatchObject({
      domain: 'accountants',
      tenant_domain: 'tenant-domain',
      user_id: 'johny-user',
    });
  });
});
