import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { WidgetInterfaceIpSettingsComponent } from 'app/pages/dashboard/widgets/network/widget-interface-ip/widget-interface-ip-settings/widget-interface-ip-settings.component';

describe('WidgetInterfaceIpSettingsComponent', () => {
  let spectator: Spectator<WidgetInterfaceIpSettingsComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: WidgetInterfaceIpSettingsComponent,
    providers: [
      mockProvider(WidgetSettingsRef, {
        getSettings: jest.fn(),
        updateValidity: jest.fn(),
        updateSettings: jest.fn(),
      }),
      mockProvider(WidgetResourcesService, {
        networkInterfaces$: of({
          isLoading: false,
          error: null,
          value: [{
            id: '1',
            name: 'eth0',
            description: 'Management network',
          }, {
            id: '2',
            name: 'eth1',
            description: '',
          }, {
            id: '3',
            name: 'eth2',
          }],
        }),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    jest.restoreAllMocks();
  });

  it('checks pre-select first option when no settings', async () => {
    const networkInterface = await loader.getHarness(TnSelectHarness);
    const selectedInterface = await networkInterface.getDisplayText();
    expect(selectedInterface).toBe('eth0 (Management network)');
  });

  it('labels interface options with their description when there is one', async () => {
    const networkInterface = await loader.getHarness(TnSelectHarness);
    expect(await networkInterface.getOptions()).toEqual(['eth0 (Management network)', 'eth1', 'eth2']);
  });

  it('reports the pre-selected option to the card editor', () => {
    const settingsRef = spectator.inject(WidgetSettingsRef);

    expect(settingsRef.updateSettings).toHaveBeenLastCalledWith({ interface: '1' });
    expect(settingsRef.updateValidity).toHaveBeenLastCalledWith({});
  });

  it('reports a newly picked option to the card editor', async () => {
    const select = await loader.getHarness(TnSelectHarness);
    await select.selectOption('eth1');

    expect(spectator.inject(WidgetSettingsRef).updateSettings).toHaveBeenLastCalledWith({ interface: '2' });
  });
});
