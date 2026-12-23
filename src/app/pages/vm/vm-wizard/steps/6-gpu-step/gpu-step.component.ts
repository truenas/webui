import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { FieldTree, SchemaPathTree, validateAsync } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnSelectComponent,
  TnStepperNextDirective,
  TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { map, shareReplay } from 'rxjs';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { VmWizardGpuModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { CriticalGpuPreventionService } from 'app/services/gpu/critical-gpu-prevention.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';

/**
 * The rules of the GPU step, applied by the wizard: `apply(path.gpu, gpuStepSchema)`.
 * The host must keep at least one GPU, so the selection may not isolate all of them.
 */
export function gpuStepSchema(path: SchemaPathTree<VmWizardGpuModel>): void {
  const gpuValidator = inject(IsolatedGpuValidatorService);

  validateAsync(path.gpus, {
    params: ({ value }) => value(),
    factory: (selectedGpus) => rxResource({
      params: selectedGpus,
      stream: ({ params }) => gpuValidator.selectionError(params),
    }),
    onSuccess: (message) => (message ? { kind: 'gpus', message } : null),
    onError: () => null,
  });
}

@Component({
  selector: 'ix-gpu-step',
  templateUrl: './gpu-step.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    TnStepperNextDirective,
    TranslateModule,
  ],
})
export class GpuStepComponent implements SummaryProvider, OnInit {
  private translate = inject(TranslateService);
  private gpuService = inject(GpuService);
  private criticalGpuPrevention = inject(CriticalGpuPreventionService);
  private destroyRef = inject(DestroyRef);

  /** The wizard's `gpu` group. Its rules are {@link gpuStepSchema}. */
  readonly form = input.required<FieldTree<VmWizardGpuModel>>();

  readonly helptext = helptextVmWizard;

  private readonly gpuPciChoices$ = this.gpuService.getRawGpuPciChoices().pipe(
    shareReplay({ refCount: true, bufferSize: 1 }),
  );

  readonly gpuOptions$ = this.gpuPciChoices$.pipe(
    map((choices) => this.gpuService.transformGpuChoicesToOptions(choices)),
  );

  /** Maps `pci_slot` to `critical_reason`; filled in once the GPU choices answer. */
  private criticalGpus = new Map<string, string>();

  ngOnInit(): void {
    this.criticalGpus = this.criticalGpuPrevention.loadCriticalGpus(this.destroyRef, this.gpuPciChoices$);
  }

  /** Takes a system-critical GPU back out of what the user just picked, and says why. */
  protected onGpuSelectionChange(selectedIds: unknown[]): void {
    const allowedIds = this.criticalGpuPrevention.rejectCriticalGpus(
      selectedIds as string[],
      this.criticalGpus,
      this.translate.instant('Cannot Select GPU'),
      this.translate.instant('System-critical GPUs cannot be used for VMs'),
    );
    if (allowedIds) {
      this.form().gpus().value.set(allowedIds);
    }
  }

  getSummary(): SummarySection {
    const gpusSelected = this.form().gpus().value().length;
    if (gpusSelected === 0) {
      return [];
    }

    return [
      {
        label: this.translate.instant('GPU'),
        value: this.translate.instant('{n, plural, one {# GPU} other {# GPUs}} isolated', { n: gpusSelected }),
      },
    ];
  }
}
