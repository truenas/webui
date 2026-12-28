import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, inject, input,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, hidden, min, pattern, required, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnStepperNextDirective,
  TnStepperPreviousDirective,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { MiB } from 'app/constants/bytes.constant';
import { VmCpuMode, vmCpuModeLabels } from 'app/enums/vm.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';
import { vmCpusetPattern, vmNodesetPattern } from 'app/pages/vm/utils/vm-form-patterns.constant';
import { VmWizardCpuAndMemoryModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * The rules of the CPU And Memory step, applied by the wizard: `apply(path.cpuAndMemory, cpuAndMemoryStepSchema)`.
 * The wizard provides {@link CpuValidatorService}, which caps vCPUs × cores × threads at the host's maximum.
 * Pin vcpus is disabled while CPU Set is empty, since there is nothing to pin to.
 */
export function cpuAndMemoryStepSchema(path: SchemaPathTree<VmWizardCpuAndMemoryModel>): void {
  const translate = inject(TranslateService);
  const cpuValidator = inject(CpuValidatorService);

  [path.vcpus, path.cores, path.threads].forEach((cpuPath) => {
    required(cpuPath);
    min(cpuPath, 1);
  });
  cpuValidator.validateTopology({ vcpus: path.vcpus, cores: path.cores, threads: path.threads });

  pattern(path.cpuset, new RegExp(vmCpusetPattern));
  disabled(path.pin_vcpus, { when: ({ valueOf }) => !valueOf(path.cpuset) });
  hidden(path.cpu_model, { when: ({ valueOf }) => valueOf(path.cpu_mode) !== VmCpuMode.Custom });

  required(path.memory);
  min(path.memory, 256 * MiB, { message: translate.instant(helptextVmWizard.memory_size_err) });
  min(path.min_memory, 20 * MiB, { message: translate.instant(helptextVmWizard.min_memory_size_err) });
  pattern(path.nodeset, new RegExp(vmNodesetPattern));
}

@Component({
  selector: 'ix-cpu-and-memory-step',
  templateUrl: './cpu-and-memory-step.component.html',
  styleUrls: ['./cpu-and-memory-step.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class CpuAndMemoryStepComponent implements SummaryProvider {
  private cpuValidator = inject(CpuValidatorService);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);

  /** The wizard's `cpuAndMemory` group. Its rules are {@link cpuAndMemoryStepSchema}. */
  readonly form = input.required<FieldTree<VmWizardCpuAndMemoryModel>>();

  protected readonly maxVcpus = toSignal(this.cpuValidator.getMaxVcpus().pipe(this.errorHandler.withErrorHandler()));

  readonly helptext = helptextVmWizard;
  protected readonly InputType = InputType;

  readonly cpuModes$ = of(mapToOptions(vmCpuModeLabels, this.translate));
  readonly cpuModels$ = this.api.call('vm.cpu_model_choices').pipe(choicesToOptions());

  protected readonly isCpuCustom = computed(() => !this.form().cpu_model().hidden());

  getSummary(): SummarySection {
    const values = this.form()().value();

    const cpuConfiguration = [
      this.translate.instant('{n, plural, one {# CPU} other {# CPUs}}', { n: values.vcpus }),
      this.translate.instant('{n, plural, one {# core} other {# cores}}', { n: values.cores }),
      this.translate.instant('{n, plural, one {# thread} other {# threads}}', { n: values.threads }),
    ].join(', ');

    const summary = [
      {
        label: this.translate.instant('CPU Configuration'),
        value: cpuConfiguration,
      },
      {
        label: this.translate.instant('CPU Mode'),
        value: values.cpu_mode
          ? vmCpuModeLabels.get(values.cpu_mode) || ''
          : '',
      },
    ];

    if (values.cpu_mode === VmCpuMode.Custom) {
      summary.push({
        label: this.translate.instant('CPU Model'),
        value: values.cpu_model || '',
      });
    }

    summary.push({
      label: this.translate.instant('Memory'),
      value: values.memory ? buildNormalizedFileSize(values.memory) : '',
    });

    if (values.min_memory) {
      summary.push({
        label: this.translate.instant('Minimum Memory'),
        value: buildNormalizedFileSize(values.min_memory),
      });
    }

    return summary;
  }
}
