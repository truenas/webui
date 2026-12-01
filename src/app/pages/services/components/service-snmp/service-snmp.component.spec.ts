import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ServiceSnmpComponent } from './service-snmp.component';

type SnmpConfig = CallResponse<WebUiApiDirectory, 'snmp.config'>;

describe('ServiceSnmpComponent', () => {
  let spectator: Spectator<ServiceSnmpComponent>;
  let api: ApiService;
  let loader: HarnessLoader;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const hasField = async (label: string): Promise<boolean> => (await loader.getAllHarnesses(
    TnFormControlHarness.with({ label }),
  )).length > 0;

  const createComponent = createRoutingFactory({
    component: ServiceSnmpComponent,
    routes: [],
    providers: [
      mockProvider(DialogService),
      mockApi([
        mockCall('snmp.update', {} as SnmpConfig),
        mockCall('snmp.config', {
          location: 'My location',
          contact: 'test@truenas.org',
          community: 'gated',
          v3: true,
          v3_username: 'john',
          v3_authtype: 'MD5',
          v3_password: '12345678',
          v3_privproto: 'AES',
          v3_privpassphrase: '87654321',
          options: 'leave_pidfile=true',
          zilstat: true,
        } as SnmpConfig),
      ]),
      ...ixFormTestingProviders(),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    api = spectator.inject(ApiService);
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('blocks Save when the initial config load fails', async () => {
    expect(spectator.component.canSubmit()).toBe(true);

    const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal')
      .mockReturnValue(of(true));
    spectator.inject(MockApiService).mockCallError('snmp.config');

    // A fresh instance rather than a second `ngOnInit()` on the one from `beforeEach`:
    // re-initialising an already-initialised form re-runs the config load,
    // so the assertion would hinge on double-init being harmless.
    const failed = TestBed.createComponent(ServiceSnmpComponent);
    failed.detectChanges();
    await failed.whenStable();

    expect(showErrorModal).toHaveBeenCalled();
    // `hasLoadFailed` is what the panel reads (for its banner) and what `<ix-form>`'s
    // extraDisabled is bound to; that binding blocking Save is covered in the ix-form spec.
    expect(failed.componentInstance.hasLoadFailed()).toBe(true);
    expect(failed.componentInstance.canSubmit()).toBe(false);
  });

  it('loads and shows current SNMP settings', async () => {
    expect(api.call).toHaveBeenCalledWith('snmp.config');

    expect(await (await getField('Location')).getValue()).toBe('My location');
    expect(await (await getField('Contact')).getValue()).toBe('test@truenas.org');
    expect(await (await getField('Community')).getValue()).toBe('gated');

    expect(await (await getCheckbox('SNMP v3 Support')).isChecked()).toBe(true);
    expect(await (await getField('Username')).getValue()).toBe('john');
    expect(await (await getField('Authentication Type')).getValue()).toBe('MD5');
    expect(await (await getField('Password')).getValue()).toBe('12345678');
    expect(await (await getField('Privacy Protocol')).getValue()).toBe('AES');
    expect(await (await getField('Privacy Passphrase')).getValue()).toBe('87654321');

    expect(await (await getField('Auxiliary Parameters')).getValue()).toBe('leave_pidfile=true');
    expect(await (await getCheckbox('Expose zilstat via SNMP')).isChecked()).toBe(true);
  });

  it('saves SNMP settings when form is submitted', async () => {
    await (await getField('Location')).setValue('New location');
    await (await getField('Contact')).setValue('contact@truenas.org');
    await (await getField('Community')).setValue('public');

    await (await getField('Username')).setValue('will');
    await (await getField('Authentication Type')).setValue('SHA');
    await (await getField('Password')).setValue('abcd1234');
    await (await getField('Privacy Protocol')).setValue('DES');
    await (await getField('Privacy Passphrase')).setValue('4321dcba');

    await (await getField('Auxiliary Parameters')).setValue('leave_pidfile=false');
    await (await getCheckbox('Expose zilstat via SNMP')).uncheck();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('snmp.update', [{
      location: 'New location',
      contact: 'contact@truenas.org',
      community: 'public',

      v3: true,
      v3_username: 'will',
      v3_authtype: 'SHA',
      v3_password: 'abcd1234',
      v3_privproto: 'DES',
      v3_privpassphrase: '4321dcba',

      options: 'leave_pidfile=false',
      zilstat: false,
    }]);
  });

  it('submits an empty authentication type when the selection is cleared', async () => {
    await (await getField('Authentication Type')).setValue('--');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('snmp.update', [
      expect.objectContaining({ v3_authtype: '' }),
    ]);
  });

  it('does not show v3 fields if SNMP v3 Support checkbox is off', async () => {
    await (await getCheckbox('SNMP v3 Support')).uncheck();

    expect(await hasField('Username')).toBe(false);
    expect(await hasField('Password')).toBe(false);
    expect(await hasField('Privacy Passphrase')).toBe(false);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('snmp.update', [
      expect.objectContaining({
        v3: false,
        v3_username: '',
        v3_authtype: '',
        v3_password: '',
        v3_privproto: null,
        v3_privpassphrase: '',
      }),
    ]);
  });
});
