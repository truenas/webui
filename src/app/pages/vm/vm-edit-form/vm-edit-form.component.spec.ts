import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnBannerHarness, TnButtonHarness, TnFormFieldHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import {
  VmBootloader, VmCpuMode, VmDeviceType, VmState, VmTime,
} from 'app/enums/vm.enum';
import { GpuPciChoices } from 'app/interfaces/gpu-pci-choice.interface';
import { VirtualMachine } from 'app/interfaces/virtual-machine.interface';
import { VmDevice } from 'app/interfaces/vm-device.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormMinSubmitFeedbackMs } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import {
  fillControlValues, getControlValues, indexFormControls,
} from 'app/modules/forms/ix-forms/testing/control-harnesses.helpers';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';
import { VmGpuService } from 'app/pages/vm/utils/vm-gpu.service';
import { VmEditFormComponent } from 'app/pages/vm/vm-edit-form/vm-edit-form.component';
import { CriticalGpuPreventionService } from 'app/services/gpu/critical-gpu-prevention.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';

describe('VmEditFormComponent', () => {
  let spectator: Spectator<VmEditFormComponent>;
  let loader: HarnessLoader;
  let closedSpy: jest.Mock;
  const existingVm = {
    id: 4,
    name: 'My VM',
    description: 'My test description',
    time: VmTime.Local,
    bootloader: VmBootloader.Uefi,
    shutdown_timeout: 90,
    autostart: true,
    hyperv_enlightenments: false,
    vcpus: 1,
    cores: 2,
    threads: 3,
    cpuset: '0-3,8-11',
    pin_vcpus: false,
    cpu_mode: VmCpuMode.Custom,
    cpu_model: 'EPYC',
    memory: 257,
    min_memory: 256,
    nodeset: '0-1',
    hide_from_msr: false,
    ensure_display_device: true,
    status: { state: VmState.Stopped },
    devices: [
      {
        vm: 4,
        id: 1,
        attributes: {
          dtype: VmDeviceType.Pci,
          pptdev: 'pci_0000_02_00_0',
        },
      },
    ] as VmDevice[],
  } as VirtualMachine;

  const createComponent = createComponentFactory({
    component: VmEditFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      // Close synchronously on submit — the panel's minimum-feedback timer would otherwise
      // defer `closed` past the end of the test.
      { provide: ixFormMinSubmitFeedbackMs, useValue: 0 },
      mockApi([
        mockCall('vm.bootloader_options', {
          UEFI: 'UEFI',
          UEFI_CSM: 'Legacy BIOS',
        }),
        mockCall('vm.cpu_model_choices', {
          EPYC: 'EPYC',
          Pentium: 'Pentium',
        }),
        mockCall('vm.update', null),
        mockCall('vm.maximum_supported_vcpus', 16),
        mockCall('system.advanced.update_gpu_pci_ids', null),
        mockCall('system.advanced.get_gpu_pci_choices', {
          'GeForce [0000:02:00.0]': {
            pci_slot: '0000:02:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Intel Arc [0000:03:00.0]': {
            pci_slot: '0000:03:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
        }),
      ]),
      mockAuth(),
      mockProvider(DialogService),
      mockProvider(GpuService, {
        getGpuOptions: jest.fn(() => of([
          { label: 'GeForce [0000:02:00.0]', value: '0000:02:00.0' },
          { label: 'Intel Arc [0000:03:00.0]', value: '0000:03:00.0' },
        ])),
        getRawGpuPciChoices: jest.fn(() => of({
          'GeForce [0000:02:00.0]': {
            pci_slot: '0000:02:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Intel Arc [0000:03:00.0]': {
            pci_slot: '0000:03:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
        })),
        transformGpuChoicesToOptions: jest.fn((choices: GpuPciChoices) => {
          return Object.entries(choices).map(([label, choice]) => ({
            value: choice.pci_slot,
            label: choice.uses_system_critical_devices ? `${label} (System Critical)` : label,
            disabled: false,
          }));
        }),
        addIsolatedGpuPciIds: jest.fn(() => of({})),
        getIsolatedGpuPciIds: jest.fn(() => of([
          '0000:02:00.0',
        ])),
        getAllGpus: jest.fn(() => of([
          {
            addr: {
              pci_slot: '0000:02:00.0',
            },
            description: 'Geforce',
            devices: [
              {
                pci_slot: '0000:02:00.0',
                vm_pci_slot: 'pci_0000_02_00_0',
              },
            ],
          },
          {
            addr: {
              pci_slot: '0000:03:00.0',
            },
            description: 'Intel Arc',
            devices: [
              {
                pci_slot: '0000:03:00.0',
                vm_pci_slot: 'pci_0000_03_00_0',
              },
            ],
          },
        ])),
      }),
      mockProvider(VmGpuService, {
        updateVmGpus: jest.fn(() => of(undefined)),
      }),
      mockProvider(CriticalGpuPreventionService, {
        loadCriticalGpus: jest.fn(() => new Map([['0000:04:00.0', 'Shares an IOMMU group with the boot GPU']])),
        rejectCriticalGpus: jest.fn((): string[] | null => null),
      }),
      mockProvider(IsolatedGpuValidatorService, {
        selectionError: jest.fn(() => of(null)),
      }),
    ],
    // Replaces the component's own providers, so both of them have to be listed again.
    componentProviders: [SignalFormErrors, CpuValidatorService],
  });

  const fillForm = async (values: Record<string, unknown>): Promise<void> => {
    await fillControlValues(await indexFormControls(loader), values);
    spectator.detectChanges();
  };

  beforeEach(() => {
    spectator = createComponent({ props: { vmToEdit: existingVm } });
    closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  // `canSubmit()` is what enables the panel footer's Save, and it delegates through a
  // `viewChild(IxFormComponent)` — a broken view query would silently return false, disabling
  // Save in production while every other test here still passed.
  it('gates the panel Save on canSubmit()', () => {
    expect(spectator.component.canSubmit()).toBe(true);

    // Cleared through the field rather than the harness: TnInputHarness.setValue('') sends
    // no keys and throws.
    spectator.component.form.name().value.set('');
    spectator.detectChanges();

    expect(spectator.component.canSubmit()).toBe(false);
  });

  // The panel footer owns Save, so the form itself must render none — an ungated in-form Save
  // would show up twice.
  it('renders no Save of its own — the panel footer owns it', async () => {
    expect(await loader.getAllHarnesses(TnButtonHarness.with({ label: 'Save' }))).toHaveLength(0);
  });

  // Drives the panel's closeGuard; without it an edited form closes silently on backdrop click.
  it('reports unsaved changes to the panel close guard once edited', async () => {
    expect(spectator.component.hasUnsavedChanges()).toBe(false);

    await fillForm({ Name: 'Edited' });

    expect(spectator.component.hasUnsavedChanges()).toBe(true);
  });

  it('labels every field', async () => {
    const fields = await loader.getAllHarnesses(TnFormFieldHarness);
    const labels = await parallel(() => fields.map((field) => field.getLabel()));

    expect(labels).toEqual(expect.arrayContaining([
      'Name', 'Description', 'System Clock', 'Boot Method', 'Shutdown Timeout',
      'Virtual CPUs', 'Cores', 'Threads', 'CPU Mode', 'CPU Model',
    ]));
  });

  it('shows values when existing VM is opened for edit', async () => {
    expect(await getControlValues(await indexFormControls(loader))).toEqual({
      Name: 'My VM',
      Description: 'My test description',
      'System Clock': 'Local',
      'Boot Method': 'UEFI',
      'Shutdown Timeout': '90',
      'Start on Boot': true,
      'Enable Hyper-V Enlightenments': false,
      'Enable Trusted Platform Module (TPM)': false,
      'Virtual CPUs': '1',
      Cores: '2',
      Threads: '3',
      'Optional: CPU Set (Examples: 0-3,8-11)': '0-3,8-11',
      'Pin vcpus': false,
      'CPU Mode': 'Custom',
      'CPU Model': 'EPYC',
      // Byte counts render in a unit that states them exactly (tn-input `InputType.Size`).
      'Memory Size': '257 MiB',
      'Minimum Memory Size': '256 MiB',
      'Optional: NUMA nodeset (Example: 0-1)': '0-1',
      'Hide from MSR': false,
      'Ensure Display Device': true,
      GPUs: 'GeForce [0000:02:00.0]',
    });
  });

  it('saves updated VM when form is edited and saved', async () => {
    await fillForm({
      Name: 'Edited',
      Description: 'New description',
      'Memory Size': '258 mb',
      'Minimum Memory Size': '257 mb',
    });

    // Hosted in a <tn-side-panel>: the panel footer owns Save and calls submit() on the form.
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vm.update', [4, {
      autostart: true,
      bootloader: VmBootloader.Uefi,
      cores: 2,
      cpu_mode: VmCpuMode.Custom,
      cpu_model: 'EPYC',
      cpuset: '0-3,8-11',
      description: 'New description',
      ensure_display_device: true,
      hide_from_msr: false,
      hyperv_enlightenments: false,
      memory: 258,
      min_memory: 257,
      name: 'Edited',
      nodeset: '0-1',
      pin_vcpus: false,
      shutdown_timeout: 90,
      threads: 3,
      time: VmTime.Local,
      trusted_platform_module: false,
      vcpus: 1,
    }]);
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('sends cpu_model as null when CPU Mode is not Custom', async () => {
    await fillForm({
      Name: 'Edited',
      Description: 'New description',
      'CPU Model': 'EPYC',
      'CPU Mode': 'Host Passthrough',
      'Memory Size': '258 mb',
      'Minimum Memory Size': '257 mb',
    });

    // Hosted in a <tn-side-panel>: the panel footer owns Save and calls submit() on the form.
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vm.update', [4, {
      autostart: true,
      bootloader: VmBootloader.Uefi,
      cores: 2,
      cpu_mode: VmCpuMode.HostPassthrough,
      cpu_model: null,
      cpuset: '0-3,8-11',
      description: 'New description',
      ensure_display_device: true,
      hide_from_msr: false,
      hyperv_enlightenments: false,
      memory: 258,
      min_memory: 257,
      name: 'Edited',
      nodeset: '0-1',
      pin_vcpus: false,
      shutdown_timeout: 90,
      threads: 3,
      time: VmTime.Local,
      trusted_platform_module: false,
      vcpus: 1,
    }]);
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('updates GPU devices when form is edited and saved', async () => {
    // Each pick toggles an option of the multi-select: Intel Arc on, GeForce (attached) off.
    await fillForm({ GPUs: 'Intel Arc [0000:03:00.0]' });
    await fillForm({ GPUs: 'GeForce [0000:02:00.0]' });

    // Hosted in a <tn-side-panel>: the panel footer owns Save and calls submit() on the form.
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.inject(GpuService).addIsolatedGpuPciIds).toHaveBeenCalledWith(
      ['0000:03:00.0'],
    );
    expect(spectator.inject(VmGpuService).updateVmGpus).toHaveBeenCalledWith(existingVm, ['0000:03:00.0']);
  });

  it('shows no suspended notice for a VM that is not suspended', async () => {
    expect(await loader.hasHarness(TnBannerHarness)).toBe(false);
  });

  describe('suspended VM', () => {
    const suspendedVm = { ...existingVm, status: { state: VmState.Suspended } } as VirtualMachine;

    beforeEach(() => {
      spectator = createComponent({ props: { vmToEdit: suspendedVm } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('warns that changes apply only after a full stop and start, not on Resume', async () => {
      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('apply only after the VM is fully stopped and started, not on Resume');
    });

    it('repeats the notice in the message shown after saving', async () => {
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        expect.stringContaining('the changes apply only after it is fully stopped and started, not on Resume'),
      );
    });
  });

  describe('GPU API call caching', () => {
    it('should cache GPU PCI choices and share between options and critical prevention', () => {
      const gpuService = spectator.inject(GpuService);
      const getRawSpy = jest.spyOn(gpuService, 'getRawGpuPciChoices');
      const transformSpy = jest.spyOn(gpuService, 'transformGpuChoicesToOptions');

      // Not given a return value of its own: the factory's mock is shared by every test, so one set
      // here would replace the GPU choices for the tests after it.

      // Create a new component instance to test initial subscriptions
      const component = spectator.component;

      // Subscribe to both observables to trigger the caching mechanism
      const subscription1 = component.gpuOptions$.subscribe();
      // eslint-disable-next-line @typescript-eslint/dot-notation
      const subscription2 = component['cachedGpuPciChoices$'].subscribe();

      // Should only call getRawGpuPciChoices once despite multiple subscriptions
      expect(getRawSpy).toHaveBeenCalledTimes(1);

      // Transform should be called when gpuOptions$ is subscribed
      expect(transformSpy).toHaveBeenCalled();

      // Clean up subscriptions
      subscription1.unsubscribe();
      subscription2.unsubscribe();
    });

    it('should provide cached GPU choices to critical GPU prevention', () => {
      expect(spectator.inject(CriticalGpuPreventionService).loadCriticalGpus).toHaveBeenCalledWith(
        expect.any(Object),
        // eslint-disable-next-line @typescript-eslint/dot-notation
        spectator.component['cachedGpuPciChoices$'],
      );
    });
  });

  describe('rules', () => {
    it('disables Pin vcpus while CPU Set is empty and leaves it out of the payload', async () => {
      spectator.component.form.cpuset().value.set('');
      spectator.detectChanges();

      const pinVcpus = await loader.getHarness(TnFormControlHarness.with({ label: 'Pin vcpus' }));
      expect(await pinVcpus.isDisabled()).toBe(true);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vm.update', [4, expect.not.objectContaining({
        pin_vcpus: expect.anything(),
      })]);
    });

    it('shows CPU Model only while CPU Mode is Custom', async () => {
      await fillForm({ 'CPU Mode': 'Host Passthrough' });
      expect(Object.keys(await indexFormControls(loader))).not.toContain('CPU Model');

      await fillForm({ 'CPU Mode': 'Custom' });
      expect(Object.keys(await indexFormControls(loader))).toContain('CPU Model');
    });

    // Cores differ from vCPUs and threads, so the check fails only if each path reads its own field.
    it('refuses a CPU topology over the host maximum on vCPUs, cores and threads', async () => {
      await fillForm({ 'Virtual CPUs': '1', Cores: '17', Threads: '1' });

      const message = 'The product of vCPUs, cores and threads must not exceed 16 on this system.';
      for (const label of ['Virtual CPUs', 'Cores', 'Threads']) {
        const field = await loader.getHarness(TnFormFieldHarness.with({ label }));
        expect(await field.getErrorMessage()).toBe(message);
      }
      expect(spectator.component.canSubmit()).toBe(false);

      await fillForm({ Cores: '16' });
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('refuses a memory size under 256 MiB with its own message', async () => {
      await fillForm({ 'Memory Size': '255 MiB' });

      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Memory Size' }));
      expect(await field.getErrorMessage()).toBe('Allocate at least 256 MiB.');
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('shows the isolated GPU error under GPUs and blocks Save', async () => {
      jest.spyOn(spectator.inject(IsolatedGpuValidatorService), 'selectionError')
        .mockReturnValue(of('At least 1 GPU is required by the host for its functions.'));

      // GeForce is attached already; picking Intel Arc as well selects every GPU.
      await fillForm({ GPUs: 'Intel Arc [0000:03:00.0]' });
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'GPUs' }));
      expect(await field.getErrorMessage()).toBe('At least 1 GPU is required by the host for its functions.');
      expect(spectator.component.canSubmit()).toBe(false);
    });

    // Through the select, so the corrected selection has to survive the select's own write to the field.
    it('takes a system-critical GPU back out of the selection', async () => {
      jest.spyOn(spectator.inject(CriticalGpuPreventionService), 'rejectCriticalGpus')
        .mockReturnValue(['0000:02:00.0']);

      // GeForce is attached already; picking Intel Arc as well is what the user refused to keep.
      await fillForm({ GPUs: 'Intel Arc [0000:03:00.0]' });

      expect(spectator.inject(CriticalGpuPreventionService).rejectCriticalGpus).toHaveBeenCalledWith(
        ['0000:02:00.0', '0000:03:00.0'],
        new Map([['0000:04:00.0', 'Shares an IOMMU group with the boot GPU']]),
        'Cannot Select GPU',
        'System-critical GPUs cannot be used for VMs',
      );
      expect(spectator.component.form.gpus().value()).toEqual(['0000:02:00.0']);
      expect((await getControlValues(await indexFormControls(loader))).GPUs).toBe('GeForce [0000:02:00.0]');
    });
  });
});
