import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, OnInit, signal, inject, input,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  applyEach, disabled, form, hidden, max, maxLength, min, pattern, required,
} from '@angular/forms/signals';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnBannerComponent,
  TnButtonComponent,
  TnCheckboxComponent,
  TnCheckboxGroupComponent,
  TnDialog,
  TnFormFieldComponent,
  TnFormListComponent,
  TnFormListItemComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import {
  catchError, filter, forkJoin, map, Observable, of, shareReplay, skip, switchMap, tap,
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
  ContainerUsbDevice,
  CreateContainer,
  toContainer,
  UpdateContainer,
} from 'app/interfaces/container.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { IxReadonlyInputDirective } from 'app/modules/forms/signal-forms/ix-readonly-input.directive';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateNotInAsync } from 'app/modules/forms/signal-forms/signal-validators';
import { LoaderService } from 'app/modules/loader/loader.service';
import {
  advancedModeFooterAction, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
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

interface EnvironmentVariableRow {
  name: string;
  value: string;
}

export interface ContainerFormModel {
  name: string;
  pool: string;
  use_preferred_pool: boolean;
  description: string;
  autostart: boolean;
  image: string;
  cpuset: string;
  memory: number | null;
  time: ContainerTime;
  shutdown_timeout: number | null;
  init: string | null;
  initdir: string | null;
  inituser: string | null;
  initgroup: string | null;
  idmap_type: ContainerIdmapType;
  idmap_slice: number | null;
  capabilities_policy: ContainerCapabilitiesPolicy;
  environment_variables: EnvironmentVariableRow[];
  usb_devices: string[];
  add_nic: boolean;
}

@Component({
  selector: 'ix-container-form',
  templateUrl: './container-form.component.html',
  styleUrls: ['./container-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    IxFormComponent,
    IxReadonlyInputDirective,
    signalFormImports,
    TnBannerComponent,
    TnButtonComponent,
    TnCheckboxComponent,
    TnCheckboxGroupComponent,
    TnFormFieldComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    TnTestIdDirective,
    TranslateModule,
  ],
  providers: [ContainerConfigStore, SignalFormErrors],
  host: {
    '(window:beforeunload)': 'onBeforeUnload($event)',
  },
})
export class ContainerFormComponent extends IxFormHostForm<boolean, ContainerFormModel> implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private tnDialog = inject(TnDialog);
  private translate = inject(TranslateService);
  private dialogService = inject(DialogService);
  private loader = inject(LoaderService);
  protected formatter = inject(IxFormatterService);
  private errorHandler = inject(ErrorHandlerService);
  private containersStore = inject(ContainersStore, { optional: true });
  private router = inject(Router);
  private containerConfigStore = inject(ContainerConfigStore);
  private destroyRef = inject(DestroyRef);

  protected readonly InputType = InputType;
  /** Public because the `<tn-side-panel>` host reads it to gate its footer Save. */
  readonly requiredRoles = [Role.ContainerWrite];

  protected readonly slashRootNode = [slashRootNode];

  protected readonly timeOptions$ = of(mapToOptions(containerTimeLabels, this.translate));

  protected readonly capabilitiesPolicyOptions$ = of(mapToOptions(containerCapabilitiesPolicyLabels, this.translate));

  protected readonly idmapTypeOptions$ = of(mapToOptions(containerIdmapTypeLabels, this.translate));
  protected readonly isPrivilegedIdmap = computed(() => this.model().idmap_type === ContainerIdmapType.Privileged);
  protected readonly isIsolatedIdmap = computed(() => this.model().idmap_type === ContainerIdmapType.Isolated);

  protected readonly forbiddenNames$ = this.api.query('container.query', [], {
    select: ['name'], order_by: ['name'],
  }).pipe(
    map((containers) => containers
      .map((container) => container.name)
      .filter((name) => name !== this.editingContainer?.name)),
  );

  /**
   * A signal rather than a plain field because the toggle now lives in the `<tn-side-panel>`
   * footer: the click handler runs in the host container, which never marks this OnPush form
   * dirty, so a plain field would flip without the advanced sections re-rendering.
   */
  protected readonly isAdvancedMode = signal(false);

  /** `testId` pins the `data-test` value this form's in-body toggle already ships with. */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode, {
    testId: 'advanced-options',
  });

  /** The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer, before Save. */
  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  protected readonly isEditMode = signal<boolean>(false);
  protected editingContainer: Container | null = null;

  /** Middleware refuses to rename a container that is not stopped (RUNNING or SUSPENDED). */
  protected readonly isRenameBlocked = signal<boolean>(false);

  protected readonly nameTooltip = computed(() => {
    return this.isRenameBlocked()
      ? this.translate.instant(containersHelptext.renameRequiresStoppedTooltip)
      : this.translate.instant(containersHelptext.nameTooltip);
  });

  /**
   * Container to edit, handed in by the `<tn-side-panel>` host (which has no data channel to
   * carry data). Absent for Add. Both openers pass the panel title themselves, so this form
   * derives none of its own chrome.
   */
  readonly editContainer = input<Container | undefined>(undefined);

  protected readonly hasPreferredPool = computed(() => {
    const config = this.containerConfigStore.config();
    return Boolean(config?.preferred_pool);
  });

  /** The bridge `add_nic` attaches the new container's NIC to. */
  protected readonly defaultBridge = computed(() => getDefaultNicBridge(this.containerConfigStore.config()));

  /**
   * A new container needs a pool, unless it goes to the preferred one. Only once the global config has loaded:
   * until then the form does not know whether there is a preferred pool.
   */
  private readonly isPoolRequired = computed(() => {
    if (this.isEditMode() || this.containerConfigStore.config() === null) {
      return false;
    }
    return !this.hasPreferredPool() || !this.model().use_preferred_pool;
  });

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
      if (options.length && !this.model().pool && !this.isEditMode()) {
        this.form.pool().value.set(`${options[0].value}`);
      }
    }),
  );

  private readonly model = signal<ContainerFormModel>({
    name: '',
    pool: '',
    use_preferred_pool: true,
    description: '',
    autostart: true,
    image: '',
    cpuset: '',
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
    environment_variables: [],
    usb_devices: [],
    add_nic: true,
  });

  protected readonly form = form(this.model, (path) => {
    disabled(path.name, { when: () => this.isRenameBlocked() });
    required(path.name);
    maxLength(path.name, 200);
    pattern(path.name, /^[a-zA-Z0-9-]+$/);
    validateNotInAsync(path.name, this.forbiddenNames$);
    required(path.pool, { when: () => this.isPoolRequired() });
    // The image and the ID mapping are only chosen when adding.
    required(path.image, { when: () => !this.isEditMode() });
    maxLength(path.image, 200);
    min(path.shutdown_timeout, 5);
    max(path.shutdown_timeout, 300);
    hidden(path.idmap_slice, { when: () => !this.isIsolatedIdmap() });
    min(path.idmap_slice, 1);
    max(path.idmap_slice, 999);
    applyEach(path.environment_variables, (row) => {
      required(row.name);
      required(row.value);
    });
    this.serverErrors.apply(path);
  });

  constructor() {
    super();

    // Going back to the preferred pool drops the one picked instead of it.
    toObservable(computed(() => this.model().use_preferred_pool)).pipe(
      skip(1),
      filter((usePreferredPool) => usePreferredPool && this.hasPreferredPool() && !this.isEditMode()),
      takeUntilDestroyed(),
    ).subscribe(() => this.form.pool().value.set(''));

    // The slice only goes with the isolated type, and starts over when that type is picked again.
    toObservable(this.isIsolatedIdmap).pipe(
      skip(1),
      filter((isIsolated) => !isIsolated),
      takeUntilDestroyed(),
    ).subscribe(() => this.form.idmap_slice().value.set(null));
  }

  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.form().dirty()) {
      event.preventDefault();
    }
  }

  ngOnInit(): void {
    this.editingContainer = this.editContainer() ?? null;

    this.containerConfigStore.initialize();

    if (this.editingContainer) {
      this.loadContainerForEditing(this.editingContainer.id);
    }
  }

  private loadContainerForEditing(containerId: number): void {
    this.isEditMode.set(true);

    this.loadFormConfig(this.api.call('container.get_instance', [containerId]).pipe(map(toContainer)), (container) => {
      this.editingContainer = container;
      this.populateFormForEdit(container);
    });
  }

  private populateFormForEdit(container: Container): void {
    // Middleware refuses to rename a container that is not stopped - since 26.0 that
    // covers SUSPENDED as well as RUNNING - so don't offer a rename it would reject.
    // The model still holds the disabled name, so the payload diff is unaffected.
    this.isRenameBlocked.set(isContainerActive(container));

    this.model.update((model) => ({
      ...model,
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
      environment_variables: Object.entries(container.initenv || {}).map(([name, value]) => ({
        name,
        value: String(value),
      })),
    }));
  }

  protected onBrowseCatalogImages(): void {
    this.tnDialog
      .open(SelectImageDialog, {
        minWidth: '90vw',
        data: {
          remote: ContainerRemote.LinuxContainers,
          type: ContainerType.Container,
        },
      })
      .closed
      .pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef))
      .subscribe((image: ContainerImageWithId) => {
        this.form.image().value.set(image.id);
      });
  }

  protected handleSubmit = (): SubmitResult<boolean, Container> => {
    if (this.isEditMode()) {
      return {
        request$: this.updateContainer(),
        successMessage: this.translate.instant('Container updated'),
        onSuccess: (updatedInstance) => {
          this.form().reset();
          if (this.containersStore && updatedInstance) {
            this.containersStore.containerUpdated(updatedInstance);
          }
        },
      };
    }

    return {
      request$: this.createContainer(),
      successMessage: this.translate.instant('Container created'),
      onSuccess: (container) => {
        this.form().reset();
        this.containersStore?.reload();
        if (container?.id) {
          this.router.navigate(['/containers', 'view', container.id]);
        }
      },
    };
  };

  protected addEnvironmentVariable(): void {
    this.form.environment_variables().value.update((rows) => [...rows, { name: '', value: '' }]);
  }

  protected removeEnvironmentVariable(index: number): void {
    this.form.environment_variables().value.update((rows) => rows.filter((_, i) => i !== index));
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
          return toContainer(job.result);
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
    const { add_nic: addNic, usb_devices: usbDevices } = this.model();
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

    return this.api.call('container.update', [this.editingContainer.id, payload]).pipe(map(toContainer));
  }

  private getCreatePayload(): CreateContainer {
    const values = this.model();

    const payload: CreateContainer = {
      name: values.name,
      pool: (this.hasPreferredPool() && values.use_preferred_pool) ? '' : values.pool,
      image: this.parseImageField(values.image),
      autostart: values.autostart,
    };

    if (values.description) payload.description = values.description;

    if (values.cpuset) payload.cpuset = values.cpuset;
    if (values.memory !== null) payload.memory = values.memory;

    if (values.time) payload.time = values.time;
    if (values.shutdown_timeout) payload.shutdown_timeout = values.shutdown_timeout;

    if (values.init !== null && values.init !== '') payload.init = values.init;
    if (values.initdir !== null && values.initdir !== '') payload.initdir = values.initdir;
    if (values.inituser !== null && values.inituser !== '') payload.inituser = values.inituser;
    if (values.initgroup !== null && values.initgroup !== '') payload.initgroup = values.initgroup;

    payload.capabilities_policy = values.capabilities_policy;

    payload.idmap = this.buildIdmapPayload();

    const envVars = this.getEnvironmentVariablesPayload();
    if (Object.keys(envVars).length > 0) {
      payload.initenv = envVars;
    }

    return payload;
  }

  private getUpdatePayload(): UpdateContainer {
    const values = this.model();
    const payload: UpdateContainer = {};

    if (values.name !== this.editingContainer.name) payload.name = values.name;
    if (values.description !== (this.editingContainer.description || '')) payload.description = values.description;
    if (values.autostart !== this.editingContainer.autostart) payload.autostart = values.autostart;

    if (values.cpuset !== (this.editingContainer.cpuset || '')) payload.cpuset = values.cpuset || null;
    if (values.memory !== (this.editingContainer.memory ?? null)) payload.memory = values.memory;

    if (values.time !== (this.editingContainer.time as ContainerTime)) payload.time = values.time;
    if (values.shutdown_timeout !== this.editingContainer.shutdown_timeout) {
      payload.shutdown_timeout = values.shutdown_timeout;
    }

    if (values.init !== this.editingContainer.init) payload.init = values.init;
    if (values.initdir !== (this.editingContainer.initdir || '')) payload.initdir = values.initdir || null;
    if (values.inituser !== (this.editingContainer.inituser || '')) payload.inituser = values.inituser || null;
    if (values.initgroup !== (this.editingContainer.initgroup || '')) payload.initgroup = values.initgroup || null;

    if (values.capabilities_policy !== this.editingContainer.capabilities_policy) {
      payload.capabilities_policy = values.capabilities_policy;
    }

    const envVars = this.getEnvironmentVariablesPayload();
    if (JSON.stringify(envVars) !== JSON.stringify(this.editingContainer.initenv || {})) {
      payload.initenv = envVars;
    }

    return payload;
  }

  private parseImageField(imageString: string): { name: string; version: string } {
    const parts = imageString.split(':');
    if (parts.length >= 5) {
      const name = parts.slice(0, 4).join(':');
      const version = parts.slice(4).join(':');
      return { name, version };
    }
    if (parts.length >= 2) {
      const version = parts[parts.length - 1];
      const name = parts.slice(0, -1).join(':');
      return { name, version };
    }
    return { name: imageString, version: '' };
  }

  private buildIdmapPayload(): CreateContainer['idmap'] {
    const { idmap_type: idmapType, idmap_slice: slice } = this.model();
    switch (idmapType) {
      case ContainerIdmapType.Isolated:
        return { type: ContainerIdmapType.Isolated, slice };
      case ContainerIdmapType.Privileged:
        return null;
      default:
        return { type: ContainerIdmapType.Default };
    }
  }

  private getEnvironmentVariablesPayload(): Record<string, string> {
    return this.model().environment_variables.reduce((env: Record<string, string>, { name, value }) => {
      if (name && value) {
        env[name] = value;
      }
      return env;
    }, {});
  }
}
