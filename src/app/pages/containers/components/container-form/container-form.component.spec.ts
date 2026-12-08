import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { when } from 'jest-when';
import { Observable, of, throwError } from 'rxjs';
import { fakeSuccessfulJob } from 'app/core/testing/utils/fake-job.utils';
import { mockCall, mockApi, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import {
  ContainerCapabilitiesPolicy, ContainerDeviceType, ContainerIdmapType, ContainerStatus,
} from 'app/enums/container.enum';
import { ApiTraceFrame } from 'app/interfaces/api-error.interface';
import { AvailableUsb, Container } from 'app/interfaces/container.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxCheckboxHarness } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.harness';
import { IxInputHarness } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.harness';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TooltipHarness } from 'app/modules/tooltip/tooltip.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { ContainerFormComponent } from 'app/pages/containers/components/container-form/container-form.component';
import { ContainersStore } from 'app/pages/containers/stores/containers.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ApiCallError } from 'app/services/errors/error.classes';

describe('ContainerFormComponent', () => {
  let spectator: Spectator<ContainerFormComponent>;
  let loader: HarnessLoader;

  beforeAll(() => {
    Object.defineProperty(global, 'crypto', {
      value: {
        // eslint-disable-next-line @typescript-eslint/naming-convention
        randomUUID: () => 'test-uuid-456',
      },
    });
  });

  const existingContainer: Container = {
    id: 1,
    uuid: 'test-uuid-123',
    name: 'test-container',
    description: 'Test description',
    cpuset: '0-1',
    memory: 512,
    autostart: true,
    time: 'local',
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
  };

  const createdContainer: Container = {
    ...existingContainer,
    id: 1,
    name: 'new-container',
  };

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
        }),
        mockJob('container.create', fakeSuccessfulJob(createdContainer)),
        mockCall('container.update', existingContainer),
        mockCall('container.get_instance', existingContainer),
        mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
        mockCall('container.query', []),
        mockCall('container.device.usb_choices', {
          usb_1_1: {
            capability: { vendor_id: '0x046d', product_id: '0x0825' },
            available: true,
            description: 'Web Cam by Logitech',
          } as AvailableUsb,
        }),
        mockCall('container.device.create'),
        mockCall('container.start'),
      ]),
      mockProvider(SlideInRef, {
        getData: jest.fn(() => undefined as Container | undefined),
        close: jest.fn(),
        requireConfirmationWhen: jest.fn(),
      }),
      mockProvider(ContainersStore, {
        reload: jest.fn(),
      }),
      mockProvider(MatDialog, {
        open: jest.fn(() => ({
          afterClosed: () => of({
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
    ],
  });

  describe('creating new container', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows form title "Add Container"', () => {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      const title = spectator.component['title']();
      expect(title).toBe('Add Container');
    });

    it('sets isAdvancedMode to false by default', () => {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      expect(spectator.component['isAdvancedMode']).toBe(false);
    });

    it('toggles isAdvancedMode when Advanced Options is clicked', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      // eslint-disable-next-line @typescript-eslint/dot-notation
      expect(spectator.component['isAdvancedMode']).toBe(true);

      const basicButton = await loader.getHarness(MatButtonHarness.with({ text: 'Basic Options' }));
      await basicButton.click();

      // eslint-disable-next-line @typescript-eslint/dot-notation
      expect(spectator.component['isAdvancedMode']).toBe(false);
    });

    it('shows Browse Catalog button for image selection', async () => {
      const browseButton = await loader.getHarness(MatButtonHarness.with({ text: 'Browse Catalog' }));
      expect(browseButton).toBeTruthy();
    });

    it('opens image selection dialog when Browse Catalog is clicked', async () => {
      const browseButton = await loader.getHarness(MatButtonHarness.with({ text: 'Browse Catalog' }));
      await browseButton.click();

      expect(spectator.inject(MatDialog).open).toHaveBeenCalled();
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
          }),
          mockJob('container.create'),
          mockCall('container.update', existingContainer),
          mockCall('container.get_instance', existingContainer),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockCall('container.query', []),
        ]),
        mockProvider(SlideInRef, {
          getData: jest.fn(() => existingContainer as Container | undefined),
          close: jest.fn(),
          requireConfirmationWhen: jest.fn(),
        }),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
        }),
        mockProvider(MatDialog, {
          open: jest.fn(() => ({
            afterClosed: () => of({
              name: 'ubuntu',
              version: '22.04',
            }),
          })),
        }),
        mockProvider(DialogService),
        mockProvider(Router),
      ],
    });

    beforeEach(() => {
      spectator = createEditComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows form title with container name', () => {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      const title = spectator.component['title']();
      expect(title).toContain('test-container');
    });

    it('sets isEditMode to true', () => {
      // eslint-disable-next-line @typescript-eslint/dot-notation
      expect(spectator.component['isEditMode']()).toBe(true);
    });

    it('does not show pool field when editing', () => {
      const poolField = spectator.query('ix-select[formcontrolname="pool"]');
      expect(poolField).toBeNull();
    });

    it('does not show image field when editing', () => {
      const imageField = spectator.query('.image-field');
      expect(imageField).toBeNull();
    });

    it('shows Save button instead of Create button', async () => {
      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      expect(saveButton).toBeTruthy();
    });

    // Middleware refuses to rename a container that is not stopped - since 26.0 SUSPENDED
    // counts as active too - so the form doesn't offer a rename it would reject.
    it('disables the Name field, because this container is running', async () => {
      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      expect(await nameInput.isDisabled()).toBe(true);
    });
  });

  describe.each([ContainerStatus.Running, ContainerStatus.Suspended, ContainerStatus.Stopped])(
    'renaming a %s container',
    (state) => {
      const container: Container = { ...existingContainer, status: { ...existingContainer.status, state } };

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
            }),
            mockCall('container.get_instance', container),
            mockCall('lxc.bridge_choices', { lxdbr0: 'lxdbr0' }),
            mockCall('container.query', []),
          ]),
          mockProvider(SlideInRef, {
            getData: jest.fn(() => container as Container | undefined),
            close: jest.fn(),
            requireConfirmationWhen: jest.fn(),
          }),
          mockProvider(ContainersStore),
          mockProvider(MatDialog),
          mockProvider(DialogService),
          mockProvider(Router),
        ],
      });

      it(`${state === ContainerStatus.Stopped ? 'allows' : 'refuses'} the rename`, async () => {
        spectator = createStateComponent();
        loader = TestbedHarnessEnvironment.loader(spectator.fixture);

        const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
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
        loader.getHarness(IxInputHarness.with({ label: 'CPU Set' })),
      ).rejects.toThrow();
    });

    it('shows CPU Set field in Advanced Settings', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const cpusetInput = await loader.getHarness(IxInputHarness.with({ label: 'CPU Set' }));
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
      const slideInRef = spectator.inject(SlideInRef);
      const containersStore = spectator.inject(ContainersStore);

      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('new-container');

      const descriptionInput = await loader.getHarness(IxInputHarness.with({ label: 'Description' }));
      await descriptionInput.setValue('Test container');

      const autostartCheckbox = await loader.getHarness(IxCheckboxHarness.with({ label: 'Autostart' }));
      await autostartCheckbox.setValue(false);

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
      expect(await submitButton.isDisabled()).toBe(false);

      await submitButton.click();

      expect(dialogService.jobDialog).toHaveBeenCalled();
      const jobDialogCall = (dialogService.jobDialog as jest.Mock).mock.calls[0];
      expect(jobDialogCall[1]).toEqual({ title: 'Creating Container' });

      expect(snackbar.success).toHaveBeenCalledWith('Container created');
      expect(slideInRef.close).toHaveBeenCalledWith({ response: true, error: false });
      expect(containersStore.reload).toHaveBeenCalled();
      expect(router.navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);

      // "Connect to network" is on by default: the NIC goes on the default bridge.
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.device.create', [{
        container: 1,
        attributes: { dtype: ContainerDeviceType.Nic },
      }]);
    });

    it('explains which bridge the NIC is attached to', async () => {
      const connect = await loader.getHarness(IxCheckboxHarness.with({ label: 'Connect to network' }));
      expect(await connect.getValue()).toBe(true);

      const tooltipHarnesses = await loader.getAllHarnesses(TooltipHarness);
      const tooltips = await Promise.all(tooltipHarnesses.map((tooltip) => tooltip.getMessage()));
      expect(tooltips).toContainEqual(expect.stringContaining('NIC attached to the default bridge, lxdbr0'));
    });

    it('creates an isolated container without a NIC when Connect to network is unchecked', async () => {
      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('isolated');

      const connect = await loader.getHarness(IxCheckboxHarness.with({ label: 'Connect to network' }));
      await connect.setValue(false);

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
      await submitButton.click();

      expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('container.device.create', expect.anything());
    });

    it('attaches selected USB devices by physical port after the container is created', async () => {
      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('new-container');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const usbCheckbox = await loader.getHarness(MatCheckboxHarness.with({ label: 'Web Cam by Logitech' }));
      await usbCheckbox.check();

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
      await submitButton.click();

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
        const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
        await nameInput.setValue('new-container');

        // eslint-disable-next-line @typescript-eslint/dot-notation
        spectator.component['form'].patchValue({
          pool: 'pool1',
          image: 'ubuntu:22.04',
        });
        spectator.detectChanges();

        const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
        await submitButton.click();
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
        const startError = new Error('No free memory');
        when(spectator.inject(ApiService).call)
          .calledWith('container.start', [1])
          .mockReturnValue(throwError(() => startError));
        const errorHandler = spectator.inject(ErrorHandlerService);
        jest.spyOn(errorHandler, 'showErrorModal').mockImplementation();

        await createContainer();

        expect(errorHandler.showErrorModal).toHaveBeenCalledWith(startError);
        expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(['/containers', 'view', 1]);
      });
    });
  });

  describe('memory limit on create', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      await (await loader.getHarness(IxInputHarness.with({ label: 'Name' }))).setValue('limited');
      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({ pool: 'pool1', image: 'ubuntu:22.04' });
      await (await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }))).click();
    });

    it('sends the memory limit in MiB', async () => {
      await (await loader.getHarness(IxInputHarness.with({ label: 'Memory Limit (MiB)' }))).setValue('1024');

      await (await loader.getHarness(MatButtonHarness.with({ text: 'Create' }))).click();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('container.create', [
        expect.objectContaining({ memory: 1024 }),
      ]);
    });

    it('leaves the memory limit out when the field is empty, so the container has no limit', async () => {
      await (await loader.getHarness(MatButtonHarness.with({ text: 'Create' }))).click();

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
          }),
          mockJob('container.create'),
          mockCall('container.update', { ...existingContainer, name: 'updated-container' } as Container),
          mockCall('container.get_instance', existingContainer),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockCall('container.query', []),
        ]),
        mockProvider(SlideInRef, {
          getData: jest.fn(() => existingContainer as Container | undefined),
          close: jest.fn(),
          requireConfirmationWhen: jest.fn(),
        }),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
          containerUpdated: jest.fn(),
        }),
        mockProvider(MatDialog, {
          open: jest.fn(() => ({
            afterClosed: () => of({
              name: 'ubuntu',
              version: '22.04',
            }),
          })),
        }),
        mockProvider(DialogService),
        mockProvider(Router),
        mockProvider(SnackbarService),
      ],
    });

    beforeEach(() => {
      spectator = createEditComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('submits update call with only changed fields when form is submitted', async () => {
      const api = spectator.inject(ApiService);
      const snackbar = spectator.inject(SnackbarService);
      const slideInRef = spectator.inject(SlideInRef);
      const containersStore = spectator.inject(ContainersStore);

      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('updated-container');

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await submitButton.click();

      expect(api.call).toHaveBeenCalledWith('container.update', [
        1,
        expect.objectContaining({
          name: 'updated-container',
        }),
      ]);

      expect(snackbar.success).toHaveBeenCalledWith('Container updated');
      expect(slideInRef.close).toHaveBeenCalledWith({ response: true, error: false });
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
          mockCall('lxc.config', {
            bridge: 'lxdbr0',
            v4_network: null,
            v6_network: null,
            preferred_pool: 'pool1',
          }),
          mockCall('container.update', existingContainer),
          mockCall('container.get_instance', existingContainer),
          mockCall('container.query', []),
        ]),
        mockProvider(SlideInRef, {
          getData: jest.fn(() => existingContainer as Container | undefined),
          close: jest.fn(),
          requireConfirmationWhen: jest.fn(),
        }),
        mockProvider(ContainersStore),
        mockProvider(MatDialog),
        mockProvider(DialogService),
        mockProvider(Router),
        mockProvider(SnackbarService),
        // Real handler, so the API's validation error reaches the field.
        FormErrorHandlerService,
        mockProvider(ErrorHandlerService, {
          withErrorHandler: jest.fn(() => <T>(source$: Observable<T>) => source$),
        }),
      ],
    });

    beforeEach(async () => {
      spectator = createEditComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await (await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }))).click();
    });

    async function getMemoryInput(): Promise<IxInputHarness> {
      return loader.getHarness(IxInputHarness.with({ label: 'Memory Limit (MiB)' }));
    }

    async function save(): Promise<void> {
      await (await loader.getHarness(MatButtonHarness.with({ text: 'Save' }))).click();
    }

    it('shows the configured memory limit', async () => {
      expect(await (await getMemoryInput()).getValue()).toBe('512');
    });

    it('sends null when the memory limit is cleared', async () => {
      await (await getMemoryInput()).setValue('');

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.update', [1, { memory: null }]);
    });

    it('does not send the memory limit when it is unchanged', async () => {
      await (await loader.getHarness(IxInputHarness.with({ label: 'Description' }))).setValue('Changed');

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('container.update', [
        1,
        { description: 'Changed' },
      ]);
    });

    it('shows the API validation error on the field for a value below 20 MiB', async () => {
      const api = spectator.inject(ApiService);
      when(api.call).calledWith('container.update', expect.anything()).mockReturnValue(throwError(() => new ApiCallError({
        code: JsonRpcErrorCode.CallError,
        message: 'Validation error',
        data: {
          error: 11,
          errname: ApiErrorName.Validation,
          extra: [['container_update.memory', 'Input should be greater than or equal to 20', 22]],
          trace: { class: 'ValidationErrors', formatted: '', frames: [] as ApiTraceFrame[] },
          reason: 'Validation error',
        },
      })));
      await (await getMemoryInput()).setValue('10');

      await save();

      expect(api.call).toHaveBeenCalledWith('container.update', [1, { memory: 10 }]);
      expect(spectator.query('ix-input[formControlName="memory"] .manual-message'))
        .toHaveText('Input should be greater than or equal to 20');
    });
  });

  describe('preferred pool functionality', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('hides pool selector in basic view when preferred pool is configured', async () => {
      await spectator.fixture.whenStable();
      const poolSelect = spectator.query('ix-select[formControlName="pool"]');
      expect(poolSelect).toBeNull();
    });

    it('shows "Use Preferred Pool" checkbox in Advanced Settings when preferred pool is configured', async () => {
      await spectator.fixture.whenStable();

      // Click Advanced Options button
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();
      spectator.detectChanges();

      await spectator.fixture.whenStable();
      const usePreferredPoolCheckbox = await loader.getHarness(IxCheckboxHarness.with({ label: 'Use Preferred Pool' }));
      expect(usePreferredPoolCheckbox).toBeTruthy();
      expect(await usePreferredPoolCheckbox.getValue()).toBe(true);
    });

    it('shows pool selector when "Use Preferred Pool" is unchecked', async () => {
      await spectator.fixture.whenStable();

      // Click Advanced Options button
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();
      spectator.detectChanges();

      await spectator.fixture.whenStable();

      // Uncheck "Use Preferred Pool"
      const usePreferredPoolCheckbox = await loader.getHarness(IxCheckboxHarness.with({ label: 'Use Preferred Pool' }));
      await usePreferredPoolCheckbox.setValue(false);
      spectator.detectChanges();

      await spectator.fixture.whenStable();
      const poolSelect = spectator.query('ix-select[formControlName="pool"]');
      expect(poolSelect).toBeTruthy();
    });

    it('sends empty string for pool when no pool is selected (uses preferred pool)', async () => {
      const dialogService = spectator.inject(DialogService);

      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('new-container');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        image: 'ubuntu:22.04',
      });
      spectator.detectChanges();

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
      await submitButton.click();

      expect(dialogService.jobDialog).toHaveBeenCalled();
      const jobDialogCall = (dialogService.jobDialog as jest.Mock).mock.calls[0];
      const jobObservable = jobDialogCall[0];

      // Subscribe to get the actual job parameters
      jobObservable.subscribe((job: { params: unknown[] }) => {
        const payload = job.params[0];
        expect(payload).toMatchObject({
          pool: '',
          name: 'new-container',
        });
      });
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
          }),
          mockJob('container.create', fakeSuccessfulJob(createdContainer)),
          mockCall('container.update', existingContainer),
          mockCall('container.get_instance', existingContainer),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic', lxdbr0: 'lxdbr0' }),
          mockCall('container.query', []),
          mockCall('container.device.usb_choices', {}),
        ]),
        mockProvider(SlideInRef, {
          getData: jest.fn(() => undefined as Container | undefined),
          close: jest.fn(),
          requireConfirmationWhen: jest.fn(),
        }),
        mockProvider(ContainersStore, {
          initialize: jest.fn(),
        }),
        mockProvider(MatDialog, {
          open: jest.fn(() => ({
            afterClosed: () => of({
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
      ],
    });

    beforeEach(() => {
      spectator = createComponentWithoutPreferredPool();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows pool selector in basic view when no preferred pool is configured', async () => {
      await spectator.fixture.whenStable();
      const poolSelect = spectator.query('ix-select[formControlName="pool"]');
      expect(poolSelect).toBeTruthy();
    });

    it('does not show pool selector in Advanced Settings when no preferred pool is configured', async () => {
      await spectator.fixture.whenStable();

      // Click Advanced Options button
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();
      spectator.detectChanges();

      await spectator.fixture.whenStable();

      // Should still only show one pool selector (in basic view)
      const poolSelects = spectator.queryAll('ix-select[formControlName="pool"]');
      expect(poolSelects).toHaveLength(1);
    });
  });

  describe('idmap fields', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows ID Map Type in advanced mode for create', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const idmapSelect = await loader.getHarness(IxSelectHarness.with({ label: 'ID Map Type' }));
      expect(idmapSelect).toBeTruthy();
    });

    it('shows slice input when Isolated is selected', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const idmapSelect = await loader.getHarness(IxSelectHarness.with({ label: 'ID Map Type' }));
      await idmapSelect.setValue('Isolated');
      spectator.detectChanges();

      const sliceInput = await loader.getHarness(IxInputHarness.with({ label: 'ID Map Slice' }));
      expect(sliceInput).toBeTruthy();
    });

    it('shows privileged warning when Privileged is selected', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const idmapSelect = await loader.getHarness(IxSelectHarness.with({ label: 'ID Map Type' }));
      await idmapSelect.setValue('Privileged');
      spectator.detectChanges();

      const warning = spectator.query('ix-warning');
      expect(warning).toBeTruthy();
    });

    it('does not show slice input for Default idmap type', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      await expect(
        loader.getHarness(IxInputHarness.with({ label: 'ID Map Slice' })),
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
          }),
          mockJob('container.create'),
          mockCall('container.update', existingContainer),
          mockCall('container.get_instance', existingContainer),
          mockCall('lxc.bridge_choices', { '[AUTO]': 'Automatic' }),
          mockCall('container.query', []),
        ]),
        mockProvider(SlideInRef, {
          getData: jest.fn(() => existingContainer as Container | undefined),
          close: jest.fn(),
          requireConfirmationWhen: jest.fn(),
        }),
        mockProvider(ContainersStore, { initialize: jest.fn() }),
        mockProvider(MatDialog),
        mockProvider(DialogService),
        mockProvider(Router),
      ],
    });

    beforeEach(() => {
      spectator = createEditComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('does not show ID Map Type in edit mode', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      await expect(
        loader.getHarness(IxSelectHarness.with({ label: 'ID Map Type' })),
      ).rejects.toThrow();
    });
  });

  describe('capabilities policy options', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('has only Default and Allow All options', async () => {
      const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
      await advancedButton.click();

      const capabilitiesSelect = await loader.getHarness(IxSelectHarness.with({ label: 'Capabilities Policy' }));
      const options = await capabilitiesSelect.getOptionLabels();
      expect(options).toEqual(['Default', 'Allow All']);
    });
  });

  describe('idmap payload', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    async function submitWithIdmap(idmapType: ContainerIdmapType, idmapSlice?: number | null): Promise<void> {
      const nameInput = await loader.getHarness(IxInputHarness.with({ label: 'Name' }));
      await nameInput.setValue('idmap-test');

      // eslint-disable-next-line @typescript-eslint/dot-notation
      spectator.component['form'].patchValue({
        pool: 'pool1',
        image: 'ubuntu:22.04',
        idmap_type: idmapType,
        ...(idmapSlice !== undefined ? { idmap_slice: idmapSlice } : {}),
      });
      spectator.detectChanges();

      const submitButton = await loader.getHarness(MatButtonHarness.with({ text: 'Create' }));
      await submitButton.click();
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
