import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, Injector, OnInit, computed, signal, inject, input, output, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form, pattern, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnChipInputComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import { Observable, switchMap, debounceTime } from 'rxjs';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { Role } from 'app/enums/role.enum';
import { helptextSnapshotForm } from 'app/helptext/data-protection/snapshot/snapshot-form';
import {
  PeriodicSnapshotTask,
  PeriodicSnapshotTaskCreate,
} from 'app/interfaces/periodic-snapshot-task.interface';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { timeOptionTestId } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SplitTagPipe } from 'app/modules/pipes/split-tag/split-tag.pipe';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { SnapshotTaskService } from 'app/services/snapshot-task.service';
import { StorageService } from 'app/services/storage.service';
import { TaskService } from 'app/services/task.service';

interface SnapshotTaskFormModel {
  dataset: string;
  exclude: string[];
  recursive: boolean;
  lifetime_value: number | null;
  lifetime_unit: LifetimeUnit;
  naming_schema: string;
  schedule: string;
  begin: string;
  end: string;
  allow_empty: boolean;
  enabled: boolean;
  fixate_removal_date: boolean;
}

const defaultModel: SnapshotTaskFormModel = {
  dataset: '',
  exclude: [],
  recursive: false,
  lifetime_value: 2,
  lifetime_unit: LifetimeUnit.Week,
  naming_schema: 'auto-%Y-%m-%d_%H-%M',
  schedule: CronPresetValue.Daily,
  begin: '00:00',
  end: '23:59',
  allow_empty: true,
  enabled: true,
  fixate_removal_date: false,
};

@Component({
  selector: 'ix-snapshot-task-form',
  templateUrl: './snapshot-task-form.component.html',
  styleUrls: ['./snapshot-task-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnChipInputComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TnTestIdDirective,
    SchedulerComponent,
    TranslateModule,
    SplitTagPipe,
  ],
  providers: [SignalFormErrors],
})
export class SnapshotTaskFormComponent implements OnInit {
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private serverErrors = inject(SignalFormErrors);
  private api = inject(ApiService);
  private snapshotTaskService = inject(SnapshotTaskService);
  private translate = inject(TranslateService);
  private taskService = inject(TaskService);
  protected storageService = inject(StorageService);
  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly taskToEdit = input<PeriodicSnapshotTask | undefined>(undefined);

  // This form hosts `<ix-form>` directly and forwards its submit()/canSubmit()/isBusy()/closed, so it
  // follows the ix-form dual-host recipe rather than extending `SidePanelForm` (whose `submit()` drives a
  // subclass-owned form group + `canSubmit` signal — incompatible with delegating to the inner ix-form).
  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (forwarded from `<ix-form>`). */
  readonly closed = output<boolean>();

  /** The inner `<ix-form>`, used to expose the host-facing dual-host surface. */
  private readonly ixForm = viewChild(IxFormComponent);

  readonly requiredRoles = [Role.SnapshotTaskWrite];
  protected readonly InputType = InputType;

  get isNew(): boolean {
    return !this.editingTask;
  }

  private readonly model = signal<SnapshotTaskFormModel>({ ...defaultModel });

  protected readonly form = form(this.model, (path) => {
    required(path.dataset);
    required(path.lifetime_value);
    required(path.lifetime_unit);
    required(path.naming_schema);
    // `Validators.pattern('[^/]+')` anchored the string pattern at both ends.
    pattern(path.naming_schema, /^[^/]+$/);
    required(path.schedule);
    required(path.begin);
    required(path.end);
    this.serverErrors.apply(path);
  });

  protected isLoading = signal(false);
  protected editingTask: PeriodicSnapshotTask | undefined;
  protected affectedSnapshots = signal<string[]>([]);
  protected readonly retentionWarning = helptextSnapshotForm.retentionWarning;
  protected retentionCheckError = signal(false);

  readonly labels = {
    dataset: helptextSnapshotForm.datasetLabel,
    exclude: helptextSnapshotForm.excludeLabel,
    recursive: helptextSnapshotForm.recursiveLabel,
    lifetime: helptextSnapshotForm.lifetimeLabel,
    naming_schema: helptextSnapshotForm.namingSchemaLabel,
    schedule: helptextSnapshotForm.scheduleLabel,
    begin: helptextSnapshotForm.beginLabel,
    end: helptextSnapshotForm.endLabel,
    allow_empty: helptextSnapshotForm.allowEmptyLabel,
    enabled: helptextSnapshotForm.enabledLabel,
    fixate_removal_date: helptextSnapshotForm.fixateRemovalDateLabel,
  };

