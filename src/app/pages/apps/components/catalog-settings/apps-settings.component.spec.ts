import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnCheckboxGroupHarness, TnCheckboxHarness, TnFormListHarness } from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { JobState } from 'app/enums/job-state.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { AdvancedConfig } from 'app/interfaces/advanced-config.interface';
import { CatalogConfig } from 'app/interfaces/catalog.interface';
import { DockerConfig } from 'app/interfaces/docker-config.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxIpInputWithNetmaskComponent,
} from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import {
  IxIpInputWithNetmaskHarness,
} from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.harness';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AppsSettingsComponent } from 'app/pages/apps/components/catalog-settings/apps-settings.component';
import { DockerStore } from 'app/pages/apps/store/docker.store';
import { FailedJobError } from 'app/services/errors/error.classes';

function getNvidiaProviders(
  advancedConfig: Partial<AdvancedConfig>,
  nvidiaPresent: boolean,
): unknown[] {
  return [
    ...ixFormTestingProviders(),
    mockApi([
      mockCall('catalog.update', null),
      mockCall('catalog.trains', ['stable', 'community', 'test']),
      mockCall('catalog.config', { preferred_trains: ['test'] } as CatalogConfig),
      mockCall('docker.status', null),
      mockCall('docker.config', {
        enable_image_updates: false,
        address_pools: [],
        pool: 'test-pool',
      } as DockerConfig),
      mockCall('system.advanced.nvidia_present', nvidiaPresent),
      mockCall('system.advanced.config', {
        nvidia: false, ...advancedConfig,
      } as CallResponse<WebUiApiDirectory, 'system.advanced.config'>),
      mockCall('system.advanced.update', null),
      mockJob('docker.update', { state: JobState.Success }),
    ]),
    mockProvider(DialogService),
    mockProvider(FormErrorHandlerService),
    mockAuth(),
    mockProvider(DockerStore, { initialize: jest.fn() }),
  ];
}

