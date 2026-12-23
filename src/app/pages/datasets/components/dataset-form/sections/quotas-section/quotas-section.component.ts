import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import {
  disabled, FieldTree, max, min, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { DatasetCreate } from 'app/interfaces/dataset.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { QuotasModel } from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import { validateDatasetQuota } from 'app/pages/datasets/utils/dataset-quota.validator';

type ThresholdKey = 'refquota_warning' | 'refquota_critical' | 'quota_warning' | 'quota_critical';

const thresholds: ThresholdKey[] = ['refquota_warning', 'refquota_critical', 'quota_warning', 'quota_critical'];

/** Each alert threshold is a percentage, locked while its Inherit box is ticked. */
export function quotasSchema(path: SchemaPathTree<QuotasModel>): void {
  const translate = inject(TranslateService);
  const quotaTooSmall = translate.instant(helptextDatasetForm.quotaTooSmall);

  validateDatasetQuota(path.refquota, quotaTooSmall);
  validateDatasetQuota(path.quota, quotaTooSmall);

  for (const key of thresholds) {
    const inheritKey = `${key}_inherit` as const;
    disabled(path[key], { when: ({ valueOf }) => valueOf(path[inheritKey]) });
    required(path[key]);
    min(path[key], 0);
    max(path[key], 100);
  }
}

/** The sizes that are set, and each threshold that isn't inherited. */
export function quotasPayload(value: QuotasModel): Partial<DatasetCreate> {
  const payload: Partial<DatasetCreate> = {};
  for (const key of ['refquota', 'refreservation', 'quota', 'reservation'] as const) {
    if (value[key] !== null) {
      payload[key] = value[key];
    }
  }

  for (const key of thresholds) {
    if (!value[`${key}_inherit` as const]) {
      payload[key] = value[key];
    }
  }
  return payload;
}

@Component({
  selector: 'ix-quotas-section',
  styleUrls: ['./quotas-section.component.scss'],
  templateUrl: './quotas-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
    TnCheckboxComponent,
  ],
})
export class QuotasSectionComponent {
  readonly form = input.required<FieldTree<QuotasModel>>();

  protected readonly InputType = InputType;
  readonly helptext = helptextDatasetForm;
}
