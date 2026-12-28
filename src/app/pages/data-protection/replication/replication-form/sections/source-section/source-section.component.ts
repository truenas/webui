import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, hidden, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnChipInputComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnRadioComponent, TnRadioGroupComponent, TnSelectComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { map } from 'rxjs/operators';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import { Direction } from 'app/enums/direction.enum';
import { SnapshotNamingOption, snapshotNamingOptionNames } from 'app/enums/snapshot-naming-option.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextReplication } from 'app/helptext/data-protection/replication/replication';
import { ReplicationCreate } from 'app/interfaces/replication-task.interface';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { timeOptionTestId } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  validatePropertiesOverride,
} from 'app/pages/data-protection/replication/replication-form/properties-override-validator/validate-properties-override';
import { ReplicationSourceModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';
import { TaskService } from 'app/services/task.service';

export interface SourceSchemaContext {
  /** Whether there is a tree to pick the source from: a remote source needs an SSH connection first. */
  hasNodeProvider: () => boolean;
}

/** The Source section's rules, applied by the form to its `source` group. */
export function sourceSchema(path: SchemaPathTree<ReplicationSourceModel>, context: SourceSchemaContext): void {
  disabled(path.source_datasets, { when: () => !context.hasNodeProvider() });
  requiredList(path.source_datasets);

  // Only checked while it is shown, so a bad entry the user can no longer see cannot block Save.
  hidden(path.properties_override, {
    when: ({ valueOf }) => !valueOf(path.replicate) && !valueOf(path.properties),
  });
  validatePropertiesOverride(path.properties_override);
}

/** The Source section's part of the payload, from the whole group, as the Reactive section's `getRawValue()` was. */
export function sourcePayload(values: ReplicationSourceModel, isPush: boolean): Partial<ReplicationCreate> {
  // The picker hands over a single path when it is typed in, rather than a list.
  const sourceDatasets = Array.isArray(values.source_datasets)
    ? values.source_datasets
    : [values.source_datasets as unknown as string];

  const payload: Partial<ReplicationCreate> = {
    source_datasets: sourceDatasets,
    properties_exclude: values.properties_exclude,
    properties_override: toPropertiesOverride(values.properties_override),
    properties: values.properties,
    recursive: values.recursive,
    replicate: values.replicate,
    hold_pending_snapshots: values.hold_pending_snapshots,
    exclude: values.exclude,
  };

  payload.periodic_snapshot_tasks = isPush ? values.periodic_snapshot_tasks : [];

  if (values.restrict_schedule) {
    payload.restrict_schedule = {
      ...crontabToSchedule(values.restrict_schedule_picker),
      begin: values.restrict_schedule_begin,
      end: values.restrict_schedule_end,
    };
  } else {
    payload.restrict_schedule = null;
  }

  if (values.replicate) {
    payload.recursive = true;
    payload.properties = true;
    payload.exclude = [];
  }

  if (values.schema_or_regex === SnapshotNamingOption.NamingSchema) {
    payload.naming_schema = values.naming_schema;
    payload.also_include_naming_schema = values.also_include_naming_schema;
    payload.name_regex = null;
  } else {
    payload.also_include_naming_schema = [];
    payload.name_regex = values.name_regex;
  }

  return payload;
}

function toPropertiesOverride(overrides: string[]): ReplicationCreate['properties_override'] {
  return overrides.reduce((result, property) => {
    const [key, value] = property.split('=');
    result[key] = value;
    return result;
  }, {} as ReplicationCreate['properties_override']);
}

@Component({
  selector: 'ix-replication-source-section',
  templateUrl: './source-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    TnSelectComponent,
    TnInputComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    // ix-scheduler has no tn-* equivalent yet.
    SchedulerComponent,
    TranslateModule,
  ],
})
export class SourceSectionComponent {
  private api = inject(ApiService);
  private taskService = inject(TaskService);
  private translate = inject(TranslateService);

  /** The form's `source` group. */
  readonly form = input.required<FieldTree<ReplicationSourceModel>>();
  readonly direction = input<Direction>();
  readonly nodeProvider = input<TreeNodeProvider>();
  readonly isLocal = input(false);

  protected readonly emptyRootNode = [emptyRootNode];

  protected readonly timeOptions = this.taskService.getTimeOptions();
  protected readonly timeOptionTestId = timeOptionTestId;
  protected readonly snapshotNamingOptions = mapToOptions(snapshotNamingOptionNames, this.translate);

  protected readonly periodicSnapshotTasks = toSignal(
    this.api.query('pool.snapshottask.query').pipe(map((tasks) => {
      return tasks.map((task) => {
        const enabledMessage = task.enabled
          ? this.translate.instant('Enabled')
          : this.translate.instant('Disabled');
        const label = `${task.dataset} - ${task.naming_schema} - ${task.lifetime_value} ${task.lifetime_unit} (S) - ${enabledMessage}`;
        return {
          label,
          value: task.id,
        };
      });
    })),
    { initialValue: [] },
  );

  protected readonly helptext = helptextReplication;
  protected readonly CronPresetValue = CronPresetValue;

  protected isPush = computed(() => {
    return this.direction() === Direction.Push;
  });

  protected readonly usesNamingSchema = computed(() => {
    return this.form().schema_or_regex().value() === SnapshotNamingOption.NamingSchema;
  });

  protected nameOrRegexLabel = computed(() => {
    return this.isPush()
      ? this.translate.instant('Also include snapshots with the name')
      : this.translate.instant('Include snapshots with the name');
  });
}
