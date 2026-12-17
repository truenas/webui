import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  EmailServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/email-service/email-service.component';

describe('EmailServiceComponent', () => {
  let spectator: Spectator<EmailServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: EmailServiceComponent,
  });

  const labels: Record<string, string> = {
    email: 'Override Admin Email',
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
      email: 'me@truenas.com',
    });

    expect(await (await getInput('email')).getValue()).toBe('me@truenas.com');
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('email')).setValue('new@truenas.com');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      email: 'new@truenas.com',
    });
  });
});
