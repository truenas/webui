import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  HttpProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/http-provider-form/http-provider-form.component';

describe('HttpProviderFormComponent', () => {
  let spectator: Spectator<HttpProviderFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: HttpProviderFormComponent,
  });

  const labels: Record<string, string> = {
    url: 'URL',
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
      url: 'http://truenas.com/provider',
    });

    expect(await (await getInput('url')).getValue()).toBe('http://truenas.com/provider');
  });

  it('returns form attributes for submission when getSubmitAttributes() is called', async () => {
    await (await getInput('url')).setValue('truenas.com/sync');

    const values = spectator.component.getSubmitAttributes();
    expect(values).toEqual({
      url: 'http://truenas.com/sync',
    });
  });
});
