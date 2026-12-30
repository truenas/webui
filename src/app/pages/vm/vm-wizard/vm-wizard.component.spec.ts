import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import { TnButtonHarness, TnFormFieldHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { NEVER, of, throwError } from 'rxjs';
import { JobProgressDialogRef } from 'app/classes/job-progress-dialog-ref.class';
import { GiB } from 'app/constants/bytes.constant';
import {
  mockApi, mockCall, mockJob, mockQuery,
} from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DatasetSync } from 'app/enums/dataset.enum';
import { JobState } from 'app/enums/job-state.enum';
import { ProductType } from 'app/enums/product-type.enum';
import {
  VmBootloader, VmCpuMode, VmDeviceType, VmDiskMode, VmDisplayType, VmTime,
} from 'app/enums/vm.enum';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { SummaryComponent } from 'app/modules/summary/summary.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { VmGpuService } from 'app/pages/vm/utils/vm-gpu.service';
import { OsStepComponent } from 'app/pages/vm/vm-wizard/steps/1-os-step/os-step.component';
import {
  CpuAndMemoryStepComponent,
} from 'app/pages/vm/vm-wizard/steps/2-cpu-and-memory-step/cpu-and-memory-step.component';
import { DiskStepComponent } from 'app/pages/vm/vm-wizard/steps/3-disk-step/disk-step.component';
import {
  NetworkInterfaceStepComponent,
} from 'app/pages/vm/vm-wizard/steps/4-network-interface-step/network-interface-step.component';
import {
  InstallationMediaStepComponent,
} from 'app/pages/vm/vm-wizard/steps/5-installation-media-step/installation-media-step.component';
import { GpuStepComponent } from 'app/pages/vm/vm-wizard/steps/6-gpu-step/gpu-step.component';
import { VmWizardComponent } from 'app/pages/vm/vm-wizard/vm-wizard.component';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { selectProductType } from 'app/store/system-info/system-info.selectors';

