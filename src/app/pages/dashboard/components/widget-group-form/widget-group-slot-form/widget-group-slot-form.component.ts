import {
  ChangeDetectionStrategy,
  Component,
  EnvironmentInjector,
  Injector,
  OnInit,
  Signal,
  Type,
  ViewContainerRef,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  runInInjectionContext,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ValidationErrors } from '@angular/forms';
import { form, FormRoot, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent } from '@truenas/ui-components';
import {
  Observable, combineLatest, map, of, switchMap,
} from 'rxjs';
import { Option, SelectOption } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SimpleWidget } from 'app/pages/dashboard/types/simple-widget.interface';
import { SlotPosition } from 'app/pages/dashboard/types/slot-position.enum';
import { WidgetCategory, widgetCategoryLabels } from 'app/pages/dashboard/types/widget-category.enum';
import { WidgetSettingsComponent, WidgetVisibilityDepsType } from 'app/pages/dashboard/types/widget-component.interface';
import { WidgetGroupSlot } from 'app/pages/dashboard/types/widget-group-slot.interface';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { WidgetType } from 'app/pages/dashboard/types/widget.interface';
import { widgetRegistry } from 'app/pages/dashboard/widgets/all-widgets.constant';

interface WidgetGroupSlotFormModel {
  category: WidgetCategory | null;
  type: WidgetType | null;
}

