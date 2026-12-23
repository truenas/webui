import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  MegaProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/mega-provider-form/mega-provider-form.component';

describe('MegaProviderFormComponent', () => {
  let spectator: Spectator<MegaProviderFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: MegaProviderFormComponent,
  });

  const labels: Record<string, string> = {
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
      user: 'samantha',
      pass: 'wordpass',
    });

    expect(await (await getInput('user')).getValue()).toBe('samantha');
    expect(await (await getInput('pass')).getValue()).toBe('wordpass');
  });

  it('returns form attributes for submission when getSubmitAttributes() is called', async () => {
    await (await getInput('user')).setValue('samantha2');
    await (await getInput('pass')).setValue('12345678');

    const values = spectator.component.getSubmitAttributes();
    expect(values).toEqual({
      user: 'samantha2',
      pass: '12345678',
    });
  });
});
