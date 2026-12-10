import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, signal, inject,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormControl,
  FormGroup,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard, MatCardContent } from '@angular/material/card';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  catchError, filter, forkJoin, map, Observable, of, shareReplay, switchMap, take, tap,
} from 'rxjs';
import { slashRootNode } from 'app/constants/basic-root-nodes.constant';
import {
  ContainerCapabilitiesPolicy,
  containerCapabilitiesPolicyLabels,
  ContainerDeviceType,
  ContainerIdmapType,
  containerIdmapTypeLabels,
  containerTimeLabels,
  ContainerTime,
  ContainerRemote,
  ContainerType,
} from 'app/enums/container.enum';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { containersHelptext } from 'app/helptext/containers/containers';
import {
  Container,
  ContainerDevice,
  ContainerEnvVariablesFormGroup,
  ContainerIdmap,
  ContainerUsbDevice,
  CreateContainer,
  UpdateContainer,
} from 'app/interfaces/container.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { IxCheckboxComponent } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.component';
import { IxCheckboxListComponent } from 'app/modules/forms/ix-forms/components/ix-checkbox-list/ix-checkbox-list.component';
import { IxFieldsetComponent } from 'app/modules/forms/ix-forms/components/ix-fieldset/ix-fieldset.component';
import { IxInputComponent } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.component';
import { IxListItemComponent } from 'app/modules/forms/ix-forms/components/ix-list/ix-list-item/ix-list-item.component';
import { IxListComponent } from 'app/modules/forms/ix-forms/components/ix-list/ix-list.component';
import { IxSelectComponent } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.component';
import { WarningComponent } from 'app/modules/forms/ix-forms/components/warning/warning.component';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import {
  forbiddenAsyncValues,
} from 'app/modules/forms/ix-forms/validators/forbidden-values-validation/forbidden-values-validation';
import { LoaderService } from 'app/modules/loader/loader.service';
import { ModalHeaderComponent } from 'app/modules/slide-ins/components/modal-header/modal-header.component';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TestDirective } from 'app/modules/test-id/test.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  SelectImageDialog,
  ContainerImageWithId,
} from 'app/pages/containers/components/container-wizard/select-image-dialog/select-image-dialog.component';
import { ContainerConfigStore } from 'app/pages/containers/stores/container-config.store';
import { ContainersStore } from 'app/pages/containers/stores/containers.store';
import { isContainerActive } from 'app/pages/containers/utils/container-status.utils';
import { defaultNicAttributes, getDefaultNicBridge } from 'app/pages/containers/utils/default-nic-bridge.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

