import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import {
  TnBannerHarness, TnButtonHarness, TnCheckboxGroupHarness, TnCheckboxHarness, TnFormFieldHarness, TnInputHarness,
  TnSelectHarness, TnDialog,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import {
  mockApi, mockCall, mockJob, mockQuery,
} from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import {
  ContainerCapabilitiesPolicy, ContainerDeviceType, ContainerIdmapType, ContainerStatus,
} from 'app/enums/container.enum';
import { JobState } from 'app/enums/job-state.enum';
import {
  AvailableUsb, ContainerGlobalConfig, toContainer,
} from 'app/interfaces/container.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ContainerFormComponent } from 'app/pages/containers/components/container-form/container-form.component';
import { ContainersStore } from 'app/pages/containers/stores/containers.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

type ContainerEntry = WebUiQueryEntity<'container.query'>;

describe('ContainerFormComponent', () => {
  let spectator: Spectator<ContainerFormComponent>;
  let loader: HarnessLoader;

  const existingContainerEntry = {
    id: 1,
    uuid: 'test-uuid-123',
    name: 'test-container',
    description: 'Test description',
    cpuset: '0-1',
    memory: 512,
    autostart: true,
    time: 'LOCAL',
    shutdown_timeout: 30,
    dataset: 'pool1/containers/test-container',
    init: '/sbin/init',
    initdir: '/root',
    initenv: { TEST: 'value' },
    inituser: 'root',
    initgroup: 'root',
    idmap: { type: ContainerIdmapType.Default },
    capabilities_policy: ContainerCapabilitiesPolicy.Default,
    capabilities_state: {},
    status: {
      state: ContainerStatus.Running,
      pid: 1234,
      domain_state: null,
    },
  } as ContainerEntry;
  const existingContainer = toContainer(existingContainerEntry);

  const createdContainer = {
    ...existingContainerEntry,
    id: 1,
    name: 'new-container',
  } as ContainerEntry;

  const createComponent = createComponentFactory({
    component: ContainerFormComponent,
    imports: [
      ReactiveFormsModule,
    ],
    providers: [
      mockAuth(),
      mockApi([
        mockCall('container.pool_choices', { pool1: 'pool1', pool2: 'pool2' }),
        mockCall('lxc.config', {
          bridge: 'lxdbr0',
          v4_network: null,
          v6_network: null,
          preferred_pool: 'pool1',
        } as ContainerGlobalConfig),
        mockJob('container.create', { state: JobState.Success, result: createdContainer }),
        mockCall('container.update', existingContainerEntry),
        mockCall('container.get_instance', existingContainerEntry),
        mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
        mockQuery('container.query', []),
        mockCall('container.device.usb_choices', {
          usb_1_1: {
            capability: { vendor_id: '0x046d', product_id: '0x0825' },
            available: true,
            description: 'Web Cam by Logitech',
          } as AvailableUsb,
        }),
        mockCall('container.device.create', null),
        mockCall('container.start'),
      ]),
      mockProvider(ContainersStore, {
        reload: jest.fn(),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of({
            name: 'ubuntu',
            version: '22.04',
          }),
        })),
      }),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of({ result: createdContainer }),
        })),
        // "Not Now" on the start prompt, unless a test answers otherwise.
        confirm: jest.fn(() => of(false)),
      }),
      mockProvider(Router, {
        navigate: jest.fn(),
      }),
      mockProvider(SnackbarService, {
        success: jest.fn(),
      }),
      ...ixFormTestingProviders(),
    ],
  });

  const getInput = (formControlName: string): Promise<TnInputHarness> => loader.getHarness(
    TnInputHarness.with({ selector: `[formControlName="${formControlName}"]` }),
  );

  const getSelect = (formControlName: string): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ selector: `[formControlName="${formControlName}"]` }),
  );

  /**
   * The Advanced/Basic toggle and Save live in the `<tn-side-panel>` footer, not in the form,
   * so both are driven through the host-facing surface the panel container uses.
   */
  const toggleAdvanced = async (): Promise<void> => {
    spectator.component.footerActions[0].onClick();
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };

  const submit = async (): Promise<void> => {
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };

  describe('creating new container', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('does not render its own Save button — the side panel host owns it', async () => {
      const saveButtons = await loader.getAllHarnesses(TnButtonHarness.with({ label: 'Save' }));
      const createButtons = await loader.getAllHarnesses(TnButtonHarness.with({ label: 'Create' }));
      expect([...saveButtons, ...createButtons]).toHaveLength(0);
    });

    it('offers the Advanced Options toggle as a side panel footer action', async () => {
      expect(spectator.component.footerActions).toEqual([
        expect.objectContaining({ label: 'Advanced Options', testId: 'advanced-options' }),
      ]);

      await toggleAdvanced();

      expect(spectator.component.footerActions).toEqual([
        expect.objectContaining({ label: 'Basic Options', testId: 'advanced-options' }),
      ]);
    });

    it('shows Browse Catalog button for image selection', async () => {
      const browseButton = await loader.getHarness(TnButtonHarness.with({ label: 'Browse Catalog' }));
      expect(browseButton).toBeTruthy();
    });

    it('opens image selection dialog when Browse Catalog is clicked', async () => {
      const browseButton = await loader.getHarness(TnButtonHarness.with({ label: 'Browse Catalog' }));
      await browseButton.click();

      expect(spectator.inject(TnDialog).open).toHaveBeenCalled();
    });
  });

  describe('editing existing container', () => {
    const createEditComponent = createComponentFactory({
      component: ContainerFormComponent,
      imports: [
        ReactiveFormsModule,
      ],
      providers: [
        mockAuth(),
        mockApi([
          mockCall('container.pool_choices', { pool1: 'pool1', pool2: 'pool2' }),
          mockCall('lxc.config', {
            bridge: 'lxdbr0',
            v4_network: null,
            v6_network: null,
            preferred_pool: 'pool1',
          } as ContainerGlobalConfig),
          mockJob('container.create', { state: JobState.Success }),
          mockCall('container.update', existingContainerEntry),
          mockCall('container.get_instance', existingContainerEntry),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockQuery('container.query', []),
        ]),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
        }),
        mockProvider(TnDialog, {
          open: jest.fn(() => ({
            closed: of({
              name: 'ubuntu',
              version: '22.04',
            }),
          })),
        }),
        mockProvider(DialogService),
        mockProvider(Router),
        ...ixFormTestingProviders(),
      ],
    });

    beforeEach(async () => {
      spectator = createEditComponent({ props: { editContainer: existingContainer } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      // The typed double answers `container.get_instance` on a microtask.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
    });

    it('sets isEditMode to true', () => {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      expect(spectator.component['isEditMode']()).toBe(true);
    });

    it('does not show pool field when editing', async () => {
      await expect(
        loader.getHarness(TnSelectHarness.with({ selector: '[formControlName="pool"]' })),
      ).rejects.toThrow();
    });

    it('does not show image field when editing', async () => {
      await expect(
        loader.getHarness(TnInputHarness.with({ selector: '[formControlName="image"]' })),
      ).rejects.toThrow();
    });

    it('loads the container being edited from the panel input', () => {
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.get_instance', [1]);
    });

    // Middleware refuses to rename a container that is not stopped - since 26.0 SUSPENDED
    // counts as active too - so the form doesn't offer a rename it would reject.
    it('disables the Name field, because this container is running', async () => {
      const nameInput = await getInput('name');
      expect(await nameInput.isDisabled()).toBe(true);
    });
  });

  describe.each([ContainerStatus.Running, ContainerStatus.Suspended, ContainerStatus.Stopped])(
    'renaming a %s container',
    (state) => {
      const containerEntry = {
        ...existingContainerEntry,
        status: { ...existingContainerEntry.status, state },
      } as ContainerEntry;
      const container = toContainer(containerEntry);

      const createStateComponent = createComponentFactory({
        component: ContainerFormComponent,
        imports: [ReactiveFormsModule],
        providers: [
          mockAuth(),
          mockApi([
            mockCall('container.pool_choices', { pool1: 'pool1' }),
            mockCall('lxc.config', {
              bridge: 'lxdbr0',
              v4_network: null,
              v6_network: null,
              preferred_pool: 'pool1',
            } as ContainerGlobalConfig),
            mockCall('container.get_instance', containerEntry),
            mockCall('lxc.bridge_choices', { lxdbr0: 'lxdbr0' }),
            mockQuery('container.query', []),
          ]),
          mockProvider(ContainersStore),
          mockProvider(TnDialog),
          mockProvider(DialogService),
          mockProvider(Router),
          ...ixFormTestingProviders(),
        ],
      });

      it(`${state === ContainerStatus.Stopped ? 'allows' : 'refuses'} the rename`, async () => {
        spectator = createStateComponent({ props: { editContainer: container } });
        loader = TestbedHarnessEnvironment.loader(spectator.fixture);
        await spectator.fixture.whenStable();
        spectator.detectChanges();

        const nameInput = await getInput('name');
        expect(await nameInput.isDisabled()).toBe(state !== ContainerStatus.Stopped);
      });
    },
  );

  describe('form structure', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('hides CPU Set field in basic view', async () => {
      await expect(
        getInput('cpuset'),
      ).rejects.toThrow();
    });

    it('shows CPU Set field in Advanced Settings', async () => {
      await toggleAdvanced();

      const cpusetInput = await getInput('cpuset');
      expect(cpusetInput).toBeTruthy();
    });
  });

  describe('creating a container', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('submits create job with correct payload when form is submitted', async () => {
      const dialogService = spectator.inject(DialogService);
      const router = spectator.inject(Router);
      const snackbar = spectator.inject(SnackbarService);
      const containersStore = spectator.inject(ContainersStore);
      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      const nameInput = await getInput('name');
      await nameInput.setValue('new-container');

      const descriptionInput = await getInput('description');
      await descriptionInput.setValue('Test container');

      const autostartCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Autostart' }));
      await autostartCheckbox.uncheck();

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      expect(spectator.component.canSubmit()).toBe(true);

      await submit();

      expect(dialogService.jobDialog).toHaveBeenCalled();
      const jobDialogCall = (dialogService.jobDialog as jest.Mock).mock.calls[0];
      expect(jobDialogCall[1]).toEqual({ title: 'Creating Container' });

      expect(snackbar.success).toHaveBeenCalledWith('Container created');
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(containersStore.reload).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);

      // "Connect to network" is on by default: the NIC goes on the default bridge.
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.device.create', [{
        container: 1,
        attributes: { dtype: ContainerDeviceType.Nic },
      }]);
    });

    it('explains which bridge the NIC is attached to', async () => {
      const connect = await loader.getHarness(TnCheckboxHarness.with({ label: 'Connect to network' }));
      expect(await connect.isChecked()).toBe(true);

      const fields = await loader.getAllHarnesses(TnFormFieldHarness);
      const tooltips = await Promise.all(fields.map((field) => field.getTooltip()));
      expect(tooltips).toContainEqual(expect.stringContaining('NIC attached to the default bridge, lxdbr0'));
    });

    it('creates an isolated container without a NIC when Connect to network is unchecked', async () => {
      const nameInput = await getInput('name');
      await nameInput.setValue('isolated');

      const connect = await loader.getHarness(TnCheckboxHarness.with({ label: 'Connect to network' }));
      await connect.uncheck();

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });

      await submit();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('container.device.create', expect.anything());
    });

    it('attaches selected USB devices by physical port after the container is created', async () => {
      const nameInput = await getInput('name');
      await nameInput.setValue('new-container');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });

      await toggleAdvanced();

      const usbDevices = await loader.getHarness(TnCheckboxGroupHarness);
      await usbDevices.setValue(['Web Cam by Logitech']);

      await submit();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.device.create', [{
        container: 1,
        attributes: {
          dtype: ContainerDeviceType.Usb,
          device: 'usb_1_1',
          usb: null,
        },
      }]);
      expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);
    });

    describe('start prompt', () => {
      const createContainer = async (): Promise<void> => {
        const nameInput = await getInput('name');
        await nameInput.setValue('new-container');

        // eslint-disable-next-line @typescript-eslint/dot-notation
        spectator.component['form'].patchValue({
          pool: 'pool1',
          image: 'ubuntu:22.04',
        });

        await submit();
      };

      it('asks whether to start the new container and leaves it stopped on Not Now', async () => {
        await createContainer();

        expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
          title: 'Start Container',
          message: 'Container «new-container» was created and is stopped. Start it now?',
          hideCheckbox: true,
          buttonText: 'Start',
          cancelText: 'Not Now',
        });
        expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('container.start', expect.anything());
        expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);
      });

      it('starts the new container when the prompt is confirmed', async () => {
        jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValue(of(true));

        await createContainer();

        expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.start', [1]);
        expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Container created');
        expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);
      });

      it('still opens the new container when starting it fails', async () => {
        jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValue(of(true));
        spectator.inject(MockApiService).mockCallError('container.start', { reason: 'No free memory' });
        const errorHandler = spectator.inject(ErrorHandlerService);
        jest.spyOn(errorHandler, 'showErrorModal').mockImplementation();

        await createContainer();

        expect(errorHandler.showErrorModal).toHaveBeenCalledTimes(1);
        expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);
      });
    });
  });

  describe('memory limit on create', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    const fillRequiredFields = async (): Promise<void> => {
      await (await getInput('name')).setValue('limited');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({ pool: 'pool1', image: 'ubuntu:22.04' });
      await toggleAdvanced();
    };

    it('sends the memory limit in MiB', async () => {
      await fillRequiredFields();
      await (await getInput('memory')).setValue('1024');

      await submit();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ memory: 1024 }),
      ]);
    });

    it('leaves the memory limit out when the field is empty, so the container has no limit', async () => {
      await fillRequiredFields();

      await submit();

      const [[, [payload]]] = (spectator.inject(ApiService).job as jest.Mock).mock.calls;
      expect(payload).not.toHaveProperty('memory');
    });
  });

  describe('updating a container', () => {
    const createEditComponent = createComponentFactory({
      component: ContainerFormComponent,
      imports: [
        ReactiveFormsModule,
      ],
      providers: [
        mockAuth(),
        mockApi([
          mockCall('container.pool_choices', { pool1: 'pool1', pool2: 'pool2' }),
          mockCall('lxc.config', {
            bridge: 'lxdbr0',
            v4_network: null,
            v6_network: null,
            preferred_pool: 'pool1',
          } as ContainerGlobalConfig),
          mockJob('container.create', { state: JobState.Success }),
          mockCall('container.update', { ...existingContainerEntry, name: 'updated-container' }),
          mockCall('container.get_instance', existingContainerEntry),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockQuery('container.query', []),
        ]),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
          containerUpdated: jest.fn(),
        }),
        mockProvider(TnDialog, {
          open: jest.fn(() => ({
            closed: of({
              name: 'ubuntu',
              version: '22.04',
            }),
          })),
        }),
        mockProvider(DialogService),
        mockProvider(Router),
        mockProvider(SnackbarService),
        ...ixFormTestingProviders(),
      ],
    });

    beforeEach(async () => {
      spectator = createEditComponent({ props: { editContainer: existingContainer } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      // The typed double answers `container.get_instance` on a microtask.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
    });

    it('submits update call with only changed fields when form is submitted', async () => {
      const api = spectator.inject(ApiService);
      const snackbar = spectator.inject(SnackbarService);
      const containersStore = spectator.inject(ContainersStore);
      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      const nameInput = await getInput('name');
      await nameInput.setValue('updated-container');

      await submit();

      expect(api.call).toHaveBeenCalledWith('container.update', [
        1,
        expect.objectContaining({
          name: 'updated-container',
        }),
      ]);

      expect(snackbar.success).toHaveBeenCalledWith('Container updated');
      expect(closedSpy).toHaveBeenCalledWith(true);
      expect(containersStore.containerUpdated).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'updated-container' }),
      );
    });
  });

  describe('memory limit on edit', () => {
    const createEditComponent = createComponentFactory({
      component: ContainerFormComponent,
      imports: [ReactiveFormsModule],
      providers: [
        mockAuth(),
        mockApi([
          mockCall('container.pool_choices', { pool1: 'pool1' }),
          mockCall('lxc.config', { bridge: 'lxdbr0', preferred_pool: 'pool1' } as ContainerGlobalConfig),
          mockCall('container.update', existingContainerEntry),
          mockCall('container.get_instance', existingContainerEntry),
          mockQuery('container.query', []),
        ]),
        mockProvider(ContainersStore),
        mockProvider(TnDialog),
        mockProvider(DialogService),
        mockProvider(Router),
        ...ixFormTestingProviders(),
        // Real handler, so the API's validation error reaches the field.
        FormErrorHandlerService,
        mockProvider(ErrorHandlerService),
        provideTnFormFieldErrors(),
      ],
    });

    beforeEach(async () => {
      spectator = createEditComponent({ props: { editContainer: existingContainer } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      await toggleAdvanced();
    });

    it('shows the configured memory limit', async () => {
      expect(await (await getInput('memory')).getValue()).toBe('512');
    });

    it('sends null when the memory limit is cleared', async () => {
      const memoryField = await loader.getHarness(TnFormControlHarness.with({ label: 'Memory Limit (MiB)' }));
      await memoryField.setValue('');

      await submit();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.update', [1, { memory: null }]);
    });

    it('does not send the memory limit when it is unchanged', async () => {
      await (await getInput('description')).setValue('Changed');

      await submit();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.update', [
        1,
        { description: 'Changed' },
      ]);
    });

    it('shows the API validation error on the field for a value below 20 MiB', async () => {
      spectator.inject(MockApiService).mockCallError('container.update', {
        errname: 'EINVAL',
        extra: [['container_update.memory', 'Input should be greater than or equal to 20', 22]],
        trace: { class: 'ValidationErrors', formatted: '', frames: [] },
      });
      await (await getInput('memory')).setValue('10');

      await submit();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.update', [1, { memory: 10 }]);
      const memoryField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Memory Limit (MiB)' }));
      expect(await memoryField.getErrorMessage()).toBe('Input should be greater than or equal to 20');
    });
  });

  describe('preferred pool functionality', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('hides pool selector in basic view when preferred pool is configured', async () => {
      await spectator.fixture.whenStable();
      await expect(
        loader.getHarness(TnSelectHarness.with({ selector: '[formControlName="pool"]' })),
      ).rejects.toThrow();
    });

    it('shows "Use Preferred Pool" checkbox in Advanced Settings when preferred pool is configured', async () => {
      await spectator.fixture.whenStable();

      await toggleAdvanced();
      const usePreferredPoolCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Use Preferred Pool' }));
      expect(usePreferredPoolCheckbox).toBeTruthy();
      expect(await usePreferredPoolCheckbox.isChecked()).toBe(true);
    });

    it('shows pool selector when "Use Preferred Pool" is unchecked', async () => {
      await spectator.fixture.whenStable();

      await toggleAdvanced();

      const usePreferredPoolCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Use Preferred Pool' }));
      await usePreferredPoolCheckbox.uncheck();
      spectator.detectChanges();

      await spectator.fixture.whenStable();
      const poolSelect = await loader.getHarness(TnSelectHarness.with({ selector: '[formControlName="pool"]' }));
      expect(poolSelect).toBeTruthy();
    });

    it('sends empty string for pool when no pool is selected (uses preferred pool)', async () => {
      const dialogService = spectator.inject(DialogService);

      const nameInput = await getInput('name');
      await nameInput.setValue('new-container');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      await submit();

      expect(dialogService.jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({
          pool: '',
          name: 'new-container',
        }),
      ]);
    });
  });

  describe('preferred pool functionality without configured pool', () => {
    const createComponentWithoutPreferredPool = createComponentFactory({
      component: ContainerFormComponent,
      imports: [
        ReactiveFormsModule,
      ],
      providers: [
        mockAuth(),
        mockApi([
          mockCall('container.pool_choices', { pool1: 'pool1', pool2: 'pool2' }),
          mockCall('lxc.config', {
            bridge: 'lxdbr0',
            v4_network: null,
            v6_network: null,
            preferred_pool: null,
          } as ContainerGlobalConfig),
          mockJob('container.create', { state: JobState.Success, result: createdContainer }),
          mockCall('container.update', existingContainerEntry),
          mockCall('container.get_instance', existingContainerEntry),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockQuery('container.query', []),
          mockCall('container.device.usb_choices', {}),
        ]),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
        }),
        mockProvider(TnDialog, {
          open: jest.fn(() => ({
            closed: of({
              name: 'ubuntu',
              version: '22.04',
            }),
          })),
        }),
        mockProvider(DialogService, {
          jobDialog: jest.fn(() => ({
            afterClosed: () => of({ result: createdContainer }),
          })),
          confirm: jest.fn(() => of(false)),
        }),
        mockProvider(Router, {
          navigate: jest.fn(),
        }),
        mockProvider(SnackbarService, {
          success: jest.fn(),
        }),
        ...ixFormTestingProviders(),
      ],
    });

    beforeEach(() => {
      spectator = createComponentWithoutPreferredPool();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows pool selector in basic view when no preferred pool is configured', async () => {
      await spectator.fixture.whenStable();
      const poolSelect = await loader.getHarness(TnSelectHarness.with({ selector: '[formControlName="pool"]' }));
      expect(poolSelect).toBeTruthy();
    });

    it('does not show pool selector in Advanced Settings when no preferred pool is configured', async () => {
      await spectator.fixture.whenStable();

      await toggleAdvanced();

      const poolSelects = await loader.getAllHarnesses(TnSelectHarness.with({ selector: '[formControlName="pool"]' }));
      expect(poolSelects).toHaveLength(1);
    });
  });

  describe('idmap fields', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows ID Map Type in advanced mode for create', async () => {
      await toggleAdvanced();

      const idmapSelect = await getSelect('idmap_type');
      expect(idmapSelect).toBeTruthy();
    });

    it('shows slice input when Isolated is selected', async () => {
      await toggleAdvanced();

      const idmapSelect = await getSelect('idmap_type');
      await idmapSelect.selectOption('Isolated');
      spectator.detectChanges();

      const sliceInput = await getInput('idmap_slice');
      expect(sliceInput).toBeTruthy();
    });

    it('shows privileged warning when Privileged is selected', async () => {
      await toggleAdvanced();

      const idmapSelect = await getSelect('idmap_type');
      await idmapSelect.selectOption('Privileged');
      spectator.detectChanges();

      const warning = await loader.getHarness(TnBannerHarness);
      expect(warning).toBeTruthy();
    });

    it('does not show slice input for Default idmap type', async () => {
      await toggleAdvanced();

      await expect(
        getInput('idmap_slice'),
      ).rejects.toThrow();
    });
  });

  describe('idmap fields in edit mode', () => {
    const createEditComponent = createComponentFactory({
      component: ContainerFormComponent,
      imports: [ReactiveFormsModule],
      providers: [
        mockAuth(),
        mockApi([
          mockCall('container.pool_choices', { pool1: 'pool1' }),
          mockCall('lxc.config', {
            bridge: 'lxdbr0',
            v4_network: null,
            v6_network: null,
            preferred_pool: 'pool1',
          } as ContainerGlobalConfig),
          mockJob('container.create', { state: JobState.Success }),
          mockCall('container.update', existingContainerEntry),
          mockCall('container.get_instance', existingContainerEntry),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic' }),
          mockQuery('container.query', []),
        ]),
        mockProvider(ContainersStore, { initialize: jest.fn() }),
        mockProvider(TnDialog),
        mockProvider(DialogService),
        mockProvider(Router),
        ...ixFormTestingProviders(),
      ],
    });

    beforeEach(async () => {
      spectator = createEditComponent({ props: { editContainer: existingContainer } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      // The typed double answers `container.get_instance` on a microtask.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
    });

    it('does not show ID Map Type in edit mode', async () => {
      await toggleAdvanced();

      await expect(
        getSelect('idmap_type'),
      ).rejects.toThrow();
    });
  });

  describe('capabilities policy options', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('has only Default and Allow All options', async () => {
      await toggleAdvanced();

      const capabilitiesSelect = await getSelect('capabilities_policy');
      const options = await capabilitiesSelect.getOptions();
      expect(options).toEqual(['Default', 'Allow All']);
    });
  });

  describe('idmap payload', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    async function submitWithIdmap(idmapType: ContainerIdmapType, idmapSlice?: number | null): Promise<void> {
      const nameInput = await getInput('name');
      await nameInput.setValue('idmap-test');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
        idmap_type: idmapType,
        ...(idmapSlice !== undefined ? { idmap_slice: idmapSlice } : {}),
      });
      spectator.detectChanges();

      await submit();
    }

    it('sends default idmap when Default is selected', async () => {
      const api = spectator.inject(ApiService);
      await submitWithIdmap(ContainerIdmapType.Default);

      expect(api.job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ idmap: { type: ContainerIdmapType.Default } }),
      ]);
    });

    it('sends null idmap when Privileged is selected', async () => {
      const api = spectator.inject(ApiService);
      await submitWithIdmap(ContainerIdmapType.Privileged);

      expect(api.job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ idmap: null }),
      ]);
    });

    it('sends isolated idmap with slice when Isolated is selected with a slice', async () => {
      const api = spectator.inject(ApiService);
      await submitWithIdmap(ContainerIdmapType.Isolated, 5);

      expect(api.job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ idmap: { type: ContainerIdmapType.Isolated, slice: 5 } }),
      ]);
    });

    it('sends isolated idmap with null slice when Isolated is selected without a slice', async () => {
      const api = spectator.inject(ApiService);
      await submitWithIdmap(ContainerIdmapType.Isolated, null);

      expect(api.job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ idmap: { type: ContainerIdmapType.Isolated, slice: null } }),
      ]);
    });
  });
});
