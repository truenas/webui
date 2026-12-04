import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  GoogleCloudProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/google-cloud-provider-form/google-cloud-provider-form.component';

describe('GoogleCloudProviderFormComponent', () => {
  let spectator: Spectator<GoogleCloudProviderFormComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: GoogleCloudProviderFormComponent,
  });

  const labels: Record<string, string> = {
    service_account_credentials: 'Preview JSON Service Account Key',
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
      service_account_credentials: 'credentials1',
    });

    expect(await (await getInput('service_account_credentials')).getValue()).toBe('credentials1');
  });

  // Limited testing because of lack of support for file inputs in JSDOM.
  it('returns form attributes for submission when getSubmitAttributes() is called', () => {
    spectator.component.setValues({
      service_account_credentials: 'credentials1',
    });

    const values = spectator.component.getSubmitAttributes();
    expect(values).toEqual({
      service_account_credentials: 'credentials1',
    });
  });
});
