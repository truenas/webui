import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, output, untracked,
} from '@angular/core';
import {
  disabled, FieldTree, min, required, SchemaPath, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnRadioComponent, TnRadioGroupComponent, TnSelectComponent, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { LifetimeUnit, lifetimeUnitNames } from 'app/enums/lifetime-unit.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { Role } from 'app/enums/role.enum';
import { ScheduleMethod } from 'app/enums/schedule-method.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { Option } from 'app/interfaces/option.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { WhenModel } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';

type ValueOf = <V>(path: SchemaPath<V>) => V;

export interface WhenSchemaContext {
  /** Whether What and Where picked a source on this system, which the wizard takes snapshots of. */
  isSourceLocal: () => boolean;
}

/**
 * The When rules, applied by the wizard to its `when` group. A field that does not apply is disabled: not
 * shown, not checked and not sent.
 */
export function whenSchema(path: SchemaPathTree<WhenModel>, context: WhenSchemaContext): void {
  const isCron = (valueOf: ValueOf): boolean => valueOf(path.schedule_method) === ScheduleMethod.Cron;
  const isCustomRetention = (valueOf: ValueOf): boolean => {
    return valueOf(path.retention_policy) === RetentionPolicy.Custom;
  };

  required(path.schedule_method);
  disabled(path.schedule_picker, { when: ({ valueOf }) => !isCron(valueOf) });
  required(path.schedule_picker);
  // A one-off run asks; a scheduled one always sets the destination read-only.
  disabled(path.readonly, { when: ({ valueOf }) => isCron(valueOf) });

  // The wizard only creates a periodic snapshot task, and so asks how long it keeps snapshots, for a
  // scheduled task from this system.
  const noSourceLifetime = (valueOf: ValueOf): boolean => !context.isSourceLocal() || !isCron(valueOf);
  disabled(path.source_lifetime_value, { when: ({ valueOf }) => noSourceLifetime(valueOf) });
  required(path.source_lifetime_value);
  min(path.source_lifetime_value, 1);
  disabled(path.source_lifetime_unit, { when: ({ valueOf }) => noSourceLifetime(valueOf) });
  required(path.source_lifetime_unit);

  required(path.retention_policy);
  disabled(path.lifetime_value, { when: ({ valueOf }) => !isCustomRetention(valueOf) });
  required(path.lifetime_value);
  min(path.lifetime_value, 1);
  disabled(path.lifetime_unit, { when: ({ valueOf }) => !isCustomRetention(valueOf) });
  required(path.lifetime_unit);
}

@Component({
  selector: 'ix-replication-when',
  templateUrl: './replication-when.component.html',
  styleUrls: ['./replication-when.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnCheckboxComponent,
    TnInputComponent,
    TnSelectComponent,
    SchedulerComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    RequiresRolesDirective,
    TranslateModule,
  ],
})
export class ReplicationWhenComponent implements SummaryProvider {
  private translate = inject(TranslateService);

  /** The wizard's `when` group. */
  readonly form = input.required<FieldTree<WhenModel>>();
  readonly isCustomRetentionVisible = input(true);
  readonly isLoading = input(false);

  readonly save = output();

  /** Drives the stepper's linear gating. */
  readonly completed = computed(() => this.form()().valid());

  readonly helptext = helptextReplicationWizard;
  protected readonly InputType = InputType;
  protected readonly requiredRoles = [Role.ReplicationTaskWrite, Role.ReplicationTaskWritePull];

  protected readonly scheduleMethodOptions = [
    { label: this.translate.instant('Run On a Schedule'), value: ScheduleMethod.Cron },
    { label: this.translate.instant('Run Once'), value: ScheduleMethod.Once },
  ];

  private readonly defaultRetentionPolicyOptions = [
    { label: this.translate.instant('Same as Source'), value: RetentionPolicy.Source },
    { label: this.translate.instant('Never Delete'), value: RetentionPolicy.None },
  ];

  protected readonly lifetimeUnitOptions = [
    { label: this.translate.instant('Hours'), value: LifetimeUnit.Hour },
    { label: this.translate.instant('Days'), value: LifetimeUnit.Day },
    { label: this.translate.instant('Weeks'), value: LifetimeUnit.Week },
    { label: this.translate.instant('Months'), value: LifetimeUnit.Month },
    { label: this.translate.instant('Years'), value: LifetimeUnit.Year },
  ];

  protected readonly retentionPolicyOptions = computed<Option[]>(() => {
    return this.isCustomRetentionVisible()
      ? [
          ...this.defaultRetentionPolicyOptions,
          { label: this.translate.instant('Custom'), value: RetentionPolicy.Custom },
        ]
      : this.defaultRetentionPolicyOptions;
  });

  constructor() {
    // Losing Custom (a source picked by regular expression) puts the policy back to Same as Source.
    let wasVisible = true;
    effect(() => {
      const isVisible = this.isCustomRetentionVisible();
      untracked(() => {
        if (wasVisible && !isVisible) {
          this.form().retention_policy().value.set(RetentionPolicy.Source);
        }
        wasVisible = isVisible;
      });
    });
  }

  getSummary(): SummarySection {
    const summary: SummarySection = [];
    const values = activeValue(this.form());

    if (values.schedule_method === ScheduleMethod.Cron) {
      summary.push({
        label: this.translate.instant(helptextReplicationWizard.scheduleMethodLabel),
        value: this.translate.instant('Run On a Schedule'),
      });
    } else {
      summary.push({
        label: this.translate.instant(helptextReplicationWizard.scheduleMethodLabel),
        value: this.translate.instant('Run Once'),
      });
    }

    if (values.source_lifetime_value != null && values.source_lifetime_unit != null) {
      const unitName = lifetimeUnitNames.get(values.source_lifetime_unit);
      if (unitName) {
        summary.push({
          label: this.translate.instant(helptextReplicationWizard.sourceLifetimeLabel),
          value: `${values.source_lifetime_value} ${this.translate.instant(unitName)}`,
        });
      }
    }

    return summary;
  }

  onSave(): void {
    this.save.emit();
  }
}
