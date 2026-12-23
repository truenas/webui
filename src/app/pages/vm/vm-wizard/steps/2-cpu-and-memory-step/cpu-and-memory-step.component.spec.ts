import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness, TnFormFieldHarness, TnStepperComponent } from '@truenas/ui-components';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { VmCpuMode } from 'app/enums/vm.enum';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';
import {
  CpuAndMemoryStepComponent, cpuAndMemoryStepSchema,
} from 'app/pages/vm/vm-wizard/steps/2-cpu-and-memory-step/cpu-and-memory-step.component';
import { newVmWizardModel, VmWizardCpuAndMemoryModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';

describe('CpuAndMemoryStepComponent', () => {
  let spectator: Spectator<CpuAndMemoryStepComponent>;
  let loader: HarnessLoader;
  let model: WritableSignal<VmWizardCpuAndMemoryModel>;
  let cpuForm: FieldTree<VmWizardCpuAndMemoryModel>;

  const createComponent = createComponentFactory({
    component: CpuAndMemoryStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockCall('vm.maximum_supported_vcpus', 27),
        mockCall('vm.cpu_model_choices', {
          486: '486',
          EPYC: 'EPYC',
        }),
      ]),
      // The wizard provides it; its schema and the step's warning share it.
      CpuValidatorService,
      provideTnFormFieldErrors(),
    ],
  });

  async function setField(label: string, value: unknown): Promise<void> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    await control.setValue(value);
  }

  async function getPinVcpus(): Promise<TnCheckboxHarness> {
    return loader.getHarness(TnCheckboxHarness.with({ label: 'Pin vcpus' }));
  }

  beforeEach(async () => {
    model = signal({ ...newVmWizardModel().cpuAndMemory });
    cpuForm = TestBed.runInInjectionContext(() => form(model, cpuAndMemoryStepSchema));
    spectator = createComponent({ props: { form: cpuForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  });

  async function fillForm(): Promise<void> {
    await setField('Virtual CPUs', '2');
    await setField('Cores', '1');
    await setField('Threads', '1');
    await setField('Optional: CPU Set (Examples: 0-3,8-11)', '2');
    await (await getPinVcpus()).check();
    await setField('CPU Mode', 'Custom');
    await setField('CPU Model', 'EPYC');
    await setField('Memory Size', '1 GiB');
    await setField('Minimum Memory Size', '512 MiB');
    await setField('Optional: NUMA nodeset (Example: 0-1)', '2');
  }

  it('shows a form with fields for CPU and Memory settings', async () => {
    await fillForm();
    expect(model()).toEqual({
      vcpus: 2,
      cores: 1,
      threads: 1,
      cpuset: '2',
      pin_vcpus: true,
      cpu_mode: VmCpuMode.Custom,
      cpu_model: 'EPYC',
      memory: 1073741824,
      min_memory: 536870912,
      nodeset: '2',
    });
  });

  it('disables Pin vcpus while CPU Set is empty', async () => {
    expect(await (await getPinVcpus()).isDisabled()).toBe(true);
    expect(cpuForm.pin_vcpus().disabled()).toBe(true);

    await setField('Optional: CPU Set (Examples: 0-3,8-11)', '0-1');
    expect(await (await getPinVcpus()).isDisabled()).toBe(false);

    await setField('Optional: CPU Set (Examples: 0-3,8-11)', '');
    expect(await (await getPinVcpus()).isDisabled()).toBe(true);
  });

  it('rejects a minimum memory below the 20 MiB middleware allows', async () => {
    await setField('Minimum Memory Size', '10 MiB');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Minimum Memory Size' }));
    expect(await field.getErrorMessage()).toBe('Allocate at least 20 MiB.');
    expect(cpuForm.min_memory().valid()).toBe(false);
  });

  it('rejects CPU settings whose product is over the host maximum', async () => {
    await setField('Virtual CPUs', '28');

    expect(cpuForm.vcpus().errors()).toEqual([expect.objectContaining({ kind: 'invalidCpus' })]);
    expect(cpuForm().valid()).toBe(false);
  });

  it('returns summary when getSummary() is called', async () => {
    await fillForm();
    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'CPU Configuration',
        value: '2 CPUs, 1 core, 1 thread',
      },
      {
        label: 'CPU Mode',
        value: 'Custom',
      },
      {
        label: 'CPU Model',
        value: 'EPYC',
      },
      {
        label: 'Memory',
        value: '1 GiB',
      },
      {
        label: 'Minimum Memory',
        value: '512 MiB',
      },
    ]);
  });

  it('loads maximum number of vcpus and shows a message about it', async () => {
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.query('.warning-text'))
      .toHaveText('The product of vCPUs, cores and threads must not exceed 27 on this system.');
  });
});
