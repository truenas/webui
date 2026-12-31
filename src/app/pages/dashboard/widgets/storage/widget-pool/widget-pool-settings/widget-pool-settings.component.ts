import { ChangeDetectionStrategy, Component, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { form, FormRoot, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnSelectComponent } from '@truenas/ui-components';
import { map } from 'rxjs';
import { optionTestIdByKebabLabel } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { WidgetSettingsComponent } from 'app/pages/dashboard/types/widget-component.interface';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';
import { reportWidgetSettings } from 'app/pages/dashboard/utils/report-widget-settings.utils';
import { WidgetPoolSettings } from 'app/pages/dashboard/widgets/storage/widget-pool/widget-pool.definition';

@Component({
  selector: 'ix-widget-pool-settings',
  templateUrl: './widget-pool-settings.component.html',
  styleUrl: './widget-pool-settings.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class WidgetPoolSettingsComponent implements WidgetSettingsComponent<WidgetPoolSettings> {
  widgetSettingsRef = inject<WidgetSettingsRef<WidgetPoolSettings>>(WidgetSettingsRef);
  private resources = inject(WidgetResourcesService);

  private readonly model = signal({
    poolId: this.widgetSettingsRef.getSettings()?.poolId ?? null as string | null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.poolId);
  });

  protected poolOptions$ = this.resources.pools$.pipe(
    map((pools) => pools.map((pool) => ({
      label: ignoreTranslation(pool.name),
      value: String(pool.id),
    }))),
  );

  protected poolOptions = toSignal(this.poolOptions$, { initialValue: [] });

  // The existing ids discriminate options by kebab-cased label (pool name), not value (pool id).
  protected poolOptionTestId = optionTestIdByKebabLabel;

  private firstOption = toSignal(this.poolOptions$.pipe(map((opts) => opts[0]?.value)));

  constructor() {
    effect(() => {
      const firstOption = this.firstOption();
      if (!this.widgetSettingsRef.getSettings()?.poolId && firstOption) {
        this.model.set({ poolId: firstOption });
      }
    });

    reportWidgetSettings(this.widgetSettingsRef, this.form, ({ poolId }) => (poolId ? { poolId } : null));
  }
}