@Component({
  selector: 'ix-container-form',
  templateUrl: './container-form.component.html',
  styleUrls: ['./container-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    IxCheckboxComponent,
    IxCheckboxListComponent,
    IxFieldsetComponent,
    IxInputComponent,
    IxListComponent,
    IxListItemComponent,
    IxSelectComponent,
    MatButton,
    MatCard,
    MatCardContent,
    ModalHeaderComponent,
    ReactiveFormsModule,
    TestDirective,
    TranslateModule,
    FormActionsComponent,
    WarningComponent,
  ],
  providers: [ContainerConfigStore],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class ContainerFormComponent implements OnInit {
  private api = inject(ApiService);
  private formBuilder = inject(NonNullableFormBuilder);
  private matDialog = inject(MatDialog);
  private formErrorHandler = inject(FormErrorHandlerService);
  private translate = inject(TranslateService);
  private snackbar = inject(SnackbarService);
  private dialogService = inject(DialogService);
  private loader = inject(LoaderService);
  protected formatter = inject(IxFormatterService);
  private errorHandler = inject(ErrorHandlerService);
  slideInRef = inject<SlideInRef<Container | undefined, boolean>>(SlideInRef);
  private containersStore = inject(ContainersStore, { optional: true });
  private router = inject(Router);
  private containerConfigStore = inject(ContainerConfigStore);
  private destroyRef = inject(DestroyRef);

  protected readonly isLoading = signal<boolean>(false);
  protected readonly requiredRoles = [Role.ContainerWrite];

  protected readonly slashRootNode = [slashRootNode];

  protected readonly timeOptions$ = of(mapToOptions(containerTimeLabels, this.translate));

  protected readonly capabilitiesPolicyOptions$ = of(mapToOptions(containerCapabilitiesPolicyLabels, this.translate));

  protected readonly idmapTypeOptions$ = of(mapToOptions(containerIdmapTypeLabels, this.translate));
  protected readonly isPrivilegedIdmap = signal(false);
  protected readonly isIsolatedIdmap = signal(false);

  protected readonly forbiddenNames$ = this.api.call('container.query', [
    [], { select: ['name'], order_by: ['name'] },
  ]).pipe(
    map((containers) => containers
      .map((container) => container.name)
      .filter((name) => name !== this.editingContainer?.name)),
  );

  protected isAdvancedMode = false;

  protected readonly isEditMode = signal<boolean>(false);
  protected editingContainer: Container | null = null;
  /** Middleware refuses to rename a container that is not stopped (RUNNING or SUSPENDED). */
  protected readonly isRenameBlocked = signal<boolean>(false);

  protected readonly nameTooltip = computed(() => {
    return this.isRenameBlocked()
      ? this.translate.instant(containersHelptext.renameRequiresStoppedTooltip)
      : this.translate.instant(containersHelptext.nameTooltip);
  });

  protected readonly title = computed(() => {
    if (this.isEditMode()) {
      return this.translate.instant('Edit Container: {name}', {
        name: this.editingContainer?.name || '',
      });
    }
    return this.translate.instant('Add Container');
  });

  protected readonly hasPreferredPool = computed(() => {
    const config = this.containerConfigStore.config();
    return Boolean(config?.preferred_pool);
  });

  /** The bridge `add_nic` attaches the new container's NIC to. */
  protected readonly defaultBridge = computed(() => getDefaultNicBridge(this.containerConfigStore.config()));

  // Observable for config changes (field initializer has injection context)
  private config$ = toObservable(this.containerConfigStore.config);

  protected readonly helptext = containersHelptext;

  /**
   * Devices are offered by the physical port they are plugged into, labeled with the
   * human-readable description middleware returns for each port.
   */
  protected readonly usbDeviceOptions$ = this.api.call('container.device.usb_choices').pipe(
    map((choices) => {
      return Object.entries(choices)
        .filter(([, choice]) => choice.available && choice.description)
        .map(([devicePath, choice]) => ({ label: choice.description, value: devicePath }));
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  poolOptions$ = this.api.call('container.pool_choices').pipe(
    choicesToOptions(),
    tap((options) => {
      if (options.length && !this.form.controls.pool.value && !this.isEditMode()) {
        this.form.controls.pool.setValue(`${options[0].value}`);
      }
    }),
  );

  protected readonly form = this.formBuilder.group({
    name: [
      '',
      [Validators.required, Validators.minLength(1), Validators.maxLength(200), Validators.pattern(/^[a-zA-Z0-9-]+$/)],
      [forbiddenAsyncValues(this.forbiddenNames$)],
    ],
    pool: [''],
    use_preferred_pool: [true],
    description: [''],
    autostart: [true],
    image: [''],
    cpuset: [''],
    memory: [null as number | null],
    time: [ContainerTime.Local],
    shutdown_timeout: [30, [Validators.min(5), Validators.max(300)]],
    init: [null as string | null],
    initdir: [null as string | null],
    inituser: [null as string | null],
    initgroup: [null as string | null],
    idmap_type: [ContainerIdmapType.Default],
    idmap_slice: [null as number | null],
    capabilities_policy: [ContainerCapabilitiesPolicy.Default],
    environment_variables: new FormArray<ContainerEnvVariablesFormGroup>([]),
    use_default_network: [true],
    usb_devices: [[] as string[]],
    disks: this.formBuilder.array<FormGroup<{
      source: FormControl<string>;
      destination?: FormControl<string>;
    }>>([]),
    add_nic: [true],
  });

  private hasSetupValidators = false;

  constructor() {
    this.editingContainer = this.slideInRef.getData();
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form.dirty) {
      event.preventDefault();
    }
  }

  ngOnInit(): void {
    // Initialize config store to load preferred pool settings
    this.containerConfigStore.initialize();

    // Setup form validators when config is loaded (for creation mode only)
    this.config$.pipe(
      filter((config) => config !== null && !this.isEditMode() && !this.hasSetupValidators),
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.hasSetupValidators = true;
      this.setupValidatorsForCreation();
    });

    if (this.editingContainer) {
      this.loadContainerForEditing(this.editingContainer.id);
    } else {
      this.setupForCreation();
    }

    // Handle pool validation based on use_preferred_pool checkbox
    this.form.controls.use_preferred_pool.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((usePreferredPool) => {
      if (this.hasPreferredPool() && !this.isEditMode()) {
        if (usePreferredPool) {
          this.form.controls.pool.clearValidators();
          this.form.controls.pool.setValue('');
        } else {
          this.form.controls.pool.setValidators(Validators.required);
        }
        this.form.controls.pool.updateValueAndValidity();
      }
    });

    this.form.controls.idmap_type.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((idmapType) => {
      this.isPrivilegedIdmap.set(idmapType === ContainerIdmapType.Privileged);
      this.isIsolatedIdmap.set(idmapType === ContainerIdmapType.Isolated);

      if (idmapType === ContainerIdmapType.Isolated) {
        this.form.controls.idmap_slice.setValidators([Validators.min(1), Validators.max(999)]);
      } else {
        this.form.controls.idmap_slice.clearValidators();
        this.form.controls.idmap_slice.setValue(null);
      }
      this.form.controls.idmap_slice.updateValueAndValidity();
    });

    this.slideInRef.requireConfirmationWhen(() => {
      return of(this.form.dirty);
    });
  }

  private setupForCreation(): void {
    this.isEditMode.set(false);
    this.editingContainer = null;

    this.form.controls.image.setValidators([Validators.required, Validators.minLength(1), Validators.maxLength(200)]);

    this.form.reset({
      autostart: true,
      use_preferred_pool: true,
      memory: null,
      time: ContainerTime.Local,
      shutdown_timeout: 30,
      init: null,
      initdir: null,
      inituser: null,
      initgroup: null,
      idmap_type: ContainerIdmapType.Default,
      idmap_slice: null,
      capabilities_policy: ContainerCapabilitiesPolicy.Default,
      use_default_network: true,
      usb_devices: [],
      add_nic: true,
    });
  }

  private setupValidatorsForCreation(): void {
    // Set pool validators: required only if no preferred pool is set
    if (this.hasPreferredPool()) {
      this.form.controls.pool.clearValidators();
    } else {
      this.form.controls.pool.setValidators(Validators.required);
    }
    this.form.controls.pool.updateValueAndValidity();
  }

  private loadContainerForEditing(containerId: number): void {
    this.isEditMode.set(true);

    this.form.controls.pool.clearValidators();
    this.form.controls.pool.updateValueAndValidity();
    this.form.controls.image.clearValidators();
    this.form.controls.image.updateValueAndValidity();

    this.isLoading.set(true);
    this.api.call('container.get_instance', [containerId]).pipe(
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (container: Container) => {
        this.editingContainer = container;
        this.populateFormForEdit(container);
        this.isLoading.set(false);
      },
      error: () => {
        this.isLoading.set(false);
        this.slideInRef.close({ response: false, error: true });
      },
    });
  }

  private populateFormForEdit(container: Container): void {
    // Middleware refuses to rename a container that is not stopped - since 26.0 that
    // covers SUSPENDED as well as RUNNING - so don't offer a rename it would reject.
    // `getRawValue()` still reports the disabled control, so the payload diff is unaffected.
    const isRenameBlocked = isContainerActive(container);
    this.isRenameBlocked.set(isRenameBlocked);

    if (isRenameBlocked) {
      this.form.controls.name.disable();
    } else {
      this.form.controls.name.enable();
    }

    this.form.patchValue({
      name: container.name,
      description: container.description || '',
      autostart: container.autostart,
      cpuset: container.cpuset || '',
      memory: container.memory ?? null,
      time: container.time as ContainerTime,
      shutdown_timeout: container.shutdown_timeout,
      init: container.init,
      initdir: container.initdir || '',
      inituser: container.inituser || '',
      initgroup: container.initgroup || '',
      capabilities_policy: container.capabilities_policy,
    });

    if (container.initenv && Object.keys(container.initenv).length > 0) {
      for (const [name, value] of Object.entries(container.initenv)) {
        this.addEnvironmentVariableWithValue(name, String(value));
      }
    }
  }

  protected onBrowseCatalogImages(): void {
    this.matDialog
      .open(SelectImageDialog, {
        minWidth: '90vw',
        data: {
          remote: ContainerRemote.LinuxContainers,
          type: ContainerType.Container,
        },
      })
      .afterClosed()
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((image: ContainerImageWithId) => {
        this.form.controls.image.setValue(image.id);
      });
  }

  protected addDisk(): void {
    const control = this.formBuilder.group({
      source: ['', Validators.required],
      destination: ['', Validators.required],
    }) as FormGroup<{
      source: FormControl<string>;
      destination?: FormControl<string>;
    }>;

    this.form.controls.disks.push(control);
  }

  protected removeDisk(index: number): void {
    this.form.controls.disks.removeAt(index);
  }

  protected submit(): void {
    this.isLoading.set(true);

    if (this.isEditMode()) {
      this.updateContainer().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (updatedInstance) => {
          this.isLoading.set(false);
          this.form.markAsPristine();
          this.snackbar.success(this.translate.instant('Container updated'));

          this.slideInRef.close({ response: true, error: false });

          if (this.containersStore && updatedInstance) {
            this.containersStore.containerUpdated(updatedInstance);
          }
        },
        error: (error: unknown) => {
          this.isLoading.set(false);
          this.formErrorHandler.handleValidationErrors(error, this.form);
        },
      });
    } else {
      this.createContainer().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: (container) => {
          this.isLoading.set(false);
          this.form.markAsPristine();
          this.snackbar.success(this.translate.instant('Container created'));
          this.slideInRef.close({ response: true, error: false });
          this.containersStore?.reload();
          if (container?.id) {
            this.router.navigate(['/containers', 'view', container.id]);
          }
        },
        error: (error: unknown) => {
          this.isLoading.set(false);
          this.formErrorHandler.handleValidationErrors(error, this.form);
        },
      });
    }
  }

  protected addEnvironmentVariable(): void {
    const control = this.formBuilder.group({
      name: ['', Validators.required],
      value: ['', Validators.required],
    });

    this.form.controls.environment_variables.push(control);
  }

  private addEnvironmentVariableWithValue(name: string, value: string): void {
    const control = this.formBuilder.group({
      name: [name, Validators.required],
      value: [value, Validators.required],
    });

    this.form.controls.environment_variables.push(control);
  }

  protected removeEnvironmentVariable(index: number): void {
    this.form.controls.environment_variables.removeAt(index);
  }

  private createContainer(): Observable<Container> {
    const payload = this.getCreatePayload();

    const job$ = this.api.job('container.create', [payload]);

    return this.dialogService
      .jobDialog(job$, { title: this.translate.instant('Creating Container') })
      .afterClosed().pipe(
        map((job) => {
          if (!job?.result) {
            throw new Error('Container creation was cancelled');
          }
          return job.result;
        }),
        switchMap((container) => this.createDevices(container)),
        switchMap((container) => this.offerToStart(container)),
      );
  }

  /**
   * A new container is left stopped by middleware, whatever Autostart says: that option only
   * covers system boot and its pool being imported or unlocked. So ask before the form closes,
   * instead of leaving the user to find the Start button on a container they have just made.
   */
  private offerToStart(container: Container): Observable<Container> {
    return this.dialogService.confirm({
      title: this.translate.instant('Start Container'),
      message: this.translate.instant(
        'Container «{name}» was created and is stopped. Start it now?',
        { name: container.name },
      ),
      hideCheckbox: true,
      buttonText: this.translate.instant('Start'),
      cancelText: this.translate.instant('Not Now'),
    }).pipe(
      switchMap((shouldStart) => {
        if (!shouldStart) {
          return of(container);
        }

        return this.api.call('container.start', [container.id]).pipe(
          this.loader.withLoader(),
          map(() => container),
          catchError((error: unknown) => {
            // Same as a device failure: the container exists, so report and carry on.
            this.errorHandler.showErrorModal(error);
            return of(container);
          }),
        );
      }),
    );
  }

  /**
   * `container.create` does not accept devices, so the NIC and the USB devices selected in the
   * form are attached with separate `container.device.create` calls once the container exists.
   * Without a NIC the container only has loopback, which is why the form offers one by default.
   * USB devices are recorded by physical port - the default identification method.
   */
  private createDevices(container: Container): Observable<Container> {
    const { add_nic: addNic, usb_devices: usbDevices } = this.form.getRawValue();
    const devices: ContainerDevice[] = usbDevices.map((devicePath) => ({
      dtype: ContainerDeviceType.Usb,
      device: devicePath,
      usb: null,
    } as ContainerUsbDevice));
    if (addNic) {
      devices.unshift(defaultNicAttributes);
    }

    if (!devices.length) {
      return of(container);
    }

    return forkJoin(devices.map((attributes) => {
      return this.api.call('container.device.create', [{ container: container.id, attributes }]);
    })).pipe(
      map(() => container),
      catchError((error: unknown) => {
        // The container itself was created at this point: surface the device failure,
        // but let the success flow (navigation to the new container) continue.
        this.errorHandler.showErrorModal(error);
        return of(container);
      }),
    );
  }

  private updateContainer(): Observable<Container> {
    const payload = this.getUpdatePayload();

    return this.api.call('container.update', [this.editingContainer.id, payload]);
  }

  private getCreatePayload(): CreateContainer {
    const form = this.form.getRawValue();

    const payload: CreateContainer = {
      name: form.name,
      pool: (this.hasPreferredPool() && form.use_preferred_pool) ? '' : form.pool,
      image: this.parseImageField(form.image),
      autostart: form.autostart,
    };

    if (form.description) payload.description = form.description;

    if (form.cpuset) payload.cpuset = form.cpuset;
    if (form.memory !== null) payload.memory = form.memory;

    if (form.time) payload.time = form.time;
    if (form.shutdown_timeout) payload.shutdown_timeout = form.shutdown_timeout;

    if (form.init !== null && form.init !== '') payload.init = form.init;
    if (form.initdir !== null && form.initdir !== '') payload.initdir = form.initdir;
    if (form.inituser !== null && form.inituser !== '') payload.inituser = form.inituser;
    if (form.initgroup !== null && form.initgroup !== '') payload.initgroup = form.initgroup;

    payload.capabilities_policy = form.capabilities_policy;

    payload.idmap = this.buildIdmapPayload();

    const envVars = this.getEnvironmentVariablesPayload();
    if (Object.keys(envVars).length > 0) {
      payload.initenv = envVars;
    }

    return payload;
  }

  private getUpdatePayload(): UpdateContainer {
    const form = this.form.getRawValue();
    const payload: UpdateContainer = {};

    if (form.name !== this.editingContainer.name) payload.name = form.name;
    if (form.description !== (this.editingContainer.description || '')) payload.description = form.description;
    if (form.autostart !== this.editingContainer.autostart) payload.autostart = form.autostart;

    if (form.cpuset !== (this.editingContainer.cpuset || '')) payload.cpuset = form.cpuset || null;
    if (form.memory !== (this.editingContainer.memory ?? null)) payload.memory = form.memory;

    if (form.time !== (this.editingContainer.time as ContainerTime)) payload.time = form.time;
    if (form.shutdown_timeout !== this.editingContainer.shutdown_timeout) {
      payload.shutdown_timeout = form.shutdown_timeout;
    }

    if (form.init !== this.editingContainer.init) payload.init = form.init;
    if (form.initdir !== (this.editingContainer.initdir || '')) payload.initdir = form.initdir || null;
    if (form.inituser !== (this.editingContainer.inituser || '')) payload.inituser = form.inituser || null;
    if (form.initgroup !== (this.editingContainer.initgroup || '')) payload.initgroup = form.initgroup || null;

    if (form.capabilities_policy !== this.editingContainer.capabilities_policy) {
      payload.capabilities_policy = form.capabilities_policy;
    }

    const envVars = this.getEnvironmentVariablesPayload();
    if (JSON.stringify(envVars) !== JSON.stringify(this.editingContainer.initenv || {})) {
      payload.initenv = envVars;
    }

    return payload;
  }

  /**
   * Parses container image string into name and version components.
   *
   * Container images follow a colon-separated format with varying structures:
   *
   * 1. Full format (5+ parts): "name:major:arch:variant:version_timestamp:time"
   *    Example: "almalinux:10:amd64:default:20250924_23:08"
   *    - name: "almalinux:10:amd64:default"
   *    - version: "20250924_23:08"
   *
   * 2. Simple format (2-4 parts): "name:version" or "name:tag:version"
   *    Example: "ubuntu:22.04"
   *    - name: "ubuntu"
   *    - version: "22.04"
   *
   * 3. No version (1 part): "name"
   *    Example: "alpine"
   *    - name: "alpine"
   *    - version: ""
   *
   * @param imageString The full image identifier string from the API
   * @returns Object containing separated name and version strings
   */
  private parseImageField(imageString: string): { name: string; version: string } {
    // For container images like "almalinux:10:amd64:default:20250924_23:08"
    // The base name format is typically "name:major:arch:variant"
    // So we split and take the first 4 parts as name, everything after as version
    const parts = imageString.split(':');
    if (parts.length >= 5) {
      // Container image format: name:major:arch:variant:version_part1:version_part2...
      const name = parts.slice(0, 4).join(':'); // "almalinux:10:amd64:default"
      const version = parts.slice(4).join(':'); // "20250924_23:08"
      return { name, version };
    }
    if (parts.length >= 2) {
      // Fallback: last part is version, everything else is name
      const version = parts[parts.length - 1];
      const name = parts.slice(0, -1).join(':');
      return { name, version };
    }
    // Fallback if no colon found - shouldn't happen with our current data
    return { name: imageString, version: '' };
  }

  private buildIdmapPayload(): ContainerIdmap | null {
    const idmapType = this.form.controls.idmap_type.value;
    switch (idmapType) {
      case ContainerIdmapType.Isolated:
        return { type: ContainerIdmapType.Isolated, slice: this.form.controls.idmap_slice.value };
      case ContainerIdmapType.Privileged:
        return null;
      default:
        return { type: ContainerIdmapType.Default };
    }
  }

  private getEnvironmentVariablesPayload(): Record<string, string> {
    return this.form.controls.environment_variables.controls.reduce((env: Record<string, string>, control) => {
      const name = control.get('name')?.value;
      const value = control.get('value')?.value;

      if (name && value) {
        env[name] = value;
      }
      return env;
    }, {});
  }

  protected readonly containersHelptext = containersHelptext;
}
