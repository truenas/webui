import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FormField } from '@angular/forms/signals';
import { Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnFormFieldComponent, TnFormSectionHarness, TnSelectComponent, TnSelectHarness,
} from '@truenas/ui-components';
import { MockComponent, ngMocks } from 'ng-mocks';
import { WidgetGroupSlotFormComponent } from 'app/pages/dashboard/components/widget-group-form/widget-group-slot-form/widget-group-slot-form.component';
import { SlotPosition } from 'app/pages/dashboard/types/slot-position.enum';
import { WidgetCategory, widgetCategoryLabels } from 'app/pages/dashboard/types/widget-category.enum';
import { WidgetGroupSlot } from 'app/pages/dashboard/types/widget-group-slot.interface';
import { SlotSize, WidgetType } from 'app/pages/dashboard/types/widget.interface';
import { widgetRegistry } from 'app/pages/dashboard/widgets/all-widgets.constant';
import { WidgetInterfaceIpSettingsComponent } from 'app/pages/dashboard/widgets/network/widget-interface-ip/widget-interface-ip-settings/widget-interface-ip-settings.component';
import { WidgetInterfaceIpSettings } from 'app/pages/dashboard/widgets/network/widget-interface-ip/widget-interface-ip.definition';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';

// Mocking WidgetInterfaceIpSettingsComponent would otherwise mock its transitive
// TnFormFieldComponent/TnSelectComponent imports, which trips the ng-mocks
// signal-query bug (https://github.com/help-me-mom/ng-mocks/issues/8634). Keep them real.
// FormField is shared the same way: mocked, it would leave this form's own selects unbound.
ngMocks.globalKeep(FormField, true);
ngMocks.globalKeep(TnFormFieldComponent, true);
ngMocks.globalKeep(TnSelectComponent, true);

describe('WidgetGroupSlotComponent', () => {
  let spectator: Spectator<WidgetGroupSlotFormComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: WidgetGroupSlotFormComponent,
    declarations: [
      MockComponent(WidgetInterfaceIpSettingsComponent),
    ],
    providers: [
      provideMockStore({
        selectors: [
          {
            selector: selectIsHaLicensed,
            value: true,
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: {
        slotConfig: {
          slotPosition: SlotPosition.First,
          slotSize: SlotSize.Half,
          type: WidgetType.Ipv4Address,
          settings: { interface: '1' },
        },
      },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('names the section after the slot it edits', async () => {
    const section = await loader.getHarness(TnFormSectionHarness);
    expect(await section.getHeadingText()).toBe('Card 1 Settings');
  });

  it('shows entered values on the form fields', async () => {
    expect(spectator.component.form().value()).toEqual({
      category: WidgetCategory.Network,
      type: WidgetType.Ipv4Address,
    });
    const [, typeSelect] = await loader.getAllHarnesses(TnSelectHarness);
    expect(await typeSelect.getDisplayText()).toBe(widgetRegistry[WidgetType.Ipv4Address].name);
    expect(spectator.component.slot()).toEqual({
      slotPosition: SlotPosition.First,
      slotSize: SlotSize.Half,
      type: WidgetType.Ipv4Address,
      settings: { interface: '1' },
    } as WidgetGroupSlot<WidgetInterfaceIpSettings>);
  });

  it('emits updated value when value changed', async () => {
    const [categorySelect] = await loader.getAllHarnesses(TnSelectHarness);
    await categorySelect.selectOption(widgetCategoryLabels.get(WidgetCategory.Cpu));

    spectator.detectChanges();

    expect(await categorySelect.getDisplayText()).toBe(widgetCategoryLabels.get(WidgetCategory.Cpu));

    const [, widgetTypeSelect] = await loader.getAllHarnesses(TnSelectHarness);
    expect(await widgetTypeSelect.getDisplayText()).toBe('CPU Model');

    expect(spectator.component.slot()).toEqual({
      slotPosition: SlotPosition.First,
      slotSize: SlotSize.Half,
      settings: undefined,
      type: WidgetType.CpuModelWidget,
    });
  });

  it('empties the slot for the Empty category and fills it again when the category is picked back', async () => {
    const [categorySelect] = await loader.getAllHarnesses(TnSelectHarness);
    await categorySelect.selectOption(widgetCategoryLabels.get(WidgetCategory.Cpu));
    await categorySelect.selectOption(widgetCategoryLabels.get(WidgetCategory.Empty));

    expect(await loader.getAllHarnesses(TnSelectHarness)).toHaveLength(1);
    expect(spectator.component.slot()).toMatchObject({ type: null, settings: undefined });

    await categorySelect.selectOption(widgetCategoryLabels.get(WidgetCategory.Cpu));

    const [, typeSelect] = await loader.getAllHarnesses(TnSelectHarness);
    expect(await typeSelect.getDisplayText()).toBe('CPU Model');
    expect(spectator.component.slot()).toMatchObject({ type: WidgetType.CpuModelWidget });
  });

  it('starts over from the new slot when the editor moves to another one', async () => {
    const [categorySelect] = await loader.getAllHarnesses(TnSelectHarness);
    await categorySelect.selectOption(widgetCategoryLabels.get(WidgetCategory.Cpu));

    const settingsChanged = jest.fn();
    spectator.component.settingsChange.subscribe(settingsChanged);
    const slotConfig: WidgetGroupSlot<object> = {
      slotPosition: SlotPosition.Second,
      slotSize: SlotSize.Half,
      type: WidgetType.Ipv4Address,
      settings: { interface: '2' },
    };
    spectator.setInput('slotConfig', slotConfig);
    await spectator.fixture.whenStable();

    expect(spectator.component.form().value()).toEqual({
      category: WidgetCategory.Network,
      type: WidgetType.Ipv4Address,
    });
    expect(spectator.component.slot()).toEqual(slotConfig);
    expect(settingsChanged).not.toHaveBeenCalledWith(expect.objectContaining({ slotPosition: SlotPosition.First }));
  });
});
