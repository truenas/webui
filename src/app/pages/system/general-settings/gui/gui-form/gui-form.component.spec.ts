import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import { TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { BehaviorSubject, of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { SystemGeneralConfig } from 'app/interfaces/system-config.interface';
import { SystemSecurityConfig } from 'app/interfaces/system-security-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  WithManageCertificatesLinkComponent,
} from 'app/modules/forms/controls/with-manage-certificates-link/with-manage-certificates-link.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { ConnectionService } from 'app/modules/websocket/connection.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { GuiFormComponent } from 'app/pages/system/general-settings/gui/gui-form/gui-form.component';
import { SystemGeneralService } from 'app/services/system-general.service';
import { WebSocketStatusService } from 'app/services/websocket-status.service';
import { selectGeneralConfig } from 'app/store/system-config/system-config.selectors';

describe('GuiFormComponent', () => {
  let spectator: Spectator<GuiFormComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );

  const mockSystemGeneralConfig = {
    usage_collection: false,
    ui_address: ['0.0.0.0'] as SystemGeneralConfig['ui_address'],
    ui_v6address: ['::'] as SystemGeneralConfig['ui_v6address'],
    ui_port: 80,
    ui_httpsport: 443,
    ui_httpsredirect: false,
    ui_httpsprotocols: ['TLSv1.2', 'TLSv1.3'],
    ui_consolemsg: false,
    ui_certificate: 1,
  } as SystemGeneralConfig;
  let generalConfig = mockSystemGeneralConfig;

  const createComponent = createComponentFactory({
    component: GuiFormComponent,
    imports: [
      WithManageCertificatesLinkComponent,
    ],
    providers: [
      DialogService,
      mockApi([
        mockCall('system.general.update', mockSystemGeneralConfig),
        mockCall('system.general.ui_restart', null),
        mockCall('system.security.config', {
          enable_gpos_stig: false,
        } as SystemSecurityConfig as unknown as CallResponse<WebUiApiDirectory, 'system.security.config'>),
      ]),
      mockProvider(ConnectionService),
      mockProvider(WebSocketStatusService),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(SystemGeneralService, {
        uiCertificateOptions: () => of({ 1: 'freenas_default' }),
        ipChoicesv4: () => of({ '0.0.0.0': '0.0.0.0' }),
        ipChoicesv6: () => of({ '::': '::' }),
        uiHttpsProtocolsOptions: () => of({
          TLSv1: 'TLSv1',
          'TLSv1.1': 'TLSv1.1',
          'TLSv1.2': 'TLSv1.2',
          'TLSv1.3': 'TLSv1.3',
        }),
      }),
      ...ixFormTestingProviders(),
      provideMockStore({
        selectors: [
          {
            selector: selectGeneralConfig,
            // Read when each test builds its store, so a test can swap the config before the form loads it.
            get value() {
              return generalConfig;
            },
          },
        ],
      }),
      mockWindow({
        location: {
          replace: jest.fn(),
        },
        localStorage: {
          setItem: jest.fn(),
        },
        sessionStorage: {
          getItem: () => 'ix-dark',
          setItem: () => {},
        },
      }),
      mockAuth(),
    ],
  });

  describe('is STIG mode OFF', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
    });

    it('shows current values when form is being edited', async () => {
      expect(await (await getField('GUI SSL Certificate')).getValue()).toBe('freenas_default');
      expect(await (await getField('Web Interface HTTP Port')).getValue()).toBe('80');
      expect(await (await getField('Web Interface HTTPS Port')).getValue()).toBe('443');
      expect(await (await getCheckbox('Web Interface HTTP -> HTTPS Redirect')).isChecked()).toBe(false);
      expect(await (await getCheckbox('Usage collection & UI error reporting')).isChecked()).toBe(false);
      expect(await (await getCheckbox('Show Console Messages')).isChecked()).toBe(false);
      expect(await (await getField('HTTPS Protocols')).getValue()).toBe('TLSv1.2, TLSv1.3');
      expect(await (await getField('Web Interface IPv4 Address')).getValue()).toBe('0.0.0.0');
      expect(await (await getField('Web Interface IPv6 Address')).getValue()).toBe('::');
    });

    it('sends an update payload to websocket and closes modal when save is pressed', async () => {
      await (await getCheckbox('Show Console Messages')).check();
      await (await getCheckbox('Usage collection & UI error reporting')).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        {
          ...mockSystemGeneralConfig,
          ui_certificate: 1,
          ui_consolemsg: true,
          usage_collection: true,
        },
      ]);
    });

    it('blocks Save on a port out of range or no HTTPS protocol', async () => {
      expect(spectator.component.canSubmit()).toBe(true);

      await (await getField('Web Interface HTTP Port')).setValue('65536');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getField('Web Interface HTTP Port')).setValue('8080');
      expect(spectator.component.canSubmit()).toBe(true);

      // Certificate, IPv4, IPv6, then HTTPS Protocols.
      const protocolsSelect = (await loader.getAllHarnesses(TnSelectHarness))[3];
      // Picking a selected option of a multiple select unpicks it.
      await protocolsSelect.selectOption('TLSv1.2');
      await protocolsSelect.selectOption('TLSv1.3');
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('shows confirm dialog if HTTPS redirect is enabled', async () => {
      const wsStatus = spectator.inject(WebSocketStatusService);
      Object.defineProperty(wsStatus, 'isConnected$', {
        get: jest.fn(() => new BehaviorSubject(true)),
      });

      await (await getCheckbox('Web Interface HTTP -> HTTPS Redirect')).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const dialog = spectator.inject(DialogService);
      expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Enable HTTPS Redirect',
      }));
    });

    it('shows confirm dialog if service restart is needed and restarts it', async () => {
      const wsStatus = spectator.inject(WebSocketStatusService);
      Object.defineProperty(wsStatus, 'isConnected$', {
        get: jest.fn(() => new BehaviorSubject(true)),
      });

      await (await getCheckbox('Web Interface HTTP -> HTTPS Redirect')).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const dialog = spectator.inject(DialogService);
      expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Restart Web Service',
      }));
      expect(api.call).toHaveBeenCalledWith('system.general.ui_restart');
    });
  });

  describe('without a UI certificate or a usage collection choice', () => {
    beforeEach(() => {
      generalConfig = { ...mockSystemGeneralConfig, ui_certificate: null, usage_collection: null };
    });

    afterEach(() => {
      generalConfig = mockSystemGeneralConfig;
    });

    it('loads with the certificate empty and usage collection off', async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      expect(await (await getField('GUI SSL Certificate')).getValue()).toBe('');
      expect(await (await getCheckbox('Usage collection & UI error reporting')).isChecked()).toBe(false);
      expect(await (await getField('Web Interface HTTP Port')).getValue()).toBe('80');
      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('is STIG mode ON', () => {
    beforeEach(() => {
      spectator = createComponent({
        providers: [
          mockProvider(ApiService, {
            call: jest.fn((method: string) => {
              if (method === 'system.security.config') {
                return of({ enable_gpos_stig: true });
              }
              return of(null);
            }),
          }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
    });

    it('disables usage_collection control when GPOS STIG is enabled', async () => {
      expect(await (await getCheckbox('Usage collection & UI error reporting')).isDisabled()).toBe(true);
    });

    it('does not include usage_collection in update payload', async () => {
      await (await getCheckbox('Web Interface HTTP -> HTTPS Redirect')).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        expect.not.objectContaining({ usage_collection: expect.anything() }),
      ]);
    });
  });
});