  readonly tooltips = {
    exclude: helptextSnapshotForm.excludeTooltip,
    recursive: helptextSnapshotForm.recursiveTooltip,
    lifetime: helptextSnapshotForm.lifetimeTooltip,
    naming_schema: helptextSnapshotForm.namingSchemaTooltip,
    schedule: helptextSnapshotForm.scheduleTooltip,
    begin: helptextSnapshotForm.beginTooltip,
    end: helptextSnapshotForm.endTooltip,
    allow_empty: helptextSnapshotForm.allowEmptyTooltip,
    fixate_removal_date: helptextSnapshotForm.fixateRemovalDateTooltip,
  };

  readonly datasetOptions$ = this.storageService.getDatasetNameOptions();
  protected readonly timeOptions = this.taskService.getTimeOptions();
  protected readonly timeOptionTestId = timeOptionTestId;
  protected readonly lifetimeOptions = Object.values(LifetimeUnit).map((lifetime) => ({
    label: lifetime,
    value: lifetime,
  }));

  /** Host entry point (`<tn-side-panel>` footer Save) to trigger submission. */
  submit(): void {
    this.ixForm()?.submit();
  }

  /** Whether the form may be submitted right now; the `<tn-side-panel>` host reads this for its Save action. */
  canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  /** Whether the form is currently submitting; the host shows a progress bar while true. */
  isBusy(): boolean {
    return this.ixForm()?.isLoading() ?? false;
  }

  /** Host hook (`<tn-side-panel>` closeGuard) to confirm before discarding unsaved edits. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  ngOnInit(): void {
    this.editingTask = this.taskToEdit();

    if (this.editingTask) {
      this.setTaskForEdit(this.editingTask);
      this.setupRetentionChangeDetection();
    }
  }

  /** The fields that decide which snapshots the task keeps. */
  private readonly retentionFields = computed(() => {
    const {
      naming_schema: namingSchema, schedule, lifetime_value: lifetimeValue, lifetime_unit: lifetimeUnit, begin, end,
    } = this.model();
    return [namingSchema, schedule, lifetimeValue, lifetimeUnit, begin, end];
  }, { equal: (previous, next) => previous.every((value, index) => value === next[index]) });

  /** Checks once for the loaded task, then again after each change to a field that affects retention. */
  private setupRetentionChangeDetection(): void {
    if (!this.editingTask) {
      return;
    }

    toObservable(this.retentionFields, { injector: this.injector }).pipe(
      debounceTime(250),
      switchMap(() => {
        return this.snapshotTaskService.checkUpdateWillChangeRetention(
          this.editingTask.id,
          omit(this.buildParams(), 'fixate_removal_date'),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (affectedSnapshots: string[]) => {
        this.affectedSnapshots.set(affectedSnapshots);
        this.retentionCheckError.set(false);
      },
      error: (error: unknown) => {
        this.affectedSnapshots.set([]);
        this.retentionCheckError.set(true);
        // Log to console only - this is a non-critical background check
        // that shouldn't create Sentry alerts or show error dialogs to users
        console.error('[SnapshotTaskForm] Failed to check retention changes:', error);
      },
    });
  }

  protected readonly isTimeMode = computed(() => this.model().schedule === CronPresetValue.Hourly as string);

  protected setTaskForEdit(task: PeriodicSnapshotTask): void {
    this.model.set(patchModelValue({ ...defaultModel }, toFormModel({
      ...task,
      begin: task.schedule.begin,
      end: task.schedule.end,
      schedule: scheduleToCrontab(task.schedule),
    })));
  }

  /** The task as the API takes it: Begin and End go inside the schedule, and only for an hourly one. */
  private buildParams(): Omit<SnapshotTaskFormModel, 'begin' | 'end' | 'schedule'> & {
    schedule: PeriodicSnapshotTaskCreate['schedule'];
  } {
    const { begin, end, ...values } = this.model();
    return {
      ...values,
      schedule: this.isTimeMode()
        ? { begin, end, ...crontabToSchedule(values.schedule) }
        : crontabToSchedule(values.schedule),
    };
  }

  protected handleSubmit = (): SubmitResult => {
    const { fixate_removal_date: fixateRemovalDate, ...restValues } = this.buildParams();

    const params = {
      ...restValues,
      // Only include fixate_removal_date when updating (not creating)
      ...(!this.isNew && { fixate_removal_date: fixateRemovalDate }),
    };

    const request$: Observable<unknown> = this.editingTask
      // cspell:ignore snapshottask
      ? this.api.call('pool.snapshottask.update', [this.editingTask.id, params])
      : this.api.call('pool.snapshottask.create', [params as PeriodicSnapshotTaskCreate]);

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('Task created')
        : this.translate.instant('Task updated'),
    };
  };
}
