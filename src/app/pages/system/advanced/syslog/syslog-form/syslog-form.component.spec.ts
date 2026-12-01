import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnButtonHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { SyslogLevel, SyslogTransport } from 'app/enums/syslog.enum';
import { AdvancedConfig } from 'app/interfaces/advanced-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { SyslogFormComponent } from 'app/pages/system/advanced/syslog/syslog-form/syslog-form.component';
import { selectAdvancedConfig } from 'app/store/system-config/system-config.selectors';

describe('SyslogFormComponent', () => {
  let spectator: Spectator<SyslogFormComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const config = {
    fqdn_syslog: true,
    sysloglevel: SyslogLevel.Error,
    syslog_audit: false,
    syslogservers: [
      { host: 'existing.server.com', transport: SyslogTransport.Udp },
    ],
  } as AdvancedConfig;

  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => {
    return loader.getHarness(TnCheckboxHarness.with({ label }));
  };
  const getFields = (label: string): Promise<TnFormControlHarness[]> => {
    return loader.getAllHarnesses(TnFormControlHarness.with({ label }));
  };
  const getAddButton = (): Promise<TnButtonHarness | null> => {
    return loader.getHarnessOrNull(TnButtonHarness.with({ label: /Add Syslog Server/ }));
  };
  const getRemoveButtons = (): Promise<TnButtonHarness[]> => {
    return loader.getAllHarnesses(TnButtonHarness.with({ label: 'Remove Server' }));
  };

  async function save(): Promise<void> {
    spectator.component.submit();
    await spectator.fixture.whenStable();
  }

  const createComponent = createComponentFactory({
    component: SyslogFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('system.advanced.syslog_certificate_choices', {
          1: 'Certificate 1',
          2: 'Certificate 2',
        }),
        mockCall('system.advanced.update', null),
      ]),
      mockProvider(DialogService),
      provideMockStore({
        selectors: [{
          selector: selectAdvancedConfig,
          // Frozen, as NgRx freezes store state in dev mode: rows must be copied into the model.
          value: Object.freeze({
            ...config,
            syslogservers: Object.freeze(config.syslogservers.map((server) => Object.freeze({ ...server }))),
          }),
        }],
      }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
  });

  it('loads current settings for syslog form and shows them', async () => {
    expect(await (await getCheckbox('Use FQDN for Logging')).isChecked()).toBe(true);
    expect(await (await getFields('Syslog Level'))[0].getValue()).toBe('Error');
    expect(await (await getCheckbox('Include Audit Logs')).isChecked()).toBe(false);
    expect(await (await getFields('Host'))[0].getValue()).toBe('existing.server.com');
    expect(await (await getFields('Transport'))[0].getValue()).toBe('UDP');
    expect(await getFields('TLS Certificate')).toHaveLength(0);
  });

  it('saves advanced config when form is submitted', async () => {
    await (await getCheckbox('Use FQDN for Logging')).uncheck();
    await (await getFields('Syslog Level'))[0].setValue('Info');
    await (await getCheckbox('Include Audit Logs')).check();

    await save();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update', [{
      fqdn_syslog: false,
      sysloglevel: SyslogLevel.Info,
      syslog_audit: true,
      syslogservers: [
        { host: 'existing.server.com', transport: SyslogTransport.Udp, tls_certificate: null },
      ],
    }]);
  });

  it('leaves out servers without a host on save', async () => {
    await (await getAddButton()).click();

    await save();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update', [
      expect.objectContaining({
        syslogservers: [
          { host: 'existing.server.com', transport: SyslogTransport.Udp, tls_certificate: null },
        ],
      }),
    ]);
  });

  it('requires a TLS certificate only while the transport is TLS, and saves it as a number', async () => {
    await (await getAddButton()).click();
    await (await getFields('Host'))[1].setValue('tls.server.com');
    await (await getFields('Transport'))[1].setValue('TLS');

    expect(await getFields('TLS Certificate')).toHaveLength(1);
    expect(spectator.component.canSubmit()).toBe(false);

    await (await getFields('Transport'))[1].setValue('TCP');
    expect(await getFields('TLS Certificate')).toHaveLength(0);
    expect(spectator.component.canSubmit()).toBe(true);

    await (await getFields('Transport'))[1].setValue('TLS');
    await (await getFields('TLS Certificate'))[0].setValue('Certificate 2');
    expect(spectator.component.canSubmit()).toBe(true);

    await save();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update', [
      expect.objectContaining({
        syslogservers: [
          { host: 'existing.server.com', transport: SyslogTransport.Udp, tls_certificate: null },
          { host: 'tls.server.com', transport: SyslogTransport.Tls, tls_certificate: 2 },
        ],
      }),
    ]);
  });

  it('allows at most two servers, and any of them can be removed', async () => {
    expect(await getRemoveButtons()).toHaveLength(1);

    await (await getAddButton()).click();
    await (await getFields('Host'))[1].setValue('second.server.com');

    expect(await getAddButton()).toBeNull();
    expect(spectator.query('.server-limit-message')).toHaveText('Maximum of 2 syslog servers allowed');

    await (await getRemoveButtons())[0].click();
    expect(await (await getFields('Host'))[0].getValue()).toBe('second.server.com');
    expect(await getAddButton()).not.toBeNull();

    await (await getRemoveButtons())[0].click();
    expect(await getFields('Host')).toHaveLength(0);
    expect(await getRemoveButtons()).toHaveLength(0);
  });

  it('allows configuration with no syslog servers', async () => {
    await (await getRemoveButtons())[0].click();

    await save();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update', [
      expect.objectContaining({ syslogservers: [] }),
    ]);
  });
});
