import {
  ChangeDetectionStrategy, Component, inject, input, signal,
} from '@angular/core';
import { form, hidden, validate } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent } from '@truenas/ui-components';
import { DatasetQuotaType } from 'app/enums/dataset.enum';
import { Role } from 'app/enums/role.enum';
import { helptextGlobal } from 'app/helptext/global-helptext';
import { helptextQuotas } from 'app/helptext/storage/volumes/datasets/dataset-quotas';
import { SetDatasetQuota } from 'app/interfaces/dataset-quota.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupChipsComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-chips.component';
import { IxUserChipsComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-chips.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { DatasetQuotaService } from 'app/services/dataset/dataset-quota.service';

interface DatasetQuotaAddFormModel {
  data_quota: number | null;
  obj_quota: number | null;
  users: string[];
  groups: string[];
}

@Component({
  selector: 'ix-dataset-quota-add-form',
  templateUrl: './dataset-quota-add-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
    IxGroupChipsComponent,
    IxUserChipsComponent,
  ],
  providers: [SignalFormErrors],
})
export class DatasetQuotaAddFormComponent extends IxFormHostForm<boolean, DatasetQuotaAddFormModel> {
  private serverErrors = inject(SignalFormErrors);
  private quotaService = inject(DatasetQuotaService);
  private translate = inject(TranslateService);

  /** Context supplied by the `<tn-side-panel>` host (via {@link FormSidePanelService}). */
  readonly datasetId = input.required<string>();
  readonly quotaType = input.required<DatasetQuotaType>();

  protected readonly requiredRoles = [Role.DatasetWrite];
  protected readonly InputType = InputType;
  protected readonly DatasetQuotaType = DatasetQuotaType;

  protected get dataQuotaLabel(): string {
    if (this.quotaType() === DatasetQuotaType.User) {
      return this.translate.instant(helptextQuotas.users.dataQuota.label)
        + this.translate.instant(helptextGlobal.humanReadable.suggestionLabel);
    }

    return this.translate.instant(helptextQuotas.groups.dataQuota.label)
      + this.translate.instant(helptextGlobal.humanReadable.suggestionLabel);
  }

  protected get objectQuotaLabel(): string {
    return this.quotaType() === DatasetQuotaType.User
      ? this.translate.instant(helptextQuotas.users.objQuota.label)
      : this.translate.instant(helptextQuotas.groups.objectQuota.label);
  }

  protected get dataQuotaTooltip(): string {
    return this.quotaType() === DatasetQuotaType.User
      ? this.translate.instant(helptextQuotas.users.dataQuota.tooltip)
      + ' ' + this.translate.instant(helptextQuotas.fieldAcceptsTooltip)
      : this.translate.instant(helptextQuotas.groups.dataQuota.tooltip)
        + ' ' + this.translate.instant(helptextQuotas.fieldAcceptsTooltip);
  }

  protected get objectQuotaTooltip(): string {
    return this.quotaType() === DatasetQuotaType.User
      ? this.translate.instant(helptextQuotas.users.objQuota.tooltip)
      : this.translate.instant(helptextQuotas.groups.objectQuota.tooltip);
  }

  private readonly model = signal<DatasetQuotaAddFormModel>({
    data_quota: null,
    obj_quota: null,
    users: [],
    groups: [],
  });

  protected readonly form = form(this.model, (path) => {
    // Only the list for the quota type is on screen. The chips ran their own existence check under
    // `formControlName`; under `[formField]` the schema has to ask for it.
    hidden(path.users, { when: () => this.quotaType() !== DatasetQuotaType.User });
    hidden(path.groups, { when: () => this.quotaType() !== DatasetQuotaType.Group });
    // A hidden field is not validated, so only the list on screen is required.
    requiredList(path.users);
    requiredList(path.groups);
    validatePrincipalExists(path.users, { kind: 'user' });
    validatePrincipalExists(path.groups, { kind: 'group' });
    // Rows without a quota are dropped from the request, so at least one of the two has to be set.
    const quotaMissing = (): boolean => !this.hasQuota(this.model());
    validate(path.data_quota, () => (quotaMissing() ? this.quotaMissingError() : null));
    validate(path.obj_quota, () => (quotaMissing() ? this.quotaMissingError() : null));
    this.serverErrors.apply(path);
  });

  private hasQuota(values: DatasetQuotaAddFormModel): boolean {
    return Number(values.data_quota) > 0 || Number(values.obj_quota) > 0;
  }

  private quotaMissingError(): { kind: string; message: string } {
    return {
      kind: 'quotaMissing',
      message: this.translate.instant('Enter a data quota, an object quota or both.'),
    };
  }

  readonly tooltips = {
    users: helptextQuotas.users.tooltip,
    groups: helptextQuotas.groups.tooltip,
  };

  protected handleSubmit = (): SubmitResult => {
    const quotas = this.getQuotas();
    const request$ = this.quotaService.setQuotas(this.datasetId(), quotas);

    return {
      request$,
      successMessage: this.translate.instant('Quotas added'),
    };
  };

  private getQuotas(): SetDatasetQuota[] {
    const quotas: SetDatasetQuota[] = [];
    const formValues = this.model();

    switch (this.quotaType()) {
      case DatasetQuotaType.User:
        formValues.users.forEach((user) => {
          if (Number(formValues.data_quota) > 0) {
            quotas.push({
              id: String(user),
              quota_type: DatasetQuotaType.User,
              quota_value: Number(formValues.data_quota),
            });
          }
          if (Number(formValues.obj_quota) > 0) {
            quotas.push({
              id: String(user),
              quota_type: DatasetQuotaType.UserObj,
              quota_value: Number(formValues.obj_quota),
            });
          }
        });
        break;
      case DatasetQuotaType.Group:
        formValues.groups.forEach((group) => {
          if (Number(formValues.data_quota) > 0) {
            quotas.push({
              id: String(group),
              quota_type: DatasetQuotaType.Group,
              quota_value: Number(formValues.data_quota),
            });
          }
          if (Number(formValues.obj_quota) > 0) {
            quotas.push({
              id: String(group),
              quota_type: DatasetQuotaType.GroupObj,
              quota_value: Number(formValues.obj_quota),
            });
          }
        });
        break;
      default:
        throw new Error(`Unexpected quota type: ${this.quotaType()}`);
    }

    return quotas;
  }
}