describe('AppsSettingsComponent', () => {
  let spectator: Spectator<AppsSettingsComponent>;
  let loader: HarnessLoader;

  const dockerConfig = {
    address_pools: [
      { base: '172.17.0.0/12', size: 12 },
    ],
    enable_image_updates: false,
    registry_mirrors: [
      { url: 'https://registry1.example.com', insecure: false },
      { url: 'https://registry2.example.com', insecure: false },
      { url: 'http://insecure.example.com', insecure: true },
    ],
    pool: 'test-pool',
    dataset: 'test-dataset',
  } as DockerConfig;

  const createComponent = createComponentFactory({
    component: AppsSettingsComponent,
    imports: [IxIpInputWithNetmaskComponent],
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('catalog.update', null),
        mockCall('catalog.trains', ['stable', 'community', 'test']),
        mockCall('catalog.config', {
          label: 'TrueNAS',
          preferred_trains: ['test'],
        } as CatalogConfig),
        mockCall('docker.status', null),
        mockCall('docker.config', dockerConfig),
        mockCall('system.advanced.nvidia_present', true),
        mockCall('system.advanced.config', { nvidia: false } as CallResponse<WebUiApiDirectory, 'system.advanced.config'>),
        mockCall('system.advanced.update', null),
        mockJob('docker.update', { state: JobState.Success }),
      ]),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of(null),
        })),
      }),
      mockProvider(FormErrorHandlerService),
      mockAuth(),
      mockProvider(DockerStore, {
        initialize: jest.fn(),
      }),
    ],
  });

  beforeEach(() => {
    // Mock scrollIntoView since it's not available in test environment
    Element.prototype.scrollIntoView = jest.fn();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('loads list of available trains and shows them', async () => {
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('catalog.trains');

    const trains = await loader.getHarness(TnCheckboxGroupHarness);
    expect(await trains.getOptionLabels()).toEqual(['stable', 'community', 'test']);
  });

  it('shows preferred trains when catalog is open for editing', async () => {
    // `IxFormHarness` indexes ix-* controls only, so the migrated tn-checkbox-group is read
    // through the tn-form-field adapter instead.
    const trains = await loader.getHarness(TnFormControlHarness.with({ label: 'Preferred Trains' }));
    expect(await trains.getValue()).toEqual(['test']);
  });

  it('saves catalog updates and reloads catalog apps when form is saved', async () => {
    const trains = await loader.getHarness(TnFormControlHarness.with({ label: 'Preferred Trains' }));
    await trains.setValue(['stable', 'community']);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('catalog.update', [
      { preferred_trains: ['stable', 'community'] },
    ]);
  });

  // The list entries repeat their labels, so each control is addressed by DOM position within
  // its kind rather than through a by-label index that would collapse the three mirrors into one.
  it('shows current docker settings', async () => {
    // Base's label row belongs to its wrapping `tn-form-field`, so the control itself renders no
    // ix-label for `IxFormHarness` to index it under — read it through its own harness.
    const bases = await loader.getAllHarnesses(IxIpInputWithNetmaskHarness);
    expect(await bases[0].getValue()).toBe('172.17.0.0/12');

    const sizes = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Size' }));
    expect(await sizes[0].getValue()).toBe('12');

    const imageUpdatesCheckbox = await loader.getHarness(
      TnCheckboxHarness.with({ label: 'Check for docker image updates' }),
    );
    expect(await imageUpdatesCheckbox.isChecked()).toBe(false);

    const mirrorList = await loader.getHarness(TnFormListHarness.with({ label: 'Registry Mirrors' }));
    expect(await mirrorList.getItemCount()).toBe(3);

    const mirrorUrls = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Mirror URL' }));
    const insecure = await loader.getAllHarnesses(TnCheckboxHarness.with({ label: 'Insecure' }));

    expect(await mirrorUrls[0].getValue()).toBe('https://registry1.example.com');
    expect(await insecure[0].isChecked()).toBe(false);

    expect(await mirrorUrls[1].getValue()).toBe('https://registry2.example.com');
    expect(await insecure[1].isChecked()).toBe(false);

    expect(await mirrorUrls[2].getValue()).toBe('http://insecure.example.com');
    expect(await insecure[2].isChecked()).toBe(true);
  });

  it('shows nvidia checkbox when nvidia GPU is present', async () => {
    const nvidiaCheckbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Enable NVIDIA GPU Support' }));
    expect(nvidiaCheckbox).toBeTruthy();
  });

  it('updates docker settings when form is edited', async () => {
    const imageUpdatesCheckbox = await loader.getHarness(
      TnCheckboxHarness.with({ label: 'Check for docker image updates' }),
    );
    await imageUpdatesCheckbox.check();

    const addressPoolList = await loader.getHarness(TnFormListHarness.with({ label: 'Address Pools' }));
    await addressPoolList.add();

    const bases = await loader.getAllHarnesses(IxIpInputWithNetmaskHarness);
    const sizes = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Size' }));
    await bases[bases.length - 1].setValue('173.17.0.0/12');
    await sizes[sizes.length - 1].setValue(12);

    const mirrorUrls = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Mirror URL' }));
    const insecure = await loader.getAllHarnesses(TnCheckboxHarness.with({ label: 'Insecure' }));

    await mirrorUrls[0].setValue('https://new-secure.example.com');
    await insecure[0].uncheck();

    await mirrorUrls[1].setValue('http://new-insecure.example.com');
    await insecure[1].check();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    // As JSON: signal forms mark each row with a symbol that `toEqual` sees and the wire payload does not.
    const [, dockerUpdate] = jest.mocked(spectator.inject(ApiService).job).mock.calls
      .find(([method]) => method === 'docker.update');
    expect(JSON.parse(JSON.stringify(dockerUpdate))).toEqual([{
      enable_image_updates: true,
      address_pools: [
        { base: '172.17.0.0/12', size: 12 },
        { base: '173.17.0.0/12', size: 12 },
      ],
      registry_mirrors: [
        { url: 'https://new-secure.example.com', insecure: false },
        { url: 'http://new-insecure.example.com', insecure: true },
        { url: 'http://insecure.example.com', insecure: true },
      ],
    }]);

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('system.advanced.update', [{ nvidia: false }]);
  });

  it('keeps Save disabled until a new address pool and registry mirror are filled in', async () => {
    const addressPoolList = await loader.getHarness(TnFormListHarness.with({ label: 'Address Pools' }));
    await addressPoolList.add();
    expect(spectator.component.canSubmit()).toBe(false);

    const bases = await loader.getAllHarnesses(IxIpInputWithNetmaskHarness);
    const sizes = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Size' }));
    await bases[1].setValue('173.17.0.0/12');
    await sizes[1].setValue(24);
    expect(spectator.component.canSubmit()).toBe(true);

    const mirrorList = await loader.getHarness(TnFormListHarness.with({ label: 'Registry Mirrors' }));
    await mirrorList.add();
    const mirrorUrls = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Mirror URL' }));
    await mirrorUrls[3].setValue('not a url');
    expect(spectator.component.canSubmit()).toBe(false);

    await mirrorUrls[3].setValue('https://registry4.example.com');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('removes a registry mirror from the list', async () => {
    const mirrorList = await loader.getHarness(TnFormListHarness.with({ label: 'Registry Mirrors' }));
    await (await mirrorList.getItems())[0].remove();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    const [, dockerUpdate] = jest.mocked(spectator.inject(ApiService).job).mock.calls
      .find(([method]) => method === 'docker.update');
    expect(JSON.parse(JSON.stringify(dockerUpdate))).toEqual([expect.objectContaining({
      registry_mirrors: [
        { url: 'https://registry2.example.com', insecure: false },
        { url: 'http://insecure.example.com', insecure: true },
      ],
    })]);
  });

  it('shows a docker.update refusal for one address pool under that pool', async () => {
    const job = {
      exc_info: {
        type: JobExceptionType.Validation,
        extra: [['docker_update.address_pools.0.base', 'Base network is too small.']],
      },
    } as unknown as Job;
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(throwError(() => new FailedJobError(job)));
    const sizes = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Size' }));
    await sizes[0].setValue(8);

    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.query('.address-pool')).toHaveText('Base network is too small.');
  });

  it('submits nvidia as true when user enables the nvidia checkbox', async () => {
    const nvidiaCheckbox = await loader.getHarness(
      TnCheckboxHarness.with({ label: 'Enable NVIDIA GPU Support' }),
    );
    await nvidiaCheckbox.check();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('system.advanced.update', [{ nvidia: true }]);
  });
});

describe('AppsSettingsComponent - nvidia drivers installed without GPU', () => {
  let spectator: Spectator<AppsSettingsComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: AppsSettingsComponent,
    imports: [IxIpInputWithNetmaskComponent],
    providers: [
      ...getNvidiaProviders({ nvidia: true }, false),
    ],
  });

  beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows nvidia checkbox when nvidia drivers are installed even if GPU is absent', async () => {
    const nvidiaCheckbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Enable NVIDIA GPU Support' }));
    expect(nvidiaCheckbox).toBeTruthy();
  });
});

describe('AppsSettingsComponent - no nvidia GPU and no drivers', () => {
  let spectator: Spectator<AppsSettingsComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: AppsSettingsComponent,
    imports: [IxIpInputWithNetmaskComponent],
    providers: [
      ...getNvidiaProviders({ nvidia: false }, false),
    ],
  });

  beforeEach(() => {
    Element.prototype.scrollIntoView = jest.fn();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('hides nvidia checkbox when no GPU is present and no drivers are installed', async () => {
    const nvidiaCheckbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Enable NVIDIA GPU Support' }));
    expect(nvidiaCheckbox).toBeNull();
  });
});
