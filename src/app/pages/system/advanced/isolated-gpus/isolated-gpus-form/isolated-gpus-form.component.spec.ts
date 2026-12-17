import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { AdvancedConfig } from 'app/interfaces/advanced-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { ApiService } from 'app/modules/websocket/api.service';
import { IsolatedGpusFormComponent } from 'app/pages/system/advanced/isolated-gpus/isolated-gpus-form/isolated-gpus-form.component';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { selectAdvancedConfig } from 'app/store/system-config/system-config.selectors';

describe('IsolatedGpusFormComponent', () => {
  let spectator: Spectator<IsolatedGpusFormComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const getSelect = (): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ ancestor: 'tn-form-field' }),
  );

  const createComponent = createComponentFactory({
    component: IsolatedGpusFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      provideMockStore({
        selectors: [
          {
            selector: selectAdvancedConfig,
            // Frozen, as NgRx freezes store state in dev mode: the ids must be copied into the model.
            value: Object.freeze({
              isolated_gpu_pci_ids: Object.freeze(['0000:00:02.0']),
            }) as AdvancedConfig,
          },
        ],
      }),
      mockApi([
        mockCall('system.advanced.update_gpu_pci_ids', null),
        mockCall('system.advanced.get_gpu_pci_choices', {
          'Fake HD Graphics [0000:00:01.0]': {
            pci_slot: '0000:00:01.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Intel Corporation HD Graphics 510 [0000:00:02.0]': {
            pci_slot: '0000:00:02.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Critical GPU [0000:00:03.0]': {
            pci_slot: '0000:00:03.0',
            uses_system_critical_devices: true,
            critical_reason: 'Critical devices found: 0000:00:01.0, 0000:00:00.0',
          },
        }),
      ]),
      mockProvider(SystemGeneralService),
      mockProvider(DialogService),
      mockProvider(GpuService, {
        getGpuOptions: () => of([
          { label: 'Fake HD Graphics [0000:00:01.0]', value: '0000:00:01.0', disabled: false },
          { label: 'Intel Corporation HD Graphics 510 [0000:00:02.0]', value: '0000:00:02.0', disabled: false },
          {
            label: 'Critical GPU [0000:00:03.0] (System Critical)',
            value: '0000:00:03.0',
            disabled: false,
          },
        ]),
        getRawGpuPciChoices: () => of({
          'Fake HD Graphics [0000:00:01.0]': {
            pci_slot: '0000:00:01.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Intel Corporation HD Graphics 510 [0000:00:02.0]': {
            pci_slot: '0000:00:02.0',
            uses_system_critical_devices: false,
            critical_reason: '',
          },
          'Critical GPU [0000:00:03.0]': {
            pci_slot: '0000:00:03.0',
            uses_system_critical_devices: true,
            critical_reason: 'Critical devices found: 0000:00:01.0, 0000:00:00.0',
          },
        }),
      }),
      mockProvider(IsolatedGpuValidatorService, {
        selectionError: (selected: string[]) => of(
          selected.length === 3 ? 'At least 1 GPU is required by the host for its functions.' : null,
        ),
      }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
  });

  it('loads current settings and shows them', async () => {
    const select = await getSelect();
    expect(await select.getDisplayText()).toBe('Intel Corporation HD Graphics 510 [0000:00:02.0]');
  });

  it('saves updated settings when Save is pressed', async () => {
    const select = await getSelect();
    // Deselect the pre-selected GPU and select a different one.
    await select.selectOption('Intel Corporation HD Graphics 510 [0000:00:02.0]');
    await select.selectOption('Fake HD Graphics [0000:00:01.0]');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update_gpu_pci_ids', [['0000:00:01.0']]);
  });

  it('takes a system-critical GPU back out of the selection and says why', async () => {
    const select = await getSelect();
    await select.selectOption('Critical GPU [0000:00:03.0] (System Critical)');

    expect(spectator.inject(DialogService).error).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Cannot Isolate GPU',
      message: expect.stringContaining('Critical devices found: 0000:00:01.0, 0000:00:00.0'),
    }));
    expect(await select.getDisplayText()).toBe('Intel Corporation HD Graphics 510 [0000:00:02.0]');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('system.advanced.update_gpu_pci_ids', [['0000:00:02.0']]);
  });

  it('does not let every GPU be isolated', async () => {
    const select = await getSelect();
    await select.selectOption('Fake HD Graphics [0000:00:01.0]');
    // Mocked validator: three selected ids stand for "every GPU the host has".
    // eslint-disable-next-line @typescript-eslint/dot-notation -- `form` is protected
    spectator.component['form'].isolated_gpu_pci_ids().value.set(['0000:00:01.0', '0000:00:02.0', '0000:00:04.0']);
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.query('tn-form-field')).toHaveText('At least 1 GPU is required by the host for its functions.');
    expect(spectator.component.canSubmit()).toBe(false);
  });

  // The critical-GPU guard is wired before the load (so a retried load can't register it twice),
  // which puts the load's own setValue under it. It must police the user's selections only:
  // stripping a saved id on open would also make the stripped value the pristine snapshot.
  describe('when a saved id is a system-critical GPU', () => {
    const createCriticalComponent = createComponentFactory({
      component: IsolatedGpusFormComponent,
      providers: [
        ...ixFormTestingProviders(),
        provideMockStore({
          selectors: [
            {
              selector: selectAdvancedConfig,
              value: {
                isolated_gpu_pci_ids: ['0000:00:03.0'],
              } as AdvancedConfig,
            },
          ],
        }),
        mockApi([mockCall('system.advanced.update_gpu_pci_ids', null)]),
        mockProvider(SystemGeneralService),
        mockProvider(DialogService),
        mockProvider(GpuService, {
          getGpuOptions: () => of([
            { label: 'Critical GPU [0000:00:03.0] (System Critical)', value: '0000:00:03.0', disabled: false },
          ]),
          getRawGpuPciChoices: () => of({
            'Critical GPU [0000:00:03.0]': {
              pci_slot: '0000:00:03.0',
              uses_system_critical_devices: true,
              critical_reason: 'Critical devices found: 0000:00:01.0',
            },
          }),
        }),
        mockProvider(IsolatedGpuValidatorService, {
          selectionError: (selected: string[]) => of(
            selected.length === 3 ? 'At least 1 GPU is required by the host for its functions.' : null,
          ),
        }),
        mockAuth(),
      ],
    });

    beforeEach(() => {
      spectator = createCriticalComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('keeps it selected on open without raising the "Cannot Isolate GPU" error', async () => {
      const select = await getSelect();

      expect(await select.getDisplayText()).toBe('Critical GPU [0000:00:03.0] (System Critical)');
      expect(spectator.inject(DialogService).error).not.toHaveBeenCalled();
    });
  });
});
