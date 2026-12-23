import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  FtpProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/ftp-provider-form/ftp-provider-form.component';

describe('FtpProviderFormComponent', () => {
  let spectator: Spectator<FtpProviderFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: FtpProviderFormComponent,
  });

  const labels: Record<string, string> = {
    host: 'Host',
    port: 'Port',
    user: 'Username',
    pass: 'Password',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('show existing provider attributes when they are set as form values', async () => {
    spectator.component.setValues({
      host: 'truenas.com',
      user: 'jerry',
      pass: '1234567',
      port: 112,
    });

    expect(await (await getInput('host')).getValue()).toBe('truenas.com');
    expect(await (await getInput('port')).getValue()).toBe('112');
    expect(await (await getInput('user')).getValue()).toBe('jerry');
    expect(await (await getInput('pass')).getValue()).toBe('1234567');
  });

  it('returns form attributes for submission when getSubmitAttributes() is called', async () => {
    await (await getInput('host')).setValue('falsenas.com');
    await (await getInput('port')).setValue('9000');
    await (await getInput('user')).setValue('thomas');

    const values = spectator.component.getSubmitAttributes();
    expect(values).toEqual({
      host: 'falsenas.com',
      port: 9000,
      user: 'thomas',
      pass: '',
    });
  });
});
