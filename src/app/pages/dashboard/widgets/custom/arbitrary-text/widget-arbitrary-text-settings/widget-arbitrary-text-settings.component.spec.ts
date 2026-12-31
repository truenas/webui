import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { WidgetArbitraryTextSettings } from 'app/pages/dashboard/widgets/custom/arbitrary-text/widget-arbitrary-text.definition';
import { WidgetArbitraryTextSettingsComponent } from './widget-arbitrary-text-settings.component';

describe('WidgetArbitraryTextSettingsComponent', () => {
  let spectator: Spectator<WidgetArbitraryTextSettingsComponent>;
  let loader: HarnessLoader;
  let settingsRef: WidgetSettingsRef<WidgetArbitraryTextSettings>;

  const createComponent = createComponentFactory({
    component: WidgetArbitraryTextSettingsComponent,
  });

  function setupTest(settings?: WidgetArbitraryTextSettings): void {
    spectator = createComponent({
      providers: [mockProvider(WidgetSettingsRef, { getSettings: () => settings })],
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    settingsRef = spectator.inject(WidgetSettingsRef);
  }

  async function fill(label: string, value: string): Promise<void> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    await control.setValue(value);
  }

  it('reports the required fields as errors for a new card', () => {
    setupTest();

    expect(settingsRef.updateValidity).toHaveBeenLastCalledWith({
      widgetTitle: { required: true },
      widgetText: { required: true },
    });
  });

  it('reports what was typed and clears the errors', async () => {
    setupTest();

    await fill('Card Title', 'Rack 4');
    await fill('Card Text', 'Second floor');
    await fill('Card Subtext', 'Room 12');

    expect(settingsRef.updateSettings).toHaveBeenLastCalledWith({
      widgetTitle: 'Rack 4',
      widgetText: 'Second floor',
      widgetSubText: 'Room 12',
    });
    expect(settingsRef.updateValidity).toHaveBeenLastCalledWith({});
  });

  it('shows the settings of an existing card', async () => {
    setupTest({ widgetTitle: 'Rack 4', widgetText: 'Second floor' });

    const title = await loader.getHarness(TnFormControlHarness.with({ label: 'Card Title' }));
    const subtext = await loader.getHarness(TnFormControlHarness.with({ label: 'Card Subtext' }));
    expect(await title.getValue()).toBe('Rack 4');
    expect(await subtext.getValue()).toBe('');
    expect(settingsRef.updateValidity).toHaveBeenLastCalledWith({});
  });

  it('limits the length of every field', async () => {
    setupTest();

    await fill('Card Title', 'a'.repeat(21));
    await fill('Card Text', 'a'.repeat(131));
    await fill('Card Subtext', 'a'.repeat(65));

    expect(settingsRef.updateValidity).toHaveBeenLastCalledWith({
      widgetTitle: { maxLength: true },
      widgetText: { maxLength: true },
      widgetSubText: { maxLength: true },
    });
  });
});
