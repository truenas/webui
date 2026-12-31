import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, FormRoot, maxLength, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { WidgetSettingsComponent } from 'app/pages/dashboard/types/widget-component.interface';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { reportWidgetSettings } from 'app/pages/dashboard/utils/report-widget-settings.utils';
import { WidgetArbitraryTextSettings } from 'app/pages/dashboard/widgets/custom/arbitrary-text/widget-arbitrary-text.definition';

@Component({
  selector: 'ix-widget-arbitrary-text-settings',
  templateUrl: './widget-arbitrary-text-settings.component.html',
  styleUrl: './widget-arbitrary-text-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class WidgetArbitraryTextSettingsComponent implements
  WidgetSettingsComponent<WidgetArbitraryTextSettings> {
  widgetSettingsRef = inject<WidgetSettingsRef<WidgetArbitraryTextSettings>>(WidgetSettingsRef);

  private readonly model = signal(this.getInitialValue());

  protected readonly form = form(this.model, (path) => {
    required(path.widgetTitle);
    maxLength(path.widgetTitle, 20);
    required(path.widgetText);
    maxLength(path.widgetText, 130);
    maxLength(path.widgetSubText, 64);
  });

  constructor() {
    reportWidgetSettings(this.widgetSettingsRef, this.form, (value) => value);
  }

  private getInitialValue(): Required<WidgetArbitraryTextSettings> {
    const settings = this.widgetSettingsRef.getSettings();
    return {
      widgetTitle: settings?.widgetTitle || '',
      widgetText: settings?.widgetText || '',
      widgetSubText: settings?.widgetSubText || '',
    };
  }
}
