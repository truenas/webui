import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormRoot, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { filter, map, startWith } from 'rxjs';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetSettingsComponent } from 'app/pages/dashboard/types/widget-component.interface';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { reportWidgetSettings } from 'app/pages/dashboard/utils/report-widget-settings.utils';
import {
  WidgetInterfaceIpSettings,
} from 'app/pages/dashboard/widgets/network/widget-interface-ip/widget-interface-ip.definition';

@Component({
  selector: 'ix-widget-interface-ip-settings',
  templateUrl: './widget-interface-ip-settings.component.html',
  styleUrl: './widget-interface-ip-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class WidgetInterfaceIpSettingsComponent implements WidgetSettingsComponent<WidgetInterfaceIpSettings> {
  widgetSettingsRef = inject<WidgetSettingsRef<WidgetInterfaceIpSettings>>(WidgetSettingsRef);
  private resources = inject(WidgetResourcesService);

  private readonly model = signal({
    interface: this.widgetSettingsRef.getSettings()?.interface ?? null as string | null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.interface);
  });

  // Labelled with the interface description when there is one, so a NIC can be picked by its
  // role ("Management", "VM traffic") instead of its driver-assigned name.
  protected networkInterfaceOptions$ = this.resources.networkInterfaces$.pipe(
    filter((state) => !!state.value && !state.isLoading),
    map((state) => state.value.map((nic) => ({
      label: ignoreTranslation(nic.description ? `${nic.name} (${nic.description})` : nic.name),
      value: nic.id,
    }))),
    startWith([] as Option<string>[]),
  );

  protected networkInterfaceOptions = toSignal(this.networkInterfaceOptions$, { initialValue: [] });

  private firstOption = toSignal(this.networkInterfaceOptions$.pipe(map((opts) => opts[0]?.value)));

  constructor() {
    effect(() => {
      const firstOption = this.firstOption();
      if (!this.widgetSettingsRef.getSettings()?.interface && firstOption) {
        this.model.set({ interface: firstOption });
      }
    });

    reportWidgetSettings(this.widgetSettingsRef, this.form, (value) => (value.interface ? value : null));
  }
}
