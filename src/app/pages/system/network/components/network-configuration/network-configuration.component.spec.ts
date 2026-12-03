import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  TnCheckboxHarness, TnFormFieldHarness, TnRadioHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NetworkActivityType } from 'app/enums/network-activity-type.enum';
import { NetworkConfiguration, NetworkConfigurationActivity } from 'app/interfaces/network-configuration.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LanguageService } from 'app/modules/language/language.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { NetworkConfigurationComponent } from 'app/pages/system/network/components/network-configuration/network-configuration.component';
import { SystemGeneralService } from 'app/services/system-general.service';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { selectIsEnterprise } from 'app/store/system-info/system-info.selectors';

describe('NetworkConfigurationComponent', () => {
  let spectator: Spectator<NetworkConfigurationComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const createComponent = createComponentFactory({
    component: NetworkConfigurationComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('network.configuration.activity_choices', [
          ['acme', 'ACME'],
          ['catalog', 'Catalog(s) information'],
          ['cloud_sync', 'Cloud sync'],
        ]),
        mockCall('network.configuration.config', {
          activity: {
            activities: [],
            type: NetworkActivityType.Deny,
          } as NetworkConfigurationActivity,
          domain: 'local',
          domains: [] as string[],
          hostname: 'truenas',
          hostname_local: 'truenas',
          hosts: [] as string[],
          httpproxy: '',
          id: 1,
          ipv4gateway: '',
          ipv6gateway: '',
          nameserver1: '',
          nameserver2: '',
          nameserver3: '',
          service_announcement: {
            mdns: true,
            netbios: false,
            wsd: true,
          },
          state: {
            ipv4gateway: '192.168.30.2',
            ipv6gateway: '',
            nameserver1: '',
            nameserver2: '',
            nameserver3: '',
          },
        } as NetworkConfiguration as unknown as CallResponse<WebUiApiDirectory, 'network.configuration.config'>),
        mockCall('network.configuration.update', null),
      ]),
      mockProvider(FormErrorHandlerService),
      mockProvider(DialogService),
      mockProvider(Router),
      mockProvider(LanguageService),
      mockProvider(SystemGeneralService),
      provideMockStore({
        initialState: {
          systemInfo: {
            systemInfo: null,
            entitlementFacts: null,
            isIxHardware: false,
            buildYear: 2024,
          },
        },
      }),
      mockAuth(),
    ],
  });

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
  });

  it('loads and shows current network global configuration when form is opened', async () => {
    const hostname = await getField('Hostname');
    const domain = await getField('Domain');
    const ipv4gateway = await getField('IPv4 Default Gateway');
    const netbios = await loader.getHarness(TnCheckboxHarness.with({ label: 'NetBIOS-NS' }));
    const mdns = await loader.getHarness(TnCheckboxHarness.with({ label: 'mDNS' }));
    const wsd = await loader.getHarness(TnCheckboxHarness.with({ label: 'WS-Discovery' }));
    const inheritDhcp = await loader.getHarness(TnCheckboxHarness.with({ label: 'Inherit domain from DHCP' }));
    const allowAllOption = await loader.getHarness(TnRadioHarness.with({ label: 'Allow All' }));

    expect(await hostname.getValue()).toBe('truenas');
    expect(await domain.getValue()).toBe('local');
    expect(await ipv4gateway.getValue()).toBe('192.168.30.2');
    expect(await netbios.isChecked()).toBe(false);
    expect(await mdns.isChecked()).toBe(true);
    expect(await wsd.isChecked()).toBe(true);
    expect(await inheritDhcp.isChecked()).toBe(false);
    expect(await allowAllOption.isChecked()).toBe(true);
  });

  it('shows outbound_network_value select when outbound_network_activity is changed', async () => {
    // The outbound_network_value select is the only tn-select in this form and is rendered
    // only for the "Allow/Deny Specific" activities, so its presence is asserted via harness count.
    expect(await loader.getAllHarnesses(TnSelectHarness)).toHaveLength(0);

    const allowSpecificOption = await loader.getHarness(TnRadioHarness.with({ label: 'Allow Specific' }));
    await allowSpecificOption.check();

    expect(await loader.getAllHarnesses(TnSelectHarness)).toHaveLength(1);
  });

  it('saves network global configuration when saved is pressed', async () => {
    await (await getField('Hostname')).setValue('truenas01');

    const netbios = await loader.getHarness(TnCheckboxHarness.with({ label: 'NetBIOS-NS' }));
    await netbios.check();

    await (await getField('IPv4 Default Gateway')).setValue('');

    const allowSpecificOption = await loader.getHarness(TnRadioHarness.with({ label: 'Allow Specific' }));
    await allowSpecificOption.check();

    const services = await loader.getHarness(TnSelectHarness);
    await services.selectOption('Cloud sync');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith(
      'network.configuration.update',
      [{
        activity: {
          activities: ['cloud_sync'],
          type: NetworkActivityType.Allow,
        },
        domain: 'local',
        domains: [],
        hostname: 'truenas01',
        hosts: [],
        httpproxy: '',
        ipv4gateway: '',
        ipv6gateway: '',
        nameserver1: '',
        nameserver2: '',
        nameserver3: '',
        service_announcement: {
          mdns: true,
          netbios: true,
          wsd: true,
        },
      }],
    );
  });

  it('saves activity as ALLOW with activities = [] when "Deny All" is selected', async () => {
    const denyAllOption = await loader.getHarness(TnRadioHarness.with({ label: 'Deny All' }));
    await denyAllOption.check();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith(
      'network.configuration.update',
      [
        expect.objectContaining({
          activity: {
            activities: [],
            type: NetworkActivityType.Allow,
          },
        }),
      ],
    );
  });

  it('disables Domain and saves it empty when it is inherited from DHCP', async () => {
    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Inherit domain from DHCP' }))).check();

    expect(await (await getField('Domain')).isDisabled()).toBe(true);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith(
      'network.configuration.update',
      [expect.objectContaining({ domain: '' })],
    );
    expect(api.call).not.toHaveBeenCalledWith(
      'network.configuration.update',
      [expect.objectContaining({ inherit_dhcp: expect.anything() })],
    );
  });

  it('blocks Save on a gateway of the wrong IP family', async () => {
    await (await getField('IPv4 Default Gateway')).setValue('fe80::1');

    expect(spectator.component.canSubmit()).toBe(false);
  });

  describe('HA hostname fields', () => {
    /**
     * These are gated on `failover.licensed` alone. Product type used to wrap that check, so
     * an HA pair on non-appliance hardware — a licensed Mini, or any system where product type
     * now reports COMMUNITY_EDITION — never reached it and lost both fields.
     */
    it('shows the HA hostname fields on an HA-licensed system that is not appliance hardware', async () => {
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectIsHaLicensed, true);
      store$.overrideSelector(selectIsEnterprise, false);
      store$.refreshState();

      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      expect(await loader.getHarnessOrNull(TnFormFieldHarness.with({ label: 'Hostname (TrueNAS Controller 2)' })))
        .not.toBeNull();
    });

    it('sends the HA hostnames on an HA-licensed system', async () => {
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectIsHaLicensed, true);
      store$.refreshState();

      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      await spectator.fixture.whenStable();

      await (await getField('Hostname (TrueNAS Controller 2)')).setValue('truenas-b');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith(
        'network.configuration.update',
        [expect.objectContaining({ hostname_b: 'truenas-b', hostname_virtual: null })],
      );
    });

    it('hides the HA hostname fields when the system is not HA licensed', async () => {
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectIsHaLicensed, false);
      store$.refreshState();

      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      expect(await loader.getHarnessOrNull(TnFormFieldHarness.with({ label: 'Hostname (TrueNAS Controller 2)' })))
        .toBeNull();
    });
  });
});
