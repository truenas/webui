import {
  ChangeDetectionStrategy, Component, computed, OnInit, inject, input, signal,
} from '@angular/core';
import {
  disabled, form, max, min, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { DatasetDetails, DatasetUpdate } from 'app/interfaces/dataset.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { validateDatasetQuota } from 'app/pages/datasets/utils/dataset-quota.validator';
import { getUserProperty, isPropertyInherited, isRootDataset } from 'app/pages/datasets/utils/dataset.utils';
import { toZfsResourceSet } from 'app/services/dataset/zfs-resource.utils';

interface CapacitySettingsModel {
  refquota: number | null;
  refquota_warning: number | null;
  refquota_warning_inherit: boolean;
  refquota_critical: number | null;
  refquota_critical_inherit: boolean;
  quota: number | null;
  quota_warning: number | null;
  quota_warning_inherit: boolean;
  quota_critical: number | null;
  quota_critical_inherit: boolean;
  refreservation: number | null;
  reservation: number | null;
}

const defaultQuotaWarning = 80;
const defaultQuotaCritical = 95;

/** Each alert threshold and the checkbox that inherits it (Default on a root dataset). */
const inheritRelations = {
  refquota_warning_inherit: 'refquota_warning',
  refquota_critical_inherit: 'refquota_critical',
  quota_warning_inherit: 'quota_warning',
  quota_critical_inherit: 'quota_critical',
} as const;

type InheritField = keyof typeof inheritRelations;

@Component({
  selector: 'ix-dataset-capacity-settings',
  templateUrl: './dataset-capacity-settings.component.html',
  styleUrls: ['./dataset-capacity-settings.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
  ],
  providers: [SignalFormErrors],
})
export class DatasetCapacitySettingsComponent extends IxFormHostForm<boolean, CapacitySettingsModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.DatasetWrite];
  protected readonly InputType = InputType;

  /** Dataset to edit, supplied by the `<tn-side-panel>` host. */
  readonly datasetToEdit = input.required<DatasetDetails>();

  private readonly model = signal<CapacitySettingsModel>({
    refquota: null,
    refquota_warning: defaultQuotaWarning,
    refquota_warning_inherit: false,
    refquota_critical: defaultQuotaCritical,
    refquota_critical_inherit: false,
    quota: null,
    quota_warning: defaultQuotaWarning,
    quota_warning_inherit: false,
    quota_critical: defaultQuotaCritical,
    quota_critical_inherit: false,
    refreservation: null,
    reservation: null,
  });

  protected readonly form = form(this.model, (path) => {
    const quotaTooSmall = this.translate.instant(helptextDatasetForm.quotaTooSmall);
    validateDatasetQuota(path.refquota, quotaTooSmall);
    validateDatasetQuota(path.quota, quotaTooSmall);
    (Object.entries(inheritRelations) as [InheritField, (typeof inheritRelations)[InheritField]][])
      .forEach(([inheritField, valueField]) => {
        this.thresholdSchema(path, inheritField, valueField);
      });
    this.serverErrors.apply(path);
  });

  readonly helptext = helptextDatasetForm;

  private oldValues: CapacitySettingsModel;

  ngOnInit(): void {
    this.setDatasetForEdit(this.datasetToEdit());
  }

  protected readonly isRoot = computed(() => isRootDataset(this.datasetToEdit()));

  /** A threshold is a percentage, required unless its checkbox inherits it, which also disables it. */
  private thresholdSchema(
    path: SchemaPathTree<CapacitySettingsModel>,
    inheritField: InheritField,
    valueField: (typeof inheritRelations)[InheritField],
  ): void {
    disabled(path[valueField], { when: ({ valueOf }) => valueOf(path[inheritField]) });
    required(path[valueField], { when: ({ valueOf }) => !valueOf(path[inheritField]) });
    min(path[valueField], 0);
    max(path[valueField], 100);
  }

  private setDatasetForEdit(dataset: DatasetDetails): void {
    const refquotaWarning = getUserProperty<number>(dataset, 'refquota_warning');
    const refquotaCritical = getUserProperty<number>(dataset, 'refquota_critical');
    const quotaWarning = getUserProperty<number>(dataset, 'quota_warning');
    const quotaCritical = getUserProperty<number>(dataset, 'quota_critical');

    this.oldValues = {
      refquota: dataset.refquota.parsed,
      refquota_warning: refquotaWarning?.parsed ?? defaultQuotaWarning,
      refquota_warning_inherit: isPropertyInherited(refquotaWarning),
      refquota_critical: refquotaCritical?.parsed ?? defaultQuotaCritical,
      refquota_critical_inherit: isPropertyInherited(refquotaCritical),
      quota: dataset.quota.parsed,
      quota_warning: quotaWarning?.parsed ?? defaultQuotaWarning,
      quota_warning_inherit: isPropertyInherited(quotaWarning),
      quota_critical: quotaCritical?.parsed ?? defaultQuotaCritical,
      quota_critical_inherit: isPropertyInherited(quotaCritical),
      refreservation: dataset.refreservation.parsed,
      reservation: dataset.reservation.parsed,
    };
    this.model.set({ ...this.oldValues });
  }

  protected handleSubmit = (): SubmitResult => {
    return {
      request$: this.api.call('zfs.resource.set', [
        toZfsResourceSet(this.datasetToEdit().id, this.getChangedFormValues()),
      ]),
      successMessage: this.translate.instant('Dataset settings updated.'),
    };
  };

  private getChangedFormValues(): DatasetUpdate {
    // The whole model, like the Reactive form's `getRawValue()`: an inherited threshold's own value still decides
    // what is sent when its checkbox was toggled back to where it started.
    const newValues = this.model();
    const oldValues = this.oldValues;

    const changedValues: DatasetUpdate = {};
    (['refquota', 'quota', 'refreservation', 'reservation'] as const).forEach((field) => {
      if (newValues[field] !== oldValues[field]) {
        changedValues[field] = newValues[field] || 0;
      }
    });

    (['refquota_warning', 'refquota_critical', 'quota_warning', 'quota_critical'] as const).forEach((field) => {
      if (newValues[field] !== oldValues[field]) {
        changedValues[field] = newValues[field];
      }
    });

    Object.entries(inheritRelations).forEach(([untypedInheritField, valueField]) => {
      const inheritField = untypedInheritField as InheritField;
      if (newValues[inheritField] === oldValues[inheritField]) {
        if (newValues[valueField] !== oldValues[valueField]) {
          // Inherit checkbox wasn't changed, but value was.
          changedValues[valueField] = newValues[valueField];
        }
        return;
      }

      // Inherit checkbox was changed.
      changedValues[valueField] = newValues[inheritField] ? inherit : newValues[valueField];
    });

    return changedValues;
  }
}
