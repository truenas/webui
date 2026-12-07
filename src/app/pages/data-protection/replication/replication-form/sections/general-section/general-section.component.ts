import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import { FieldTree, required, SchemaPathTree } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { directionNames } from 'app/enums/direction.enum';
import { LoggingLevel, loggingLevelNames } from 'app/enums/logging-level.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextReplication } from 'app/helptext/data-protection/replication/replication';
import { ReplicationCreate } from 'app/interfaces/replication-task.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ReplicationGeneralModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';

/** The General section's rules, applied by the form to its `general` group. */
export function generalSchema(path: SchemaPathTree<ReplicationGeneralModel>): void {
  required(path.name);
}

/** The General section's part of the payload. Direction goes out even for a local task, which hides it. */
export function generalPayload(general: ReplicationGeneralModel): Partial<ReplicationCreate> {
  return {
    ...general,
    logging_level: general.logging_level === LoggingLevel.Default ? null : general.logging_level,
  };
}

@Component({
  selector: 'ix-replication-general-section',
  templateUrl: './general-section.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
  ],
})
export class GeneralSectionComponent {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  /** The form's `general` group. */
  readonly form = input.required<FieldTree<ReplicationGeneralModel>>();

  protected readonly directions = mapToOptions(directionNames, this.translate);
  protected readonly loggingLevels = mapToOptions(loggingLevelNames, this.translate);
  protected readonly transports = [
    {
      label: 'SSH',
      value: TransportMode.Ssh,
    },
    {
      label: 'SSH+NETCAT',
      value: TransportMode.Netcat,
    },
    {
      label: 'LOCAL',
      value: TransportMode.Local,
    },
  ];

  readonly helptext = helptextReplication;

  protected readonly isLocal = computed(() => this.form().transport().value() === TransportMode.Local);
}
