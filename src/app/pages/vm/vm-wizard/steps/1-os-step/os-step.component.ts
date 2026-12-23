import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FieldTree, hidden, maxLength, min, pattern, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnBannerComponent,
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnStepperNextDirective,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  VmOs,
  vmOsLabels,
  vmTimeNames,
} from 'app/enums/vm.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { vmNamePattern } from 'app/pages/vm/utils/vm-form-patterns.constant';
import { VmWizardOsModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';

/**
 * The rules of the Operating System step, applied by the wizard: `apply(path.os, osStepSchema)`.
 * The name may not be one an existing VM has. Bind and Password are hidden while Enable Display is off.
 */
export function osStepSchema(path: SchemaPathTree<VmWizardOsModel>): void {
  const api = inject(ApiService);
  const takenNames = toSignal(
    api.query('vm.query', [], { select: ['name'], order_by: ['name'] }).pipe(
      map((vms) => vms.map((vm) => vm.name)),
      catchError((error: unknown) => {
        // By design: if the names cannot be loaded, skip the check; middleware still refuses a duplicate.
        console.error('Failed to load VM names:', error);
        return of([] as string[]);
      }),
    ),
    { initialValue: [] as string[] },
  );

  required(path.os);
  required(path.name);
  pattern(path.name, new RegExp(vmNamePattern));
  validateNotIn(path.name, takenNames);
  min(path.shutdown_timeout, 0);

  hidden(path.vnc_bind, { when: ({ valueOf }) => !valueOf(path.enable_vnc) });
  hidden(path.vnc_password, { when: ({ valueOf }) => !valueOf(path.enable_vnc) });
  required(path.vnc_bind);
  required(path.vnc_password);
  maxLength(path.vnc_password, 8);
}

@Component({
  selector: 'ix-os-step',
  templateUrl: './os-step.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnBannerComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class OsStepComponent implements SummaryProvider {
  private translate = inject(TranslateService);
  private api = inject(ApiService);

  /** The wizard's `os` group. Its rules are {@link osStepSchema}. */
  readonly form = input.required<FieldTree<VmWizardOsModel>>();

  readonly helptext = helptextVmWizard;
  protected readonly InputType = InputType;

  protected readonly isWindows = computed(() => this.form().os().value() === VmOs.Windows);
  protected readonly isVncEnabled = computed(() => !this.form().vnc_bind().hidden());

  readonly osOptions$ = of(mapToOptions(vmOsLabels, this.translate));
  readonly timeOptions$ = of(mapToOptions(vmTimeNames, this.translate));
  readonly bootloaderOptions$ = this.api.call('vm.bootloader_options').pipe(choicesToOptions());
  readonly bindOptions$ = this.api.call('vm.device.bind_choices').pipe(choicesToOptions());

  getSummary(): SummarySection {
    const values = this.form()().value();
    return [
      { label: this.translate.instant('Name'), value: values.name },
      { label: this.translate.instant('Guest Operating System'), value: values.os || '' },
    ];
  }
}
