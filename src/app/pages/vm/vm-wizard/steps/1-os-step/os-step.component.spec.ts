import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import {
  byRole, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { TnButtonHarness, TnStepperComponent } from '@truenas/ui-components';
import { Subject, throwError } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import {
  VmBootloader, VmOs, VmTime,
} from 'app/enums/vm.enum';
import { VirtualMachine } from 'app/interfaces/virtual-machine.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { OsStepComponent, osStepSchema } from 'app/pages/vm/vm-wizard/steps/1-os-step/os-step.component';
import { newVmWizardModel, VmWizardOsModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';

describe('OsStepComponent', () => {
  let spectator: Spectator<OsStepComponent>;
  let loader: HarnessLoader;
  let model: WritableSignal<VmWizardOsModel>;
  let osForm: FieldTree<VmWizardOsModel>;

  const createComponent = createComponentFactory({
    component: OsStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockQuery('vm.query', [{ name: 'taken' }] as VirtualMachine[]),
        mockCall('vm.bootloader_options', {
          UEFI: 'UEFI',
          UEFI_CSM: 'Legacy BIOS',
        }),
        mockCall('vm.device.bind_choices', {
          '0.0.0.0': '0.0.0.0',
          '10.10.16.82': '10.10.16.82',
        }),
      ]),
      provideTnFormFieldErrors(),
    ],
  });

  async function setField(label: string, value: unknown): Promise<void> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    await control.setValue(value);
  }

  beforeEach(async () => {
    model = signal({ ...newVmWizardModel().os });
    osForm = TestBed.runInInjectionContext(() => form(model, osStepSchema));
    spectator = createComponent({ props: { form: osForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  });

  async function fillForm(): Promise<void> {
    await setField('Guest Operating System', 'Linux');
    await setField('Enable Secure Boot', true);
    await setField('Name', 'vm1');
    await setField('Description', 'My first VM');
    await setField('System Clock', 'UTC');
    await setField('Boot Method', 'UEFI');
    await setField('Shutdown Timeout', '90');
    await setField('Start on Boot', true);
    await setField('Enable Display (VNC)', true);
    await setField('Password', '12345678');
    await setField('Bind', '10.10.16.82');
  }

  it('requires an OS to be selected before the step is valid', async () => {
    await setField('Name', 'vm1');
    await setField('Password', '12345678');

    expect(osForm.os().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    expect(osForm().invalid()).toBe(true);

    await setField('Guest Operating System', 'Linux');

    expect(osForm().valid()).toBe(true);
  });

  it('keeps Next disabled while the name is one an existing VM has', async () => {
    await fillForm();
    const next = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
    expect(await next.isDisabled()).toBe(false);

    await setField('Name', 'taken');
    expect(await next.isDisabled()).toBe(true);
    expect(osForm.name().errors()).toEqual([expect.objectContaining({ kind: 'forbidden' })]);
  });

  it('keeps Next disabled while the name is still being checked against existing VMs', async () => {
    const vms$ = new Subject<VirtualMachine[]>();
    jest.spyOn(TestBed.inject(ApiService), 'query').mockReturnValue(vms$);
    const pendingForm = TestBed.runInInjectionContext(() => {
      return form(signal({
        ...newVmWizardModel().os, os: VmOs.Linux, name: 'vm1', enable_vnc: false,
      }), osStepSchema);
    });
    // Not whenStable(): it would wait for the pending check, which only ends when vms$ emits.
    spectator.setInput('form', pendingForm);
    spectator.detectChanges();

    // The stepper refuses to leave a step that is not complete yet, so a click now would do nothing.
    // Read the button from the DOM: a harness would also wait for the pending check.
    expect(pendingForm.name().pending()).toBe(true);
    expect(spectator.query(byRole('button', { name: 'Next' }))).toBeDisabled();

    vms$.next([{ name: 'taken' }] as VirtualMachine[]);
    vms$.complete();
    await spectator.fixture.whenStable();
    const next = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
    expect(await next.isDisabled()).toBe(false);
  });

  it('shows a form with basic VM fields like name, description, OS, etc.', async () => {
    await fillForm();

    expect(model()).toEqual({
      os: VmOs.Linux,
      name: 'vm1',
      description: 'My first VM',
      time: VmTime.Utc,
      bootloader: VmBootloader.Uefi,
      shutdown_timeout: 90,
      autostart: true,
      enable_vnc: true,
      vnc_bind: '10.10.16.82',
      vnc_password: '12345678',
      hyperv_enlightenments: false,
      enable_secure_boot: true,
      trusted_platform_module: false,
    });
  });

  it('shows Hyper-V Enlightenments checkbox when Windows is selected as OS', async () => {
    await fillForm();
    expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Enable Hyper-V Enlightenments' })))
      .toBeNull();

    await setField('Guest Operating System', 'Windows');
    await setField('Enable Hyper-V Enlightenments', true);

    expect(model()).toMatchObject({
      os: VmOs.Windows,
      hyperv_enlightenments: true,
    });
  });

  it('returns a summary when getSummary is called', async () => {
    await fillForm();

    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'Name',
        value: 'vm1',
      },
      {
        label: 'Guest Operating System',
        value: 'Linux',
      },
    ]);
  });

  describe('VNC Display', () => {
    it('shows VNC fields when Enable Display (VNC) is checked', async () => {
      await setField('Enable Display (VNC)', true);

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Bind' }))).not.toBeNull();
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Password' }))).not.toBeNull();
      expect(osForm.vnc_bind().hidden()).toBe(false);
      expect(osForm.vnc_password().hidden()).toBe(false);
    });

    it('hides VNC fields, and stops checking them, when Enable Display (VNC) is unchecked', async () => {
      await setField('Bind', '10.10.16.82');

      await setField('Enable Display (VNC)', false);

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Bind' }))).toBeNull();
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Password' }))).toBeNull();
      expect(osForm.vnc_bind().hidden()).toBe(true);
      expect(osForm.vnc_password().hidden()).toBe(true);
      // The empty password no longer blocks the step.
      expect(osForm.vnc_password().valid()).toBe(true);
    });

    it('validates VNC password with 8-character limit', async () => {
      await setField('Password', '123456789');

      expect(osForm.vnc_password().invalid()).toBe(true);
      expect(osForm.vnc_password().errors()).toEqual([expect.objectContaining({ kind: 'maxLength' })]);
    });

    it('accepts VNC password with 8 characters or less', async () => {
      await setField('Password', '12345678');

      expect(osForm.vnc_password().valid()).toBe(true);
    });

    it('requires VNC password when VNC is enabled', async () => {
      await setField('Password', '');

      expect(osForm.vnc_password().invalid()).toBe(true);
      expect(osForm.vnc_password().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    });

    it('shows complete form values with VNC enabled', async () => {
      await setField('Guest Operating System', 'Linux');
      await setField('Name', 'vnc-test-vm');
      await setField('Password', 'vncpass');
      await setField('Bind', '10.10.16.82');

      expect(model()).toMatchObject({
        os: VmOs.Linux,
        name: 'vnc-test-vm',
        enable_vnc: true,
        vnc_password: 'vncpass',
        vnc_bind: '10.10.16.82',
      });
    });
  });

  it('skips the name check when the existing VM names cannot be loaded', async () => {
    jest.spyOn(TestBed.inject(ApiService), 'query').mockReturnValue(throwError(() => new Error('down')));
    jest.spyOn(console, 'error').mockImplementation();
    const failedForm = TestBed.runInInjectionContext(() => {
      return form(signal({ ...newVmWizardModel().os, name: 'taken' }), osStepSchema);
    });

    await spectator.fixture.whenStable();

    expect(failedForm.name().pending()).toBe(false);
    expect(failedForm.name().errors()).toEqual([]);
  });
});
