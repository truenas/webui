import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  createComponentFactory,
  Spectator,
} from '@ngneat/spectator/jest';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { SupportConfig } from 'app/modules/feedback/interfaces/file-ticket.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { ProactiveComponent } from 'app/pages/system/general-settings/support/proactive/proactive.component';

describe('ProactiveComponent', () => {
  let spectator: Spectator<ProactiveComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const getInput = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: 'Enable TrueNAS Proactive Support' }),
  );

  const createComponent = createComponentFactory({
    component: ProactiveComponent,
    providers: [
      mockAuth(),
      mockApi([
        mockCall('support.update', null),
        mockCall('support.config', {
          enabled: true,
          name: 'Zepp Karlsen',
          title: 'Cannot connect',
          email: 'test-user@test-user.com',
          phone: '+888888888',
          secondary_name: 'Zepp Karlsen',
          secondary_title: 'Cannot connect',
          secondary_email: 'test-user@test-user.com',
          secondary_phone: '+999999999',
        } as SupportConfig),
        mockCall('support.is_available', true),
        mockCall('support.is_available_and_enabled', true),
      ]),
      ...ixFormTestingProviders(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
  });

  it('loads current proactive settings and shows them in the form', async () => {
    expect(api.call).toHaveBeenCalledWith('support.config');

    expect(await (await getInput('Name')).getValue()).toBe('Zepp Karlsen');
    expect(await (await getInput('Title')).getValue()).toBe('Cannot connect');
    expect(await (await getInput('Email')).getValue()).toBe('test-user@test-user.com');
    expect(await (await getInput('Phone Number')).getValue()).toBe('+888888888');
    expect(await (await getCheckbox()).isChecked()).toBe(true);
    expect(await (await getInput('Secondary Name')).getValue()).toBe('Zepp Karlsen');
    expect(await (await getInput('Secondary Title')).getValue()).toBe('Cannot connect');
    expect(await (await getInput('Secondary Email')).getValue()).toBe('test-user@test-user.com');
    expect(await (await getInput('Secondary Phone Number')).getValue()).toBe('+999999999');

    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('saves support config when form is submitted', async () => {
    await (await getInput('Name')).setValue('Jhon Smith');
    await (await getInput('Phone Number')).setValue('+777-77-77-77');

    const closeSpy = jest.spyOn(spectator.component.closed, 'emit');
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('support.update', [{
      enabled: true,
      name: 'Jhon Smith',
      title: 'Cannot connect',
      email: 'test-user@test-user.com',
      phone: '+777-77-77-77',
      secondary_name: 'Zepp Karlsen',
      secondary_title: 'Cannot connect',
      secondary_email: 'test-user@test-user.com',
      secondary_phone: '+999999999',
    }]);
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('blocks Save on an empty required field or an invalid email', async () => {
    await (await getInput('Secondary Email')).setValue('not-an-email');
    expect(spectator.component.canSubmit()).toBe(false);

    await (await getInput('Secondary Email')).setValue('second@example.com');
    expect(spectator.component.canSubmit()).toBe(true);

    await (await getInput('Phone Number')).setValue('');
    expect(spectator.component.canSubmit()).toBe(false);
  });

  it('disables form when support is not available', async () => {
    spectator.inject(MockApiService).mockCall('support.is_available', false);
    spectator.component.ngOnInit();
    spectator.detectChanges();

    expect(spectator.component.canSubmit()).toBe(false);
    expect(await (await getInput('Name')).isDisabled()).toBe(true);
    expect(await (await getCheckbox()).isDisabled()).toBe(true);
  });
});