describe('VmWizardComponent', () => {
  let spectator: Spectator<VmWizardComponent>;
  let loader: HarnessLoader;
  let nextButton: TnButtonHarness;
  let closedSpy: jest.Mock;

  const createComponent = createComponentFactory({
    component: VmWizardComponent,
    declarations: [
      OsStepComponent,
      CpuAndMemoryStepComponent,
      DiskStepComponent,
      NetworkInterfaceStepComponent,
      InstallationMediaStepComponent,
      GpuStepComponent,

      MockComponent(SummaryComponent),
    ],
    providers: [
      mockProvider(GpuService),
      mockProvider(VmGpuService),
      mockAuth(),
      mockApi([
        mockCall('vm.create', { id: 4 } as CallResponse<WebUiApiDirectory, 'vm.create'>),
        mockQuery('vm.query', []),
        mockCall('vm.port_wizard', { port: 13669 } as CallResponse<WebUiApiDirectory, 'vm.port_wizard'>),
        mockCall('vm.device.create', { id: 1 } as CallResponse<WebUiApiDirectory, 'vm.device.create'>),
        mockCall('pool.dataset.create'),
        mockCall('pool.dataset.delete'),
        mockCall('vm.device.virtual_size', null),
        mockJob('vm.device.convert', { state: JobState.Failed }),

        mockCall('vm.bootloader_options', {
          UEFI: 'UEFI',
        }),
        mockCall('vm.device.bind_choices', {
          '0.0.0.0': '0.0.0.0',
          '10.10.16.82': '10.10.16.82',
        }),
        mockCall('vm.cpu_model_choices', {
          Pentium: 'Pentium',
        }),
        mockCall('vm.maximum_supported_vcpus', 27),
        mockCall('pool.filesystem_choices', [
          'poolio',
        ]),
        mockCall('vm.device.disk_choices', {
          '/dev/zvol/poolio/test-327brn': 'poolio/test-327brn',
        }),
        mockCall('vm.random_mac', '00:00:00:00:00:01'),
        mockCall('filesystem.statfs', { free_bytes: 100 * GiB } as CallResponse<WebUiApiDirectory, 'filesystem.statfs'>),
        mockCall('vm.device.nic_attach_choices', {
          BRIDGE: ['eno2'],
          MACVLAN: [],
        }),
        mockCall('system.advanced.update_gpu_pci_ids', null),
        mockCall('system.advanced.get_gpu_pci_choices', {
          'GeForce GTX 1080 [0000:03:00.0]': {
            pci_slot: '0000:03:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'GeForce GTX 1070 [0000:02:00.0]': {
            pci_slot: '0000:02:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
        }),
      ]),
      mockProvider(GpuService, {
        getRawGpuPciChoices: () => of({
          'GeForce GTX 1080 [0000:03:00.0]': {
            pci_slot: '0000:03:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'GeForce GTX 1070 [0000:02:00.0]': {
            pci_slot: '0000:02:00.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
        }),
        transformGpuChoicesToOptions: (choices: Record<string, { pci_slot: string }>) => Object.entries(choices).map(
          ([label, choice]) => ({ label, value: choice.pci_slot }),
        ),
        addIsolatedGpuPciIds: jest.fn(() => of({})),
        getIsolatedGpuPciIds: jest.fn(() => of([
          '0000:02:00.0',
        ])),
      }),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(),
      }),
      mockProvider(SnackbarService),
      mockProvider(VmGpuService, {
        updateVmGpus: jest.fn(() => of(undefined)),
      }),
      mockProvider(DatasetApiService, {
        updateDataset: jest.fn(() => of({})),
      }),
      provideMockStore({
        selectors: [{ selector: selectProductType, value: ProductType.CommunityEdition }],
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await updateStepHarnesses();
  });

  async function updateStepHarnesses(): Promise<void> {
    // tn-stepper renders only the active step's content, so the single visible
    // Next button and form controls resolve straight from the document-root loader.
    nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
  }

  async function setField(label: string, value: unknown): Promise<void> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    await control.setValue(value);
  }

  async function getFieldValue(label: string): Promise<unknown> {
    const control = await loader.getHarness(TnFormControlHarness.with({ label }));
    return control.getValue();
  }

  async function goToNextStep(): Promise<void> {
    await updateStepHarnesses();
    await nextButton.click();
    await spectator.fixture.whenStable();
  }

  async function fillWizard(): Promise<void> {
    await setField('Guest Operating System', 'Windows');
    await setField('Name', 'test');
    await setField('Enable Display (VNC)', true);
    await setField('Password', '12345678');
    await goToNextStep();

    await goToNextStep();

    await setField('Zvol Location', 'poolio');
    await goToNextStep();

    await setField('Adapter Type', 'Intel e82585 (e1000)');
    await setField('Attach NIC', 'eno2');
    await goToNextStep();

    await setField('Optional: Choose installation media image', '/mnt/iso/FreeNAS-11.3-U3.iso');
    await goToNextStep();

    await setField('GPUs', ['GeForce GTX 1080 [0000:03:00.0]']);
    await goToNextStep();
  }

  async function saveWithFailingImageImport(): Promise<void> {
    jest.spyOn(spectator.inject(DialogService), 'jobDialog').mockReturnValue({
      afterClosed: () => throwError(() => new Error('Bad image')),
    } as unknown as JobProgressDialogRef<unknown>);

    await setField('Guest Operating System', 'Linux');
    await setField('Name', 'test');
    await setField('Enable Display (VNC)', false);
    await goToNextStep();
    await goToNextStep();

    await setField('Import Image', true);
    await setField('Image Source', '/mnt/poolio/disk.qcow2');
    await setField('Zvol Location', 'poolio');
    // Image checks wait for typing to stop.
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    await spectator.fixture.whenStable();
    await goToNextStep();
    await setField('Attach NIC', 'eno2');
    await goToNextStep();
    await goToNextStep();
    await goToNextStep();

    const save = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await save.click();
    await spectator.fixture.whenStable();
  }

  it('sets CPU, memory and disk size defaults when OS is selected', async () => {
    await setField('Guest Operating System', 'Windows');
    await setField('Name', 'test');
    await setField('Enable Display (VNC)', false);
    await goToNextStep();

    expect(await getFieldValue('Virtual CPUs')).toBe('2');
    expect(await getFieldValue('Cores')).toBe('1');
    expect(await getFieldValue('Threads')).toBe('1');
    expect(await getFieldValue('Memory Size')).toBe('4 GiB');

    await goToNextStep();
    expect(await getFieldValue('Size')).toBe('40 GiB');
  });

  it('enables Pin vcpus only once a CPU Set is given', async () => {
    await setField('Guest Operating System', 'Linux');
    await setField('Name', 'test');
    await setField('Enable Display (VNC)', false);
    await goToNextStep();

    const pinVcpus = await loader.getHarness(TnFormControlHarness.with({ label: 'Pin vcpus' }));
    expect(await pinVcpus.isDisabled()).toBe(true);

    await setField('Optional: CPU Set (Examples: 0-3,8-11)', '0-1');
    expect(await pinVcpus.isDisabled()).toBe(false);
  });

  it('goes back to Disks and shows the error under Image Source when the image conversion fails', async () => {
    await saveWithFailingImageImport();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.dataset.delete', [
      expect.stringContaining('poolio/test-'),
      { recursive: false },
    ]);
    expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('vm.create', expect.anything());
    const imageSource = await loader.getHarness(TnFormFieldHarness.with({ label: 'Image Source' }));
    expect(await imageSource.getErrorMessage()).toContain('Image conversion failed');
    expect(closedSpy).not.toHaveBeenCalled();

    // Any edit on Disks clears the failure, so the same image can be tried again.
    await setField('Size', '20 GiB');
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    await spectator.fixture.whenStable();
    expect(await imageSource.hasError()).toBe(false);
    await updateStepHarnesses();
    expect(await nextButton.isDisabled()).toBe(false);
  });

  it('shows summary on the last step of the wizard', async () => {
    await fillWizard();

    const summary = spectator.query(SummaryComponent)!;
    expect(summary.summary).toEqual([
      [
        { label: 'Name', value: 'test' },
        {
          label: 'Guest Operating System',
          value: 'Windows',
        },
      ],
      [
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
          value: '',
        },
        {
          label: 'Memory',
          value: '4 GiB',
        },
      ],
      [
        {
          label: 'Disk',
          value: 'Create new disk image',
        },
        {
          label: 'Disk Description',
          value: '40 GiB AHCI at poolio',
        },
      ],
      [
        {
          label: 'NIC',
          value: 'Intel e82585 (e1000) (eno2)',
        },
      ],
      [
        {
          label: 'Installation Media',
          value: '/mnt/iso/FreeNAS-11.3-U3.iso',
        },
      ],
      [
        {
          label: 'GPU',
          value: '1 GPU isolated',
        },
      ],
    ]);
  });

  it('creates a VM an VM devices when wizard is submitted', async () => {
    await fillWizard();

    jest.clearAllMocks();
    const submit = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await submit.click();

    const api = spectator.inject(ApiService);
    expect(api.call).toHaveBeenCalledWith('vm.create', [{
      autostart: true,
      bootloader: VmBootloader.Uefi,
      cores: 1,
      cpu_mode: VmCpuMode.Custom,
      cpu_model: null,
      cpuset: '',
      description: '',
      ensure_display_device: true,
      enable_secure_boot: false,
      hide_from_msr: false,
      hyperv_enlightenments: false,
      memory: 4096,
      min_memory: null,
      name: 'test',
      nodeset: '',
      pin_vcpus: false,
      shutdown_timeout: 90,
      threads: 1,
      time: VmTime.Local,
      trusted_platform_module: false,
      vcpus: 2,
    }]);
    expect(api.call).toHaveBeenCalledWith('vm.device.create', [{
      vm: 4,
      attributes: {
        dtype: VmDeviceType.Nic,
        mac: '00:00:00:00:00:01',
        nic_attach: 'eno2',
        trust_guest_rx_filters: false,
        type: 'E1000',
      },
    }]);
    expect(api.call).toHaveBeenCalledWith('vm.device.create', [{
      vm: 4,
      attributes: {
        dtype: VmDeviceType.Disk,
        create_zvol: true,
        logical_sectorsize: null,
        physical_sectorsize: null,
        type: VmDiskMode.Ahci,
        zvol_name: expect.stringContaining('poolio/test-'),
        zvol_volsize: 40 * GiB,
      },
    }]);
    expect(api.call).toHaveBeenCalledWith('vm.device.create', [{
      vm: 4,
      attributes: {
        dtype: VmDeviceType.Cdrom,
        path: '/mnt/iso/FreeNAS-11.3-U3.iso',
      },
    }]);
    expect(api.call).toHaveBeenCalledWith('vm.port_wizard');
    expect(api.call).toHaveBeenCalledWith('vm.device.create', [{
      vm: 4,
      attributes: {
        dtype: VmDeviceType.Display,
        bind: '0.0.0.0',
        password: '12345678',
        port: 13669,
        resolution: '1920x1080',
        type: VmDisplayType.Vnc,
        web: false,
      },
    }]);
    expect(spectator.inject(GpuService).addIsolatedGpuPciIds).toHaveBeenCalledWith(
      ['0000:03:00.0'],
    );
    expect(spectator.inject(VmGpuService).updateVmGpus).toHaveBeenCalledWith({ id: 4 }, ['0000:03:00.0']);
    expect(spectator.inject(DatasetApiService).updateDataset).not.toHaveBeenCalled();
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('sets Sync to Always on the new disk zvol on Enterprise', async () => {
    const mockStore$ = spectator.inject(MockStore);
    mockStore$.overrideSelector(selectProductType, ProductType.Enterprise);
    mockStore$.refreshState();
    await fillWizard();

    const submit = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await submit.click();

    expect(spectator.inject(DatasetApiService).updateDataset).toHaveBeenCalledWith(
      expect.stringContaining('poolio/test-'),
      { sync: DatasetSync.Always },
    );
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('keeps the VM and shows an error when Sync cannot be set on the new disk zvol', async () => {
    const mockStore$ = spectator.inject(MockStore);
    mockStore$.overrideSelector(selectProductType, ProductType.Enterprise);
    mockStore$.refreshState();
    jest.spyOn(spectator.inject(DatasetApiService), 'updateDataset')
      .mockReturnValue(throwError(() => new Error('Not authorized')));
    const showError = jest.spyOn(spectator.inject(DialogService), 'error').mockReturnValue(of(true));
    await fillWizard();

    const submit = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await submit.click();

    expect(showError).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Error setting Sync on the disk zvol' }),
    );
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('creates the zvol for an imported image with Sync set to Always on Enterprise', async () => {
    const mockStore$ = spectator.inject(MockStore);
    mockStore$.overrideSelector(selectProductType, ProductType.Enterprise);
    mockStore$.refreshState();
    await saveWithFailingImageImport();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.dataset.create', [
      expect.objectContaining({ sync: DatasetSync.Always }),
    ]);
  });

  // The footerless panel host renders its progress bar from `form()?.isBusy?.()`, an OPTIONAL
  // member — dropping it compiles and passes every other test while silently shipping a wizard
  // whose save gives no feedback.
  it('reports busy to the side panel host while the save is in flight', async () => {
    await fillWizard();
    expect(spectator.component.isBusy()).toBe(false);

    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(NEVER);
    const submit = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await submit.click();

    expect(spectator.component.isBusy()).toBe(true);
  });

  it('reports unsaved changes to the side panel host once a step is edited', async () => {
    expect(spectator.component.hasUnsavedChanges()).toBe(false);

    await setField('Name', 'test');

    expect(spectator.component.hasUnsavedChanges()).toBe(true);
  });
});
