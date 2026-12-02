import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { StoreModule } from '@ngrx/store';
import { CallResponse } from '@truenas/api-client';
import {
  TnCheckboxHarness, TnRadioHarness,
} from '@truenas/ui-components';
import { throwError } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { IpmiChassisIdentifyState, IpmiIpAddressSource } from 'app/enums/ipmi.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { Ipmi, IpmiChassis } from 'app/interfaces/ipmi.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  SidePanelFooterMenu,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { IpmiFormComponent } from 'app/pages/system/network/components/ipmi-card/ipmi-form/ipmi-form.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { RedirectService } from 'app/services/redirect.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { haInfoReducer } from 'app/store/ha-info/ha-info.reducer';
import { haInfoStateKey } from 'app/store/ha-info/ha-info.selectors';
import { systemInfoReducer } from 'app/store/system-info/system-info.reducer';
import { systemInfoStateKey } from 'app/store/system-info/system-info.selectors';

describe('IpmiFormComponent', () => {
  let spectator: Spectator<IpmiFormComponent>;
  let loader: HarnessLoader;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  // DHCP disables the address field, so the address is typed before DHCP is checked.
  const setIpAddress = async (address: string): Promise<void> => {
    await (await getField('IPv4 Address')).setValue(address);
  };
  const isManageDisabled = (): boolean | undefined => spectator.component.footerMenu().items
    .find((item) => item.testId === 'manage-ipmi')!.disabled?.();

  const createComponent = createComponentFactory({
    component: IpmiFormComponent,
    imports: [
      StoreModule.forRoot({
        [haInfoStateKey]: haInfoReducer,
        [systemInfoStateKey]: systemInfoReducer,
      }, {
        initialState: {
          [haInfoStateKey]: {
            haStatus: {
              hasHa: true,
              reasons: [],
            },
            isHaLicensed: true,
          },
          [systemInfoStateKey]: {
            systemInfo: null,
            entitlementFacts: null,
            isIxHardware: false,
            buildYear: 2024,
          },
        },
      }),
    ],
    providers: [
      ...ixFormTestingProviders(),
      mockProvider(SystemGeneralService),
      mockProvider(RedirectService),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockCall('failover.licensed', true),
        mockCall('failover.node', 'A'),
        mockCall('ipmi.lan.update', {
          channel: 1,
          ip_address_source: IpmiIpAddressSource.Static,
          default_gateway_ip_address: '10.220.0.2',
          id: 1,
          ip_address: '10.220.15.115',
          subnet_mask: '255.255.240.0',
        } as Ipmi as unknown as CallResponse<WebUiApiDirectory, 'ipmi.lan.update'>),
        mockCall('ipmi.chassis.info', {
          chassis_identify_state: IpmiChassisIdentifyState.Off,
        } as IpmiChassis as unknown as CallResponse<WebUiApiDirectory, 'ipmi.chassis.info'>),
        mockCall('ipmi.chassis.identify', null),
        mockCall('ipmi.lan.query', (params) => {
          if (params?.[0]?.['ipmi-options']?.['query-remote']) {
            return [{
              channel: 1,
              ip_address_source: IpmiIpAddressSource.Static,
              default_gateway_ip_address: '10.220.0.2',
              id: 1,
              ip_address: '10.220.15.115',
              subnet_mask: '255.255.240.0',
              vlan_id_enable: true,
              vlan_id: 3,
            }] as Ipmi[];
          }

          return [{
            channel: 1,
            ip_address_source: IpmiIpAddressSource.Static,
            default_gateway_ip_address: '10.220.0.1',
            id: 1,
            ip_address: '10.220.15.114',
            subnet_mask: '255.255.240.0',
            vlan_id_enable: true,
            vlan_id: 2,
          }] as Ipmi[] as unknown as CallResponse<WebUiApiDirectory, 'ipmi.lan.query'>;
        }),
      ]),
      mockAuth(),
    ],
  });

  async function setupTest(): Promise<void> {
    spectator = createComponent({
      props: { editIpmiId: 1 },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  }

  describe('HA-licensed system', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('loads data with controller radio buttons in the form', async () => {
      const activeController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Active: TrueNAS Controller 1' }),
      );
      const ipaddress = await getField('IPv4 Address');
      const gateway = await getField('IPv4 Default Gateway');
      const netmask = await getField('IPv4 Netmask');
      const vlanId = await getField('VLAN ID');
      const dhcp = await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }));
      const enableVlan = await loader.getHarness(TnCheckboxHarness.with({ label: 'Enable VLAN' }));

      expect(await activeController.isChecked()).toBe(true);
      expect(await ipaddress.getValue()).toBe('10.220.15.114');
      expect(await gateway.getValue()).toBe('10.220.0.1');
      expect(await netmask.getValue()).toBe('255.255.240.0');
      expect(await vlanId.getValue()).toBe('2');
      expect(await dhcp.isChecked()).toBe(false);
      expect(await enableVlan.isChecked()).toBe(true);
    });

    it('loads remote controller data', async () => {
      const standbyController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Standby: TrueNAS Controller 2' }),
      );
      await standbyController.check();

      const ipaddress = await getField('IPv4 Address');
      const gateway = await getField('IPv4 Default Gateway');
      const vlanId = await getField('VLAN ID');

      expect(await standbyController.isChecked()).toBe(true);
      expect(await ipaddress.getValue()).toBe('10.220.15.115');
      expect(await gateway.getValue()).toBe('10.220.0.2');
      expect(await vlanId.getValue()).toBe('3');
    });

    it('disabled ipaddress, gateway, netmask fields if \'DHCP\' is checked', async () => {
      const checkboxDhcp = await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }));
      await checkboxDhcp.check();
      const ipaddress = await getField('IPv4 Address');
      const netmask = await getField('IPv4 Netmask');
      const gateway = await getField('IPv4 Default Gateway');

      expect(await ipaddress.isDisabled()).toBe(true);
      expect(await netmask.isDisabled()).toBe(true);
      expect(await gateway.isDisabled()).toBe(true);
    });

    it('leaves the static address out of the payload with DHCP', async () => {
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }))).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('ipmi.lan.update', [1, {
        dhcp: true,
        vlan: 2,
      }]);
    });

    it('updates controller data and closes modal when save is pressed', async () => {
      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('ipmi.lan.update', [1, {
        dhcp: false,
        ipaddress: '10.220.15.114',
        gateway: '10.220.0.1',
        netmask: '255.255.240.0',
        vlan: 2,
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Successfully saved IPMI settings.');
    });

    it('updates remote controller data and closes modal when save is pressed', async () => {
      const standbyController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Standby: TrueNAS Controller 2' }),
      );
      await standbyController.check();

      const vlanId = await getField('VLAN ID');
      await vlanId.setValue('2');

      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('ipmi.lan.update', [1, {
        dhcp: false,
        ipaddress: '10.220.15.115',
        gateway: '10.220.0.2',
        netmask: '255.255.240.0',
        apply_remote: true,
        vlan: 2,
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Successfully saved IPMI settings.');
    });

    it('updates remote controller data and closes modal when save is pressed with vlan disabled', async () => {
      const standbyController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Standby: TrueNAS Controller 2' }),
      );
      await standbyController.check();

      const enableVlan = await loader.getHarness(TnCheckboxHarness.with({ label: 'Enable VLAN' }));
      await enableVlan.uncheck();

      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('ipmi.lan.update', [1, {
        dhcp: false,
        ipaddress: '10.220.15.115',
        gateway: '10.220.0.2',
        netmask: '255.255.240.0',
        apply_remote: true,
        vlan: null,
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Successfully saved IPMI settings.');
    });
  });

  describe('IPMI lights', () => {
    const flashItem = (): SidePanelFooterMenu['items'][number] | undefined => {
      return spectator.component.footerMenu().items.find((item) => item.testId === 'toggle-identify-light');
    };

    beforeEach(async () => {
      await setupTest();
    });

    it('flashes IPMI light when Flash Identify Light is pressed', () => {
      flashItem()!.onClick();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('ipmi.chassis.identify', [{ verb: OnOff.On }]);
    });

    it('stops flashing IPMI light when Flash Identify Light is pressed again', async () => {
      flashItem()!.onClick();
      await spectator.fixture.whenStable();
      expect(flashItem()!.label).toBe('Stop Flashing');

      flashItem()!.onClick();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('ipmi.chassis.identify', [{ verb: OnOff.Off }]);
    });

    it('flashes IPMI light on remote controller when remote controller is selected', async () => {
      const standbyController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Standby: TrueNAS Controller 2' }),
      );
      await standbyController.check();

      flashItem()!.onClick();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith(
        'ipmi.chassis.identify',
        [{ verb: OnOff.On, apply_remote: true }],
      );
    });

    it('stops flashing IPMI light on remote controller when remote controller is selected', async () => {
      const standbyController = await loader.getHarness(
        TnRadioHarness.with({ label: 'Standby: TrueNAS Controller 2' }),
      );
      await standbyController.check();

      flashItem()!.onClick();
      await spectator.fixture.whenStable();
      flashItem()!.onClick();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith(
        'ipmi.chassis.identify',
        [{ verb: OnOff.Off, apply_remote: true }],
      );
    });
  });

  describe('VLAN validation', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('does not require VLAN ID when Enable VLAN is false', async () => {
      const enableVlanCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Enable VLAN' }));
      await enableVlanCheckbox.uncheck();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('requires VLAN ID while Enable VLAN is checked', async () => {
      const enableVlanCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Enable VLAN' }));
      await enableVlanCheckbox.check();
      await (await getField('VLAN ID')).setValue('');

      expect(spectator.component.canSubmit()).toBe(false);

      await enableVlanCheckbox.uncheck();
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('clears VLAN ID value when Enable VLAN is disabled', async () => {
      const enableVlanCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Enable VLAN' }));
      await (await getField('VLAN ID')).setValue('10');

      await enableVlanCheckbox.uncheck();
      await enableVlanCheckbox.check();

      expect(await (await getField('VLAN ID')).getValue()).toBe('');
    });

    it('blocks Save on a password longer than 20 characters', async () => {
      await (await getField('Password')).setValue('a'.repeat(21));

      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('Manage button functionality', () => {
    const manageItem = (): SidePanelFooterMenu['items'][number] | undefined => {
      return spectator.component.footerMenu().items.find((item) => item.testId === 'manage-ipmi');
    };

    beforeEach(async () => {
      await setupTest();
    });

    it('should be enabled by default with valid static IP', () => {
      expect(manageItem()!.disabled?.()).toBe(false);
    });

    it('should be disabled when IP address is empty', async () => {
      await setIpAddress('');

      expect(isManageDisabled()).toBe(true);
    });

    it('should be disabled when IP address is 0.0.0.0', async () => {
      const ipaddressInput = await getField('IPv4 Address');
      await ipaddressInput.setValue('0.0.0.0');

      expect(manageItem()!.disabled?.()).toBe(true);
    });

    it('should be disabled when IP address is invalid', async () => {
      const ipaddressInput = await getField('IPv4 Address');
      await ipaddressInput.setValue('invalid.ip.address');

      expect(manageItem()!.disabled?.()).toBe(true);
    });

    it('should be enabled with valid IP address in static mode', async () => {
      const ipaddressInput = await getField('IPv4 Address');
      await ipaddressInput.setValue('192.168.1.100');

      expect(manageItem()!.disabled?.()).toBe(false);
    });

    it('should be enabled with valid IP address when DHCP is enabled', async () => {
      await setIpAddress('192.168.1.50');
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }))).check();

      expect(manageItem()!.disabled?.()).toBe(false);
    });

    it('opens the address that was typed', async () => {
      await (await getField('IPv4 Address')).setValue('10.0.0.100');

      manageItem()!.onClick();

      expect(spectator.inject(RedirectService).openWindow).toHaveBeenCalledWith('https://10.0.0.100');
    });

    it('should call redirect service when manage button is clicked', () => {
      const redirectService = spectator.inject(RedirectService);
      const openWindowSpy = jest.spyOn(redirectService, 'openWindow');

      manageItem()!.onClick();

      expect(openWindowSpy).toHaveBeenCalledWith('https://10.220.15.114');
    });
  });

  describe('DHCP to static IP transitions', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('should disable manage button when switching to DHCP with no IP', async () => {
      await setIpAddress('');
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }))).check();

      expect(isManageDisabled()).toBe(true);
    });

    it('should maintain button state when switching from DHCP back to static', async () => {
      await setIpAddress('192.168.1.100');
      const dhcpCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }));
      await dhcpCheckbox.check();
      await dhcpCheckbox.uncheck();

      expect(isManageDisabled()).toBe(false);
    });
  });

  describe('DHCP config with an address', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { editIpmiId: 1 }, detectChanges: false });
      spectator.inject(MockApiService).mockCall('ipmi.lan.query', [{
        channel: 1,
        ip_address_source: IpmiIpAddressSource.UseDhcp,
        ip_address: '192.168.1.200',
        default_gateway_ip_address: '192.168.1.1',
        id: 1,
        subnet_mask: '255.255.255.0',
        vlan_id_enable: false,
        vlan_id: null,
      }] as Ipmi[] as unknown as CallResponse<WebUiApiDirectory, 'ipmi.lan.query'>);
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
    });

    it('shows the address DHCP handed out and keeps Manage enabled for it', async () => {
      expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'DHCP' }))).isChecked()).toBe(true);
      expect(await (await getField('IPv4 Address')).getValue()).toBe('192.168.1.200');
      expect(isManageDisabled()).toBe(false);

      spectator.component.footerMenu().items.find((item) => item.testId === 'manage-ipmi')!.onClick();
      expect(spectator.inject(RedirectService).openWindow).toHaveBeenCalledWith('https://192.168.1.200');
    });
  });

  describe('error handling', () => {
    it('does not change flashing state when identify light request fails', async () => {
      await setupTest();
      const errorHandler = spectator.inject(ErrorHandlerService);
      jest.spyOn(errorHandler, 'showErrorModal').mockReturnValue(undefined);

      jest.spyOn(spectator.inject(ApiService), 'call').mockImplementation((method) => {
        if (method === 'ipmi.chassis.identify') {
          return throwError(() => new Error('IPMI identify failed'));
        }
        throw new Error(`Unexpected method: ${method}`);
      });

      const flashItem = (): SidePanelFooterMenu['items'][number] | undefined => {
        return spectator.component.footerMenu().items.find((item) => item.testId === 'toggle-identify-light');
      };
      flashItem()!.onClick();

      // Label should remain "Flash Identify Light" since the request failed
      expect(flashItem()!.label).toBe('Flash Identify Light');
    });

    it('resets loading state when identify light request fails', async () => {
      await setupTest();
      const errorHandler = spectator.inject(ErrorHandlerService);
      jest.spyOn(errorHandler, 'showErrorModal').mockReturnValue(undefined);

      jest.spyOn(spectator.inject(ApiService), 'call').mockImplementation((method) => {
        if (method === 'ipmi.chassis.identify') {
          return throwError(() => new Error('IPMI identify failed'));
        }
        throw new Error(`Unexpected method: ${method}`);
      });

      const flashItem = (): SidePanelFooterMenu['items'][number] | undefined => {
        return spectator.component.footerMenu().items.find((item) => item.testId === 'toggle-identify-light');
      };
      flashItem()!.onClick();

      // Loading state should be reset after error
      expect(flashItem()!.disabled?.()).toBe(false);
    });
  });

  describe('side-panel footer menu', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('exposes Manage and Flash actions in the footer overflow menu', () => {
      const items = spectator.component.footerMenu().items;
      expect(items.map((item) => item.testId)).toEqual(['manage-ipmi', 'toggle-identify-light']);
    });

    it('flashes the identify light from the footer menu', () => {
      const flashItem = spectator.component.footerMenu().items.find((item) => item.testId === 'toggle-identify-light');
      flashItem!.onClick();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('ipmi.chassis.identify', [{ verb: OnOff.On }]);
    });

    it('opens the management window from the footer menu', () => {
      const manageItem = spectator.component.footerMenu().items.find((item) => item.testId === 'manage-ipmi');
      manageItem!.onClick();

      expect(spectator.inject(RedirectService).openWindow).toHaveBeenCalledWith('https://10.220.15.114');
    });
  });
});
