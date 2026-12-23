import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness, TnFormFieldHarness, TnStepperComponent } from '@truenas/ui-components';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { VmNicType } from 'app/enums/vm.enum';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  NetworkInterfaceStepComponent, networkInterfaceStepSchema,
} from 'app/pages/vm/vm-wizard/steps/4-network-interface-step/network-interface-step.component';
import { newVmWizardModel, VmWizardNicModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';

describe('NetworkInterfaceStepComponent', () => {
  let spectator: Spectator<NetworkInterfaceStepComponent>;
  let loader: HarnessLoader;
  let model: WritableSignal<VmWizardNicModel>;

  const createComponent = createComponentFactory({
    component: NetworkInterfaceStepComponent,
    providers: [
      // Mirrors main.ts: tn-form-field resolves validator messages through this app-wide resolver.
      provideTnFormFieldErrors(),
      mockProvider(TnStepperComponent),
      mockApi([
        mockCall('vm.random_mac', '00:00:00:00:00:01'),
        mockCall('vm.device.nic_attach_choices', {
          BRIDGE: ['eno1'],
          MACVLAN: ['eno2'],
        }),
      ]),
    ],
  });

  async function setField(label: string, value: unknown): Promise<void> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    await control.setValue(value);
  }

  beforeEach(async () => {
    model = signal({ ...newVmWizardModel().nic });
    const nicForm = TestBed.runInInjectionContext(() => form(model, networkInterfaceStepSchema));
    spectator = createComponent({ props: { form: nicForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
  });

  async function fillForm(): Promise<void> {
    await setField('Adapter Type', 'VirtIO');
    await setField('Mac Address', '00:00:00:00:00:AA');
    await setField('Attach NIC', 'eno1');
    const trustGuestFilters = await loader.getHarness(TnCheckboxHarness.with({ label: 'Trust Guest Filters' }));
    await trustGuestFilters.check();
  }

  it('shows form with fields related to NIC', async () => {
    await fillForm();

    expect(model()).toEqual({
      nic_attach: 'eno1',
      nic_mac: '00:00:00:00:00:AA',
      nic_type: VmNicType.Virtio,
      trust_guest_rx_filters: true,
    });
  });

  // Middleware validates custom MACs as colon-separated only; the dash-separated form this
  // field used to accept saved fine and then failed at VM start.
  it('rejects a dash-separated MAC address with a message naming the expected format', async () => {
    await setField('Mac Address', '10-66-6a-1f-f1-b1');

    const macField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Mac Address' }));
    expect(await macField.getErrorMessage())
      .toBe('MAC address must be colon-separated, for example 00:a0:98:1b:2c:3d');
  });

  it('returns field summary when getSummary() is called', async () => {
    await fillForm();

    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'NIC',
        value: 'VirtIO (eno1)',
      },
    ]);
  });

  it('generates random MAC when form is initialized', async () => {
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('vm.random_mac');

    const macAddress = await loader.getHarness(TnFormControlHarness.with({ label: 'Mac Address' }));
    expect(await macAddress.getValue()).toBe('00:00:00:00:00:01');
    expect(model().nic_mac).toBe('00:00:00:00:00:01');
  });
});
