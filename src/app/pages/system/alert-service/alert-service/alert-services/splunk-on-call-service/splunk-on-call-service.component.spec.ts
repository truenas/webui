import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SplunkOnCallServiceComponent } from 'app/pages/system/alert-service/alert-service/alert-services/splunk-on-call-service/splunk-on-call-service.component';

describe('SplunkOnCallServiceComponent', () => {
  let spectator: Spectator<SplunkOnCallServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: SplunkOnCallServiceComponent,
  });

  const labels: Record<string, string> = {
    api_key: 'API Key',
    routing_key: 'Routing Key',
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
      api_key: 'KEY12345',
      routing_key: 'ROUTING_KEY1',
    });

    expect(await (await getInput('api_key')).getValue()).toBe('KEY12345');
    expect(await (await getInput('routing_key')).getValue()).toBe('ROUTING_KEY1');
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('api_key')).setValue('KEY111111');
    await (await getInput('routing_key')).setValue('ROUTING_KEY2');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      api_key: 'KEY111111',
      routing_key: 'ROUTING_KEY2',
    });
  });
});
