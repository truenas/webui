import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallParams, CallResponse } from '@truenas/api-client';
import { TnAutocompleteHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { UpsMode, UpsShutdownMode } from 'app/enums/ups-mode.enum';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceUpsComponent } from 'app/pages/services/components/service-ups/service-ups.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

type UpsConfig = CallResponse<WebUiApiDirectory, 'ups.config'>;
type UpsConfigUpdate = CallParams<WebUiApiDirectory, 'ups.update'>[0];

describe('ServiceUpsComponent', () => {
  let spectator: Spectator<ServiceUpsComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  // Both autocompletes have an empty placeholder, so they are told apart by order: in Master mode
  // the Driver field comes before Port or Hostname.
  const getDriver = async (): Promise<TnAutocompleteHarness> => {
    return (await loader.getAllHarnesses(TnAutocompleteHarness))[0];
  };
  const getPort = async (): Promise<TnAutocompleteHarness> => {
    return (await loader.getAllHarnesses(TnAutocompleteHarness)).at(-1);
  };

  const createComponent = createRoutingFactory({
    component: ServiceUpsComponent,
    providers: [
      mockApi([
        mockCall('ups.config', {
          complete_identifier: 'ups@localhost:3',
          driver: 'bcmxcp$PW9315',
          extrausers: '',
          hostsync: 16,
          id: 1,
          identifier: 'ups',
          mode: UpsMode.Master,
          monpwd: '',
          monuser: 'upsmon',
          nocommwarntime: null,
          options: '',
          optionsupsd: '',
          port: '/dev/uhid',
          powerdown: true,
          remotehost: '',
          remoteport: 3456,
          rmonitor: true,
          shutdown: UpsShutdownMode.Battery,
          shutdowncmd: '',
          shutdowntimer: 30,
        } as UpsConfig),
        mockCall('ups.driver_choices', {
          bcmxcp$PW9315: 'Powerware ups 5 PW9315 3-phase (bcmxcp)',
          'bcmxcp$Powerware 9130': 'Eaton ups 5 Powerware 9130 (bcmxcp)',
          'bcmxcp$Powerware 9140': 'Eaton ups 5 Powerware 9140 (bcmxcp)',
          'bcmxcp$R1500 G2': 'HP ups 3 R1500 G2 Serial port (bcmxcp)',
          'bcmxcp$R3000 XR': 'Compaq ups 4 R3000 XR (bcmxcp) / HP ups 4 R3000 XR (bcmxcp)',
          'bcmxcp$R5500 XR': 'Compaq ups 4 R5500 XR (bcmxcp) / HP ups 4 R5500 XR (bcmxcp)',
          'bcmxcp$T750 G2': 'HP ups 3 T750 G2 Serial port (bcmxcp)',
        }),
        mockCall('ups.port_choices', ['/dev/uhid', 'auto']),
        mockCall('ups.update', {} as UpsConfig),
      ]),
      ...ixFormTestingProviders(),
      mockProvider(DialogService),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
  });

  it('blocks Save when the initial config load fails', async () => {
    expect(spectator.component.canSubmit()).toBe(true);

    const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal')
      .mockReturnValue(of(true));
    spectator.inject(MockApiService).mockCallError('ups.config');

    // A fresh instance rather than a second `ngOnInit()` on the one from `beforeEach`:
    // re-initialising an already-initialised form re-runs the config load,
    // so the assertion would hinge on double-init being harmless.
    const failed = TestBed.createComponent(ServiceUpsComponent);
    failed.detectChanges();
    await failed.whenStable();

    expect(showErrorModal).toHaveBeenCalled();
    // `hasLoadFailed` is what the panel reads (for its banner) and what `<ix-form>`'s
    // extraDisabled is bound to; that binding blocking Save is covered in the ix-form spec.
    expect(failed.componentInstance.hasLoadFailed()).toBe(true);
    expect(failed.componentInstance.canSubmit()).toBe(false);
  });

  it('shows current settings for UPS service when form is opened', async () => {
    expect(api.call).toHaveBeenCalledWith('ups.config');

    expect(await (await getField('Identifier')).getValue()).toBe('ups');
    expect(await (await getField('UPS Mode')).getValue()).toBe('Master');

    const driver = await getDriver();
    expect(await driver.getInputValue()).toBe('Powerware ups 5 PW9315 3-phase (bcmxcp)');

    const port = await getPort();
    expect(await port.getInputValue()).toBe('/dev/uhid');

    expect(await (await getField('Monitor User')).getValue()).toBe('upsmon');
    expect(await (await getField('Monitor Password')).getValue()).toBe('');
    expect(await (await getField('Extra Users')).getValue()).toBe('');
    expect(await (await getCheckbox('Remote Monitor')).isChecked()).toBe(true);

    expect(await (await getField('Shutdown Mode')).getValue()).toBe('UPS goes on battery');
    expect(await (await getField('Shutdown Timer')).getValue()).toBe('30');
    expect(await (await getField('Shutdown Command')).getValue()).toBe('');
    expect(await (await getCheckbox('Power Off UPS')).isChecked()).toBe(true);

    expect(await (await getField('No Communication Warning Time')).getValue()).toBe('');
    expect(await (await getField('Host Sync')).getValue()).toBe('16');
    expect(await (await getField('Auxiliary Parameters (ups.conf)')).getValue()).toBe('');
    expect(await (await getField('Auxiliary Parameters (upsd.conf)')).getValue()).toBe('');
  });

  it('sends an update payload to websocket when form is saved', async () => {
    await (await getField('Identifier')).setValue('ups');
    await (await getField('UPS Mode')).setValue('Master');

    const driver = await getDriver();
    await driver.setInputValue('R1500');
    await driver.selectOption('HP ups 3 R1500 G2 Serial port (bcmxcp)');

    const port = await getPort();
    await port.setInputValue('auto');
    await port.selectOption('auto');

    await (await getField('Monitor User')).setValue('upsmon');
    await (await getField('Monitor Password')).setValue('pleasechange');
    await (await getCheckbox('Remote Monitor')).uncheck();

    await (await getField('Shutdown Mode')).setValue('UPS goes on battery');
    await (await getCheckbox('Power Off UPS')).uncheck();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('ups.update', [{
      driver: 'bcmxcp$R1500 G2',
      extrausers: '',
      hostsync: 16,
      identifier: 'ups',
      mode: 'MASTER',
      monpwd: 'pleasechange',
      monuser: 'upsmon',
      nocommwarntime: null,
      options: '',
      optionsupsd: '',
      port: 'auto',
      powerdown: false,
      rmonitor: false,
      shutdown: 'BATT',
      shutdowncmd: '',
      shutdowntimer: 30,
    } as UpsConfigUpdate]);
  });

  // Slave mode is the mirror image of the payload above, and the branch of `handleSubmit` the
  // master-mode test never reaches: the mode watcher enables the remote fields and disables
  // `driver`, and the handler drops whichever key belongs to the other mode.
  it('sends the remote host and port, and no driver, when saved in slave mode', async () => {
    await (await getField('UPS Mode')).setValue('Slave');

    await (await getField('Remote Host')).setValue('10.0.0.5');
    await (await getField('Remote Port')).setValue('3493');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('ups.update', [
      expect.objectContaining({
        mode: UpsMode.Slave,
        remotehost: '10.0.0.5',
        remoteport: 3493,
      }) as UpsConfigUpdate,
    ]);
    expect(api.call).toHaveBeenCalledWith('ups.update', [
      expect.not.objectContaining({ driver: expect.anything() }) as UpsConfigUpdate,
    ]);
  });

  it('allow custom values to be saved as form value for the port autocomplete', async () => {
    const port = await getPort();

    await port.setInputValue('/my-custom-port');
    await port.blur();

    const portValue = await port.getInputValue();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(portValue).toBe('/my-custom-port');
    expect(api.call).toHaveBeenCalledWith('ups.update', [
      expect.objectContaining({ port: '/my-custom-port' }) as UpsConfigUpdate,
    ]);
  });
});
