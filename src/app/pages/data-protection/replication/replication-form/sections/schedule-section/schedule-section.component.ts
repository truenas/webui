import {
  ChangeDetectionStrategy, Component, inject, input,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { helptextReplication } from 'app/helptext/data-protection/replication/replication';
import { ReplicationCreate } from 'app/interfaces/replication-task.interface';
import { timeOptionTestId } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { ReplicationScheduleModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';
import { TaskService } from 'app/services/task.service';

/** The Replication Schedule section's part of the payload. */
export function schedulePayload(values: ReplicationScheduleModel): Partial<ReplicationCreate> {
  const payload = {
    auto: values.auto,
  } as Partial<ReplicationCreate>;

  if (values.schedule) {
    payload.schedule = {
      ...crontabToSchedule(values.schedule_picker || ''),
      begin: values.schedule_begin,
      end: values.schedule_end,
    };
    payload.only_matching_schedule = values.only_matching_schedule;
  } else {
    payload.schedule = null;
    payload.only_matching_schedule = false;
  }

  return payload;
}

@Component({
  selector: 'ix-replication-schedule-section',
  templateUrl: './schedule-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    // ix-scheduler has no tn-* equivalent yet.
    SchedulerComponent,
    TranslateModule,
  ],
})
export class ScheduleSectionComponent {
  private taskService = inject(TaskService);

  /** The form's `schedule` group. */
  readonly form = input.required<FieldTree<ReplicationScheduleModel>>();

  protected readonly timeOptions = this.taskService.getTimeOptions();
  protected readonly timeOptionTestId = timeOptionTestId;

  protected readonly helptext = helptextReplication;
  protected readonly CronPresetValue = CronPresetValue;
}
