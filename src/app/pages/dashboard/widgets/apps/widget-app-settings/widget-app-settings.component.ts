import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormRoot, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { map, startWith } from 'rxjs';
import { idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetSettingsComponent } from 'app/pages/dashboard/types/widget-component.interface';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { reportWidgetSettings } from 'app/pages/dashboard/utils/report-widget-settings.utils';
import { WidgetAppSettings } from 'app/pages/dashboard/widgets/apps/widget-app/widget-app.definition';

@Component({
  selector: 'ix-widget-app-settings',
  templateUrl: './widget-app-settings.component.html',
  styleUrl: './widget-app-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class WidgetAppSettingsComponent implements WidgetSettingsComponent<WidgetAppSettings> {
  widgetSettingsRef = inject<WidgetSettingsRef<WidgetAppSettings>>(WidgetSettingsRef);
  private resources = inject(WidgetResourcesService);

  private readonly model = signal({
    appName: this.widgetSettingsRef.getSettings()?.appName ?? null as string | null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.appName);
  });

  protected installedApps$ = this.resources.installedApps$.pipe(
    startWith([]),
    idNameArrayToOptions(),
  );

  protected installedApps = toSignal(this.installedApps$, { initialValue: [] });

  private firstOption = toSignal(this.installedApps$.pipe(map((opts) => opts[0]?.value)));

  constructor() {
    effect(() => {
      const firstOption = this.firstOption();
      if (!this.widgetSettingsRef.getSettings()?.appName && firstOption) {
        this.model.set({ appName: firstOption });
      }
    });

    reportWidgetSettings(this.widgetSettingsRef, this.form, ({ appName }) => (appName ? { appName } : null));
  }
}
