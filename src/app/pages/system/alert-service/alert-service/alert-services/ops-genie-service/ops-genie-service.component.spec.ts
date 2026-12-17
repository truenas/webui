import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  OpsGenieServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/ops-genie-service/ops-genie-service.component';

describe('OpsGenieServiceComponent', () => {
  let spectator: Spectator<OpsGenieServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: OpsGenieServiceComponent,
  });

  const labels: Record<string, string> = {
    api_key: 'API Key',
    api_url: 'API URL',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('renders a form with alert service values', async () => {
    spectator.component.setValues({
      api_key: '12345',
      api_url: 'https://docs.opsgenie.com/docs/api-overview/v2/alerts',
    });

    expect(await (await getInput('api_key')).getValue()).toBe('12345');
    expect(await (await getInput('api_url')).getValue()).toBe('https://docs.opsgenie.com/docs/api-overview/v2/alerts');
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('api_key')).setValue('123456');
    await (await getInput('api_url')).setValue('https://docs.opsgenie.com/docs/api-overview/v3/alerts');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      api_key: '123456',
      api_url: 'https://docs.opsgenie.com/docs/api-overview/v3/alerts',
    });
  });
});
