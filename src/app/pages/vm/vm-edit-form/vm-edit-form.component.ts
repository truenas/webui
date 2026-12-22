import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, min, pattern, required, validateAsync,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnBannerComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import {
  Observable, forkJoin, of, switchMap,
} from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { MiB } from 'app/constants/bytes.constant';
import { Role } from 'app/enums/role.enum';
import {
  VmBootloader, VmCpuMode, VmDeviceType, VmState, VmTime, vmCpuModeLabels, vmTimeNames,
} from 'app/enums/vm.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextVmList } from 'app/helptext/vm/vm-list';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';
import { VirtualMachine, VirtualMachineUpdate } from 'app/interfaces/virtual-machine.interface';
import { VmPciPassthroughDevice } from 'app/interfaces/vm-device.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';
import { vmCpusetPattern, vmNodesetPattern } from 'app/pages/vm/utils/vm-form-patterns.constant';
import { VmGpuService } from 'app/pages/vm/utils/vm-gpu.service';
import { CriticalGpuPreventionService } from 'app/services/gpu/critical-gpu-prevention.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';

interface VmEditFormModel {
  name: string;
  description: string;
  time: VmTime | null;
  bootloader: VmBootloader | null;
  shutdown_timeout: number | null;
  autostart: boolean;
  hyperv_enlightenments: boolean;
  trusted_platform_module: boolean;
  vcpus: number | null;
  cores: number | null;
  threads: number | null;
  cpuset: string;
  pin_vcpus: boolean;
  cpu_mode: VmCpuMode | null;
  cpu_model: string | null;
  memory: number | null;
  min_memory: number | null;
  nodeset: string;
  hide_from_msr: boolean;
  ensure_display_device: boolean;
  gpus: string[];
}

const defaultModel: VmEditFormModel = {
  name: '',
  description: '',
  time: null,
  bootloader: null,
  shutdown_timeout: null,
  autostart: false,
  hyperv_enlightenments: false,
  trusted_platform_module: false,
  vcpus: null,
  cores: null,
  threads: null,
  cpuset: '',
  pin_vcpus: false,
  cpu_mode: null,
  cpu_model: '',
  memory: null,
  min_memory: null,
  nodeset: '',
  hide_from_msr: false,
  ensure_display_device: false,
  gpus: [],
};

