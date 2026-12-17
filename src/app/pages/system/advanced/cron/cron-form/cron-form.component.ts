import {
  ChangeDetectionStrategy, Component, inject, input, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { helptextCron } from 'app/helptext/system/cron-form';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import {
  IxUserComboboxComponent,
} from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { CronjobRow } from 'app/pages/system/advanced/cron/cron-list/cronjob-row.interface';

interface CronFormModel {
  description: string;
  command: string;
  user: string;
  schedule: string;
  stdout: boolean;
  stderr: boolean;
  enabled: boolean;
}

@Component({
  selector: 'ix-cron-form',
  templateUrl: './cron-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    IxUserComboboxComponent,
    SchedulerComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class CronFormComponent extends IxFormHostForm<boolean, CronFormModel> {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.SystemCronWrite];

  private readonly model = signal<CronFormModel>({
    description: '',
    command: '',
    user: '',
    schedule: CronPresetValue.Daily,
    stdout: true,
    stderr: false,
    enabled: true,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.command);
    required(path.user);
    // The user picker checks this itself under `formControlName`, but has no control to attach it to here.
    // Only an edited user is checked, as the picker did, so a job whose user was deleted still saves as loaded.
    validatePrincipalExists(path.user, { kind: 'user', editedOnly: true });
    required(path.schedule);
    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    command: helptextCron.commandTooltip,
    user: helptextCron.userTooltip,
    schedule: helptextCron.crontabTooltip,
    stdout: helptextCron.stdoutTooltip,
    stderr: helptextCron.stderrTooltip,
  };

  /** Row to edit, supplied by the `<tn-side-panel>` host. Absent for Add. */
  readonly editCronjob = input<CronjobRow | undefined>(undefined);

  /** The row carries `schedule` as a crontab object; the form edits it as a crontab string. */
  protected transformEditCronjob = (data: unknown): Partial<CronFormModel> => {
    const cronjob = data as CronjobRow;
    return {
      ...cronjob,
      description: cronjob.description ?? '',
      schedule: scheduleToCrontab(cronjob.schedule),
    };
  };

  protected handleSubmit = (event: FormSubmitEvent<CronFormModel>): SubmitResult => {
    const rawValues = this.model();
    const values = {
      ...rawValues,
      schedule: crontabToSchedule(rawValues.schedule),
    };
    const editingCron = this.editCronjob();

    return {
      request$: editingCron
        ? this.api.call('cronjob.update', [editingCron.id, values])
        : this.api.call('cronjob.create', [values]),
      successMessage: event.isEdit
        ? this.translate.instant('Cron job updated')
        : this.translate.instant('Cron job created'),
    };
  };
}
