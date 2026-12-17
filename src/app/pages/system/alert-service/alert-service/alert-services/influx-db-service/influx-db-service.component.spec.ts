import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  InfluxDbServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/influx-db-service/influx-db-service.component';

describe('InfluxDbServiceComponent', () => {
  let spectator: Spectator<InfluxDbServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: InfluxDbServiceComponent,
  });

  const labels: Record<string, string> = {
    host: 'Host',
    username: 'Username',
    password: 'Password',
    database: 'Database',
    series_name: 'Series',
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
      database: 'my-db',
      host: 'truenas.com',
      password: '12345678',
      series_name: 'AB1234',
      username: 'john',
    });

    expect(await (await getInput('host')).getValue()).toBe('truenas.com');
    expect(await (await getInput('username')).getValue()).toBe('john');
    expect(await (await getInput('password')).getValue()).toBe('12345678');
    expect(await (await getInput('database')).getValue()).toBe('my-db');
    expect(await (await getInput('series_name')).getValue()).toBe('AB1234');
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('host')).setValue('new.truenas.com');
    await (await getInput('username')).setValue('johny');
    await (await getInput('password')).setValue('87654321');
    await (await getInput('database')).setValue('new-db');
    await (await getInput('series_name')).setValue('ABC1234');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      database: 'new-db',
      host: 'new.truenas.com',
      password: '87654321',
      series_name: 'ABC1234',
      username: 'johny',
    });
  });
});