@Component({
  selector: 'ix-widget-group-slot-form',
  templateUrl: './widget-group-slot-form.component.html',
  styleUrl: './widget-group-slot-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class WidgetGroupSlotFormComponent implements OnInit {
  slotConfig = input.required<WidgetGroupSlot<object>>();
  /** The slot as edited so far; starts over when the editor moves to another slot. */
  slot = linkedSignal<WidgetGroupSlot<object>>(() => this.slotConfig());

  private readonly model = linkedSignal<WidgetGroupSlotFormModel>(() => {
    const type = this.slotConfig().type || null;
    return { category: widgetRegistry[type]?.category ?? null, type };
  });

  readonly form = form(this.model, (path) => {
    required(path.category);
    required(path.type);
  });

  private readonly selectedCategory = computed(() => this.model().category);

  /** The Empty category has no types: the last type stays in the model, but the slot holds none. */
  private readonly selectedType = computed(() => {
    const { category, type } = this.model();
    return category === WidgetCategory.Empty ? null : type;
  });

  protected shouldShowType = computed(() => {
    return Boolean(this.selectedCategory()) && this.selectedCategory() !== WidgetCategory.Empty;
  });

  readonly settingsContainer = viewChild.required('settingsContainer', { read: ViewContainerRef });

  widgetCategoriesOptions = computed<Option[]>(() => {
    const layoutSupportedWidgets = this.getLayoutSupportedWidgets();
    const uniqCategories = new Set(layoutSupportedWidgets.map((widget) => widget.category));

    const options = Array.from(uniqCategories).map((category) => ({
      label: widgetCategoryLabels.get(category) || category,
      value: category,
    }));
    return [{ label: widgetCategoryLabels.get(WidgetCategory.Empty), value: WidgetCategory.Empty }, ...options];
  });

  validityChange = output<[SlotPosition, ValidationErrors]>();
  settingsChange = output<WidgetGroupSlot<object>>();

  widgetTypesOptions = computed<SelectOption[]>(() => {
    const layoutSupportedWidgets = this.getLayoutSupportedWidgets();
    const category = this.selectedCategory();
    const categoryWidgets = layoutSupportedWidgets.filter((widget) => widget.category === category);
    if (!categoryWidgets.length) {
      return [];
    }
    const uniqTypes = new Set(categoryWidgets.map((widget) => widget.type));

    const typeOptions = Array.from(uniqTypes).map((type) => {
      return {
        label: widgetRegistry[type].name,
        value: type,
        disabled: !widgetRegistry[type].supportedSizes.includes(this.slotConfig().slotSize),
      };
    }).sort((a, b) => {
      // Prioritize enabled items over disabled
      if (a.disabled !== b.disabled) {
        return a.disabled ? 1 : -1;
      }

      // If both items have the same enabled status, sort by name in ascending order
      return a.label.localeCompare(b.label);
    });
    return typeOptions;
  });

  // When the available types change and the current selection is no longer valid,
  // fall back to the first supported type. Kept outside `widgetTypesOptions` —
  // writing to a signal is not allowed during a computed evaluation.
  private fallbackTypeSelection = effect(() => {
    const typeOptions = this.widgetTypesOptions();
    if (!typeOptions.length) {
      return;
    }
    const currentType = untracked(() => this.model().type);
    if (!currentType || !typeOptions.some((option) => option.value === currentType)) {
      const firstSupported = typeOptions.find((option) => !option.disabled)?.value as WidgetType | undefined;
      this.model.update((model) => ({ ...model, type: firstSupported || null }));
    }
  });

  getLayoutSupportedWidgets: Signal<SimpleWidget[]>;

  // Runs for a slot the editor moves to and for a type picked in it. Picking a type drops the old one's settings.
  private applySelectedType = effect(() => {
    this.slotConfig();
    const type = this.selectedType();
    untracked(() => {
      if (type !== (this.slot().type || null)) {
        this.slot.update((slot) => ({ ...slot, type, settings: undefined }));
      }
      this.refreshSettingsContainer();
    });
  });

  private environmentInjector = inject(EnvironmentInjector);
  private widgetRegistryEntries = Object.entries(widgetRegistry);

  ngOnInit(): void {
    this.setLayoutSupportedWidgets();
  }

  private setLayoutSupportedWidgets(): void {
    runInInjectionContext(this.environmentInjector, () => {
      this.getLayoutSupportedWidgets = toSignal(of(this.widgetRegistryEntries).pipe(
        switchMap((widgets) => combineLatest(this.getVisibilityList(widgets))),
        map(([widgets, visibilityList]) => this.filterHiddenWidgets(widgets, visibilityList)),
        map((widgets) => widgets.map(([type, widget]) => ({ ...widget, type: type as WidgetType }))),
      ), { initialValue: [] });
    });
  }

  private getVisibilityList(
    widgets: typeof this.widgetRegistryEntries,
  ): [Observable<typeof this.widgetRegistryEntries>, Observable<boolean[]>] {
    const visibilityList = widgets.map(([, widget]) => {
      if (widget.visibility) {
        const deps: WidgetVisibilityDepsType = new Map();
        widget.visibility.deps.forEach((service) => deps.set(service, inject(service)));
        return widget.visibility.isVisible$(deps);
      }
      return of(true);
    });
    return [of(widgets), combineLatest(visibilityList)];
  }

  private filterHiddenWidgets(
    widgets: typeof this.widgetRegistryEntries,
    visibilityList: boolean[],
  ): typeof this.widgetRegistryEntries {
    return widgets.filter((_, idx) => visibilityList[idx]);
  }

  private refreshSettingsContainer(): void {
    this.settingsContainer().clear();

    const slot = this.slot();
    this.validityChange.emit([slot.slotPosition, {} as ValidationErrors]);
    this.settingsChange.emit({ ...slot, settings: undefined });

    const settingsComponent: Type<WidgetSettingsComponent<object>> | null
      = widgetRegistry[slot.type]?.settingsComponent;
    if (settingsComponent) {
      this.settingsContainer().createComponent(settingsComponent, { injector: this.getInjector() });
    }
  }

  private getInjector(): Injector {
    return Injector.create({
      providers: [
        {
          provide: WidgetSettingsRef,
          useValue: new WidgetSettingsRef(
            this.slot().settings,
            (settings: object): void => {
              this.slot.update((slot) => {
                return {
                  ...slot,
                  settings,
                };
              });
              this.settingsChange.emit(this.slot());
            },
            (errors: ValidationErrors): void => {
              if (!errors) {
                return;
              }
              this.validityChange.emit([this.slot().slotPosition, errors]);
            },
          ),
        },
      ],
    });
  }
}
