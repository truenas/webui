import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  PagerDutyServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/pager-duty-service/pager-duty-service.component';

describe('PagerDutyServiceComponent', () => {
  let spectator: Spectator<PagerDutyServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: PagerDutyServiceComponent,
  });

  const labels: Record<string, string> = {
    service_key: 'Service Key',
    client_name: 'Client Name',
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
      client_name: 'ixsystems',
      service_key: 'KEY123',
    });

    expect(await (await getInput('client_name')).getValue()).toBe('ixsystems');
    expect(await (await getInput('service_key')).getValue()).toBe('KEY123');
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('client_name')).setValue('ixsystems2');
    await (await getInput('service_key')).setValue('KEY1234');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      client_name: 'ixsystems2',
      service_key: 'KEY1234',
    });
  });
});
