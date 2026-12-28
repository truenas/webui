import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness, TnSelectHarness, TnStepperComponent } from '@truenas/ui-components';
import { of } from 'rxjs';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { GpuStepComponent, gpuStepSchema } from 'app/pages/vm/vm-wizard/steps/6-gpu-step/gpu-step.component';
import { newVmWizardModel, VmWizardGpuModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';

describe('GpuStepComponent', () => {
  let spectator: Spectator<GpuStepComponent>;
  let loader: HarnessLoader;
  let model: WritableSignal<VmWizardGpuModel>;
  let gpuForm: FieldTree<VmWizardGpuModel>;

  const createComponent = createComponentFactory({
    component: GpuStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockProvider(DialogService),
      mockProvider(GpuService, {
        getRawGpuPciChoices: () => of({
          'GeForce GTX 1080 [0000:03:00.0]': {
            pci_slot: '0000:03:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'GeForce GTX 1080 Ti [0000:04:00.0]': {
            pci_slot: '0000:04:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Intel UHD [0000:00:02.0]': {
            pci_slot: '0000:00:02.0',
            uses_system_critical_devices: true,
            critical_reason: 'Shares an IOMMU group with the host bridge',
          },
        }),
        transformGpuChoicesToOptions: (choices: Record<string, { pci_slot: string }>) => Object.entries(choices).map(
          ([label, choice]) => ({ label, value: choice.pci_slot }),
        ),
      }),
      mockProvider(IsolatedGpuValidatorService, {
        selectionError: jest.fn((gpus: string[]) => of(gpus.length > 1 ? 'Keep one GPU for the host.' : null)),
      }),
    ],
  });

  beforeEach(async () => {
    model = signal({ ...newVmWizardModel().gpu });
    gpuForm = TestBed.runInInjectionContext(() => form(model, gpuStepSchema));
    spectator = createComponent({ props: { form: gpuForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  });

  async function fillForm(): Promise<void> {
    const hideFromMsr = await loader.getHarness(TnCheckboxHarness.with({ label: 'Hide from MSR' }));
    await hideFromMsr.check();

    const ensureDisplayDevice = await loader.getHarness(TnCheckboxHarness.with({ label: 'Ensure Display Device' }));
    await ensureDisplayDevice.check();

    const gpusSelect = await loader.getHarness(TnSelectHarness);
    await gpusSelect.selectOption('GeForce GTX 1080 Ti [0000:04:00.0]');
  }

  it('shows form with GPU fields', async () => {
    await fillForm();

    expect(model()).toEqual({
      hide_from_msr: true,
      ensure_display_device: true,
      gpus: ['0000:04:00.0'],
    });
  });

  it('returns form summary when getSummary() is called', async () => {
    await fillForm();

    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'GPU',
        value: '1 GPU isolated',
      },
    ]);
  });

  it('takes a system-critical GPU back out of the selection and says why', async () => {
    const gpusSelect = await loader.getHarness(TnSelectHarness);
    await gpusSelect.selectOption('Intel UHD [0000:00:02.0]');

    expect(model().gpus).toEqual([]);
    expect(spectator.inject(DialogService).error).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Cannot Select GPU',
      message: expect.stringContaining('Shares an IOMMU group with the host bridge'),
    }));
  });

  it('flags a selection that leaves the host no GPU', async () => {
    const gpusSelect = await loader.getHarness(TnSelectHarness);
    await gpusSelect.selectOption('GeForce GTX 1080 [0000:03:00.0]');
    await gpusSelect.selectOption('GeForce GTX 1080 Ti [0000:04:00.0]');
    await spectator.fixture.whenStable();

    expect(gpuForm.gpus().errors()).toEqual([
      expect.objectContaining({ kind: 'gpus', message: 'Keep one GPU for the host.' }),
    ]);
    expect(gpuForm().valid()).toBe(false);
  });
});
