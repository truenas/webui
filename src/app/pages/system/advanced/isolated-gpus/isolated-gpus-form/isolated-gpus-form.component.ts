import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, validateAsync } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent } from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { CriticalGpuPreventionService } from 'app/services/gpu/critical-gpu-prevention.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';
import { AppState } from 'app/store';
import { advancedConfigUpdated } from 'app/store/system-config/system-config.actions';
import { waitForAdvancedConfig } from 'app/store/system-config/system-config.selectors';

interface IsolatedGpusFormModel {
  isolated_gpu_pci_ids: string[];
}

@Component({
  selector: 'ix-isolated-gpus-form',
  templateUrl: './isolated-gpus-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class IsolatedGpusFormComponent extends IxFormHostForm<boolean, IsolatedGpusFormModel> implements OnInit {
  protected api = inject(ApiService);
  private translate = inject(TranslateService);
  private store$ = inject<Store<AppState>>(Store);
  private gpuValidator = inject(IsolatedGpuValidatorService);
  private gpuService = inject(GpuService);
  private criticalGpuPrevention = inject(CriticalGpuPreventionService);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.SystemAdvancedWrite];

  private readonly model = signal<IsolatedGpusFormModel>({ isolated_gpu_pci_ids: [] });

  protected readonly form = form(this.model, (path) => {
    validateAsync(path.isolated_gpu_pci_ids, {
      params: ({ value }) => value(),
      factory: (selectedGpus) => rxResource({
        params: selectedGpus,
        stream: ({ params }) => this.gpuValidator.selectionError(params),
      }),
      onSuccess: (message) => (message ? { kind: 'gpus', message } : null),
      onError: () => null,
    });
    this.serverErrors.apply(path);
  });

  /** Maps `pci_slot` to `critical_reason`; filled in once the GPU choices answer. */
  private readonly criticalGpus = this.criticalGpuPrevention.loadCriticalGpus(this.destroyRef);

  readonly options$ = this.gpuService.getGpuOptions();

  ngOnInit(): void {
    // A saved id the critical-GPU guard would refuse is loaded as it is: the guard polices the user's
    // selections (`onSelectionChange`), not the config.
    this.loadFormConfig(this.store$.pipe(waitForAdvancedConfig), (config) => {
      this.model.set({ isolated_gpu_pci_ids: config.isolated_gpu_pci_ids });
    });
  }

  /** Takes a system-critical GPU back out of what the user just picked, and says why. */
  protected onSelectionChange(selectedIds: unknown[]): void {
    const allowedIds = this.criticalGpuPrevention.rejectCriticalGpus(
      selectedIds as string[],
      this.criticalGpus,
      this.translate.instant('Cannot Isolate GPU'),
      this.translate.instant('System-critical GPUs cannot be isolated'),
    );
    if (allowedIds) {
      this.form.isolated_gpu_pci_ids().value.set(allowedIds);
    }
  }

  protected handleSubmit = (): SubmitResult => {
    const { isolated_gpu_pci_ids: isolatedGpuPciIds } = this.model();

    return {
      request$: this.api.call('system.advanced.update_gpu_pci_ids', [isolatedGpuPciIds]),
      successMessage: this.translate.instant('Settings saved'),
      onSuccess: () => this.store$.dispatch(advancedConfigUpdated()),
    };
  };
}
