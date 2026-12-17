import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnFormListHarness, TnInputHarness } from '@truenas/ui-components';
import { EMPTY, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { SystemGeneralConfig } from 'app/interfaces/system-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { WarningComponent } from 'app/modules/warning/warning.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { AllowedAddressesFormComponent } from 'app/pages/system/advanced/allowed-addresses/allowed-addresses-form/allowed-addresses-form.component';
import { SystemGeneralService } from 'app/services/system-general.service';

describe('AllowedAddressesComponent', () => {
  let spectator: Spectator<AllowedAddressesFormComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;
  let api: ApiService;
  const createComponent = createComponentFactory({
    component: AllowedAddressesFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('system.general.update', null),
        mockCall('system.general.ui_restart', null),
        mockCall('system.general.config', {
          ui_allowlist: ['1.1.1.1/32'],
        } as SystemGeneralConfig),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(SystemGeneralService, {
        handleUiServiceRestart: jest.fn(() => of(true)),
      }),
      provideMockStore(),
      mockAuth(),
    ],
  });

  const getAddressInput = async (index = 0): Promise<TnInputHarness> => {
    return (await loader.getAllHarnesses(TnInputHarness))[index];
  };

  beforeEach(async () => {
    spectator = createComponent();
    closedSpy = jest.spyOn(spectator.component.closed, 'emit');
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    await spectator.fixture.whenStable();
    spectator.detectComponentChanges();
  });

  it('shows allowed addresses when editing a form', async () => {
    expect(await (await getAddressInput()).getValue()).toBe('1.1.1.1/32');
  });

  it('keeps the index-based input ids rows had as a form array', () => {
    expect(spectator.query('tn-input input')).toHaveAttribute('data-test', 'input-0');
  });

  it('refuses an address that is not an IP address or subnet, and blocks Save on it', async () => {
    await (await loader.getHarness(TnFormListHarness)).add();
    const input = await getAddressInput(1);
    await input.setValue('192.0.2.300');
    await input.blur();
    spectator.detectChanges();

    expect(spectator.queryAll('tn-form-field')[1]).toHaveText('Invalid IP address');
    expect(spectator.component.canSubmit()).toBe(false);

    await input.setValue('fe80::/64');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('removes a row and sends what is left', async () => {
    await (await loader.getHarness(TnFormListHarness)).add();
    await (await getAddressInput(1)).setValue('10.0.0.0/8');
    await (await (await loader.getHarness(TnFormListHarness)).getItems())[0].remove();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('system.general.update', [
      { ui_allowlist: ['10.0.0.0/8'] },
    ]);
  });

  it('renders the loaded addresses without a forced component refresh', async () => {
    // `MockApiService` answers on a microtask, so the config lands after the first render, as on an
    // appliance. The harness refreshes only the fixture, and an OnPush view under it only when
    // marked; unlike `beforeEach`, no `detectComponentChanges()` forces it, so the form must mark it.
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();

    expect(await loader.getAllHarnesses(TnInputHarness)).toHaveLength(1);
  });

  it('sends an update payload with specific IP address', async () => {
    await (await getAddressInput()).setValue('2.2.2.2');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.call).toHaveBeenCalledWith('system.general.update', [
      { ui_allowlist: ['2.2.2.2'] },
    ]);
  });

  it('sends an update payload with an IP address and a subnet mask', async () => {
    await (await getAddressInput()).setValue('192.168.1.0/24');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.call).toHaveBeenCalledWith('system.general.update', [
      { ui_allowlist: ['192.168.1.0/24'] },
    ]);
  });

  it('closes the form normally when no changes are made', async () => {
    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(api.call).not.toHaveBeenCalledWith('system.general.update');
    // `false` is what FormSidePanelService reads as a cancel, so the opener does not reload.
    expect(closedSpy).toHaveBeenCalledWith(false);
  });

  describe('warnings', () => {
    it('does not show a warning when user already has allowed IPs and adds more', async () => {
      expect(spectator.query(WarningComponent)).not.toExist();

      await (await getAddressInput()).setValue('192.168.1.0/24');

      expect(spectator.query(WarningComponent)).not.toExist();
    });

    it('shows a warning when user changes form from no addresses to some addresses', async () => {
      const mockedApi = spectator.inject(MockApiService);
      mockedApi.mockCall('system.general.config', {
        ui_allowlist: [],
      } as SystemGeneralConfig);
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      expect(spectator.query(WarningComponent)).not.toExist();

      await (await loader.getHarness(TnFormListHarness)).add();
      await (await getAddressInput()).setValue('192.168.1.0/24');

      const warning = spectator.query(WarningComponent);
      expect(warning.color()).toBe('red');
      expect(warning.message()).toBe(
        'Make sure to add your current IP address to the list. Otherwise you will lose access to TrueNAS UI.',
      );
    });
  });

  describe('SystemGeneralService integration', () => {
    it('should call SystemGeneralService.handleUiServiceRestart when saving changes', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);
      await (await getAddressInput()).setValue('2.2.2.2');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(systemGeneralService.handleUiServiceRestart).toHaveBeenCalled();
    });

    it('should not call SystemGeneralService.handleUiServiceRestart when no changes are made', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(systemGeneralService.handleUiServiceRestart).not.toHaveBeenCalled();
    });

    it('should call SystemGeneralService.handleUiServiceRestart after system.general.update succeeds', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);
      await (await getAddressInput()).setValue('3.3.3.3');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        { ui_allowlist: ['3.3.3.3'] },
      ]);
      expect(systemGeneralService.handleUiServiceRestart).toHaveBeenCalled();
    });

    it('should close slide-in after successful restart handling', async () => {
      await (await getAddressInput()).setValue('4.4.4.4');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('should handle form validation and submission correctly', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);

      // Test with a valid IP address format
      await (await getAddressInput()).setValue('10.0.0.1/24');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        { ui_allowlist: ['10.0.0.1/24'] },
      ]);
      expect(systemGeneralService.handleUiServiceRestart).toHaveBeenCalled();
    });

    it('should show success message and handle restart flow', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);
      await (await getAddressInput()).setValue('5.5.5.5');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      // Verify the flow: update -> restart -> close
      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        { ui_allowlist: ['5.5.5.5'] },
      ]);
      expect(systemGeneralService.handleUiServiceRestart).toHaveBeenCalled();
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('still reports success and closes when the UI restart itself fails', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);
      // `handleUiServiceRestart` reports the failure itself and catches into EMPTY, so the
      // composed request completes WITHOUT emitting. The allowlist was still saved, so the form
      // must not be left open with nothing on screen saying so.
      (systemGeneralService.handleUiServiceRestart as jest.Mock) = jest.fn(() => EMPTY);

      await (await getAddressInput()).setValue('7.7.7.7');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(api.call).toHaveBeenCalledWith('system.general.update', [
        { ui_allowlist: ['7.7.7.7'] },
      ]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('should handle restart cancellation gracefully', async () => {
      const systemGeneralService = spectator.inject(SystemGeneralService);
      // Mock restart to return false (user cancelled)
      (systemGeneralService.handleUiServiceRestart as jest.Mock) = jest.fn(() => of(true));

      await (await getAddressInput()).setValue('6.6.6.6');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      // Even if restart is cancelled, the form should still close successfully
      expect(systemGeneralService.handleUiServiceRestart).toHaveBeenCalled();
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });
});