@Component({
  selector: 'ix-vm-edit-form',
  templateUrl: './vm-edit-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [CpuValidatorService, SignalFormErrors],
  imports: [
    signalFormImports,
    IxFormComponent,
    TnBannerComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
    AsyncPipe,
  ],
})
export class VmEditFormComponent extends IxFormHostForm<boolean, VmEditFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private cpuValidator = inject(CpuValidatorService);
  private gpuValidator = inject(IsolatedGpuValidatorService);
  private gpuService = inject(GpuService);
  private vmGpuService = inject(VmGpuService);
  private criticalGpuPrevention = inject(CriticalGpuPreventionService);
  private destroyRef = inject(DestroyRef);
  private serverErrors = inject(SignalFormErrors);

  /**
   * The VM to edit, supplied by the `<tn-side-panel>` host. Required: this form has no add
   * mode, and `handleSubmit` dereferences the VM's id — without it the panel would open a
   * form that looks fine and then throws on Save.
   */
  readonly vmToEdit = input.required<VirtualMachine>();

  readonly requiredRoles = [Role.VmWrite];

  protected readonly InputType = InputType;

  private readonly model = signal<VmEditFormModel>({ ...defaultModel });

  readonly form = form(this.model, (path) => {
    required(path.name);
    min(path.shutdown_timeout, 0);

    [path.vcpus, path.cores, path.threads].forEach((cpuPath) => {
      required(cpuPath);
      min(cpuPath, 1);
    });
    this.cpuValidator.validateTopology({ vcpus: path.vcpus, cores: path.cores, threads: path.threads });

    pattern(path.cpuset, new RegExp(vmCpusetPattern));
    // Pinning needs a CPU set to pin to. Disabled, it is left out of the payload, as before.
    disabled(path.pin_vcpus, { when: ({ valueOf }) => !valueOf(path.cpuset) });
    hidden(path.cpu_model, { when: ({ valueOf }) => valueOf(path.cpu_mode) !== VmCpuMode.Custom });

    min(path.memory, 256 * MiB, { message: this.translate.instant(helptextVmWizard.memory_size_err) });
    min(path.min_memory, 20 * MiB, { message: this.translate.instant(helptextVmWizard.min_memory_size_err) });
    pattern(path.nodeset, new RegExp(vmNodesetPattern));

    validateAsync(path.gpus, {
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

  protected readonly showCpuModelField = computed(() => !this.form.cpu_model().hidden());

  timeOptions$ = of(mapToOptions(vmTimeNames, this.translate));
  bootloaderOptions$ = this.api.call('vm.bootloader_options').pipe(
    choicesToOptions(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  cpuModeOptions$ = of(mapToOptions(vmCpuModeLabels, this.translate));
  cpuModelOptions$ = this.api.call('vm.cpu_model_choices').pipe(
    choicesToOptions(),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  // Single source of truth for GPU PCI choices
  private cachedGpuPciChoices$ = this.gpuService.getRawGpuPciChoices().pipe(
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  // Derive GPU options from the cached source using the service's transformation
  gpuOptions$ = this.cachedGpuPciChoices$.pipe(
    map((choices) => this.gpuService.transformGpuChoicesToOptions(choices)),
  );

  readonly helptext = helptextVmWizard;
  /** Maps `pci_slot` to `critical_reason`; filled in once the GPU choices answer. */
  private criticalGpus = new Map<string, string>();

  protected readonly vmListHelptext = helptextVmList;

  protected existingVm: VirtualMachine;

  /**
   * Resume continues the paused guest without rebooting it, so edits saved while suspended wait for
   * a full stop and start. The form says so before and after Save.
   */
  protected isSuspended = false;

  ngOnInit(): void {
    // Resolved here rather than in a field initializer: the `vmToEdit` input the side-panel
    // host sets is only populated before ngOnInit.
    this.existingVm = this.vmToEdit();
    this.isSuspended = this.existingVm.status.state === VmState.Suspended;

    this.criticalGpus = this.criticalGpuPrevention.loadCriticalGpus(this.destroyRef, this.cachedGpuPciChoices$);
    this.setVmForEdit();
  }

  private setVmForEdit(): void {
    this.model.update((model) => patchModelValue(model, toFormModel({
      ...this.existingVm,
      memory: this.existingVm.memory * MiB,
      min_memory: this.existingVm.min_memory ? this.existingVm.min_memory * MiB : null,
    })));

    this.setupGpuControl(this.existingVm);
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
      this.form.gpus().value.set(allowedIds);
    }
  }

  /**
   * Built from `activeValue()`, not the model: `pin_vcpus` is disabled whenever `cpuset` is empty and is left
   * out then, as `FormGroup.value` left it out, so VMs that never sent the key don't start sending
   * `pin_vcpus: false`. CPU Model is hidden unless CPU Mode is Custom, and is sent as `null` then.
   */
  protected handleSubmit = (): SubmitResult => {
    const values = activeValue(this.form);
    const vmPayload = {
      ...omit(values, 'gpus'),
      memory: Math.round(Number(values.memory) / MiB),
      min_memory: values.min_memory
        ? Math.round(values.min_memory / MiB)
        : null,
    } as VirtualMachineUpdate;

    if (this.model().cpu_mode !== VmCpuMode.Custom) {
      vmPayload.cpu_model = null;
    }

    const gpusIds = this.model().gpus;
    const request$: Observable<unknown> = this.gpuService.addIsolatedGpuPciIds(gpusIds).pipe(
      switchMap(() => forkJoin([
        this.api.call('vm.update', [this.existingVm.id, vmPayload]),
        this.vmGpuService.updateVmGpus(this.existingVm, gpusIds),
      ])),
    );

    return {
      request$,
      successMessage: this.isSuspended
        ? this.translate.instant(helptextVmList.suspendedEditSuccess)
        : this.translate.instant('VM updated successfully.'),
    };
  };

  private setupGpuControl(vm: VirtualMachine): void {
    const vmPciSlots = vm.devices
      ?.filter((device) => device.attributes.dtype === VmDeviceType.Pci)
      ?.map((pciDevice: VmPciPassthroughDevice) => pciDevice.attributes.pptdev) || [];

    this.gpuService.getAllGpus().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((allGpus) => {
      // Only include GPUs that have at least one of their PCI devices attached to the VM
      const vmGpus = allGpus.filter((gpu) => {
        return gpu.devices.some((pciDevice) => vmPciSlots.includes(pciDevice.vm_pci_slot));
      });

      this.model.update((model) => ({ ...model, gpus: vmGpus.map((gpu) => gpu.addr.pci_slot) }));
    });
  }
}
