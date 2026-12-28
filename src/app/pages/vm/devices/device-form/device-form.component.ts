import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit,
  computed, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FieldTree, SchemaPath, form, hidden, max, maxLength, min, pattern, required,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnAutocompleteComponent,
  TnBannerComponent,
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormErrorsComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnRadioComponent,
  TnRadioGroupComponent,
  TnSelectComponent,
  TnTestIdDirective,
  TnFilePickerComponent,
  FileSystemItem,
  FilePickerSelection,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import { BehaviorSubject, Observable, forkJoin, of, shareReplay } from 'rxjs';
import { catchError, filter, map, switchMap, tap } from 'rxjs/operators';
import { macAddressInvalidMessage } from 'app/constants/mac-address.constant';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { DatasetType } from 'app/enums/dataset.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { Role } from 'app/enums/role.enum';
import {
  VmDeviceType, vmDeviceTypeLabels, VmDiskMode, vmDiskModeLabels, VmNicType, vmNicTypeLabels,
  VmDisplayType,
} from 'app/enums/vm.enum';
import { isApiCallError, transformApiCallErrorMessage } from 'app/helpers/api.helper';
import { assertUnreachable } from 'app/helpers/assert-unreachable.utils';
import { choicesToOptions, nicChoicesToOptions, singleArrayToOptions } from 'app/helpers/operators/options.operators';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextDevice } from 'app/helptext/vm/devices/device-add-edit';
import { SelectOption } from 'app/interfaces/option.interface';
import {
  toVmDevice, VmDevice, VmDeviceUpdate, VmDiskDevice, VmDisplayDevice,
} from 'app/interfaces/vm-device.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { FileValidatorService } from 'app/modules/forms/ix-forms/validators/file-validator/file-validator.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AnnotatedZvolOption, buildAnnotatedZvolOptions,
} from 'app/pages/vm/utils/build-annotated-zvol-options.utils';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { NetworkService } from 'app/services/network.service';


const specifyCustom = T('Specify custom');

export interface DeviceFormData {
  virtualMachineId?: number;
  device?: VmDevice;
  vmName?: string;
}

/**
 * One group per device type, keyed by {@link groupByType}. Only the group of the selected type is shown; the
 * others are hidden, so they neither block Save nor reach the payload. The groups' keys are the attribute names
 * the API takes, which is also what keeps each control's `data-test` id what `formControlName` gave it.
 */
interface DeviceFormModel {
  dtype: VmDeviceType | null;
  order: number | null;
  newOrExisting: NewOrExisting;
  cdrom: { path: string };
  disk: {
    path: string;
    datastore: string;
    volsize: number | null;
    type: VmDiskMode | null;
    sectorsize: number;
  };
  nic: {
    type: VmNicType | null;
    mac: string;
    nic_attach: string;
    trust_guest_rx_filters: boolean;
  };
  raw: {
    path: string;
    sectorsize: number;
    type: VmDiskMode | null;
    // `tn-input` in `InputType.Size` mode emits the parsed byte count (or null for empty /
    // unparseable text), so this is a plain number the API can take as-is.
    size: number | null;
    exists: boolean;
  };
  pci: { pptdev: string };
  display: {
    type: VmDisplayType | null;
    bind: string;
    password: string;
    resolution: string;
    port: number | null;
    web: boolean;
    web_port: number | null;
  };
  usb: {
    controller_type: string;
    device: string;
    usb: { vendor_id: string; product_id: string };
  };
}

type DeviceGroup = Exclude<keyof DeviceFormModel, 'dtype' | 'order' | 'newOrExisting'>;

const groupByType: Record<VmDeviceType, DeviceGroup> = {
  [VmDeviceType.Cdrom]: 'cdrom',
  [VmDeviceType.Disk]: 'disk',
  [VmDeviceType.Nic]: 'nic',
  [VmDeviceType.Raw]: 'raw',
  [VmDeviceType.Pci]: 'pci',
  [VmDeviceType.Usb]: 'usb',
  [VmDeviceType.Display]: 'display',
};

const defaultModel: DeviceFormModel = {
  dtype: VmDeviceType.Cdrom,
  order: null,
  newOrExisting: NewOrExisting.Existing,
  cdrom: { path: mntPath },
  disk: {
    path: '', datastore: '', volsize: null, type: null, sectorsize: 0,
  },
  nic: {
    type: null, mac: '', nic_attach: '', trust_guest_rx_filters: false,
  },
  raw: {
    path: '', sectorsize: 0, type: null, size: null, exists: false,
  },
  pci: { pptdev: '' },
  display: {
    type: null, bind: '', password: '', resolution: '1920x1080', port: null, web: true, web_port: null,
  },
  usb: { controller_type: '', device: '', usb: { vendor_id: '', product_id: '' } },
};

@Component({
  selector: 'ix-device-form',
  templateUrl: './device-form.component.html',
  styleUrls: ['./device-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    AsyncPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TnFormErrorsComponent,
    TranslateModule,
    TnAutocompleteComponent,
    TnBannerComponent,
    TnTestIdDirective,
  ],
  providers: [SignalFormErrors],
})
export class DeviceFormComponent extends IxFormHostForm<boolean, DeviceFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private networkService = inject(NetworkService);
  private filesystemService = inject(FilesystemService);
  private serverErrors = inject(SignalFormErrors);
  private dialogService = inject(DialogService);
  private errorHandler = inject(ErrorHandlerService);
  private fileValidator = inject(FileValidatorService);
  private destroyRef = inject(DestroyRef);

  /**
   * Device + VM context, supplied by the `<tn-side-panel>` host. Required: the submit posts
   * `vm: this.virtualMachineId`, which is only ever assigned from this input, so a panel opened
   * without it would render a form that looks fine and then save against an undefined VM.
   */
  readonly deviceFormData = input.required<DeviceFormData>();

  readonly requiredRoles = [Role.VmDeviceWrite];
  protected readonly InputType = InputType;

  private vmName: string;

  get isNew(): boolean {
    return !this.existingDevice;
  }

  getCurrentDisplayType(): VmDisplayType | null {
    if (!this.isNew && this.existingDevice?.attributes?.dtype === VmDeviceType.Display) {
      return this.existingDevice.attributes.type;
    }
    return this.model().display.type || null;
  }

  protected getCurrentDisplayTypeLabel(): string {
    const displayType = this.getCurrentDisplayType();
    if (displayType === VmDisplayType.Spice) {
      return 'SPICE';
    }
    if (displayType === VmDisplayType.Vnc) {
      return 'VNC';
    }
    return this.translate.instant('Unknown');
  }

  existingDevice: VmDevice;
  private hostData: DeviceFormData;

  /** The item last picked in the raw file picker, with `path` as the form holds it. */
  private readonly rawFileItem = signal<FileSystemItem | null>(null);

  private readonly model = signal<DeviceFormModel>(toFormModel(defaultModel));

  readonly form = form(this.model, (path) => {
    required(path.dtype);
    (Object.entries(groupByType) as [VmDeviceType, DeviceGroup][]).forEach(([type, group]) => {
      hidden(path[group] as SchemaPath<unknown>, { when: ({ valueOf }) => valueOf(path.dtype) !== type });
    });

    required(path.cdrom.path);

    // Use an existing zvol, or create one in a location with a size.
    hidden(path.disk.path, { when: ({ valueOf }) => valueOf(path.newOrExisting) === NewOrExisting.New });
    hidden(path.disk.datastore, { when: ({ valueOf }) => valueOf(path.newOrExisting) !== NewOrExisting.New });
    hidden(path.disk.volsize, { when: ({ valueOf }) => valueOf(path.newOrExisting) !== NewOrExisting.New });
    required(path.disk.path);
    required(path.disk.datastore);
    required(path.disk.volsize);

    required(path.nic.type);
    pattern(path.nic.mac, this.networkService.macRegex, {
      message: this.translate.instant(macAddressInvalidMessage),
    });
    required(path.nic.nic_attach);

    required(path.raw.path);
    this.fileValidator.validateFileIsSelected(path.raw.path, this.rawFileItem);

    required(path.pci.pptdev);

    // Bind and Password are asked for once a display type is picked; VNC takes a password of at most 8 characters
    // and has no web interface.
    const displayType = path.display.type;
    required(displayType);
    required(path.display.bind, { when: ({ valueOf }) => Boolean(valueOf(displayType)) });
    required(path.display.password, { when: ({ valueOf }) => Boolean(valueOf(displayType)) });
    maxLength(path.display.password, 8, { when: ({ valueOf }) => valueOf(displayType) === VmDisplayType.Vnc });
    hidden(path.display.web, { when: ({ valueOf }) => valueOf(displayType) !== VmDisplayType.Spice });
    hidden(path.display.web_port, {
      when: ({ valueOf }) => valueOf(displayType) !== VmDisplayType.Spice || !valueOf(path.display.web),
    });
    min(path.display.web_port, 5900);
    max(path.display.web_port, 65535);

    required(path.usb.controller_type);
    required(path.usb.device);
    hidden(path.usb.usb, { when: ({ valueOf }) => valueOf(path.usb.device) !== specifyCustom });
    required(path.usb.usb.vendor_id);
    required(path.usb.usb.product_id);

    this.serverErrors.apply(path);
  });

  /** The group of the selected device type, or `null` while none is selected. */
  private readonly activeGroup = computed(() => {
    const type = this.model().dtype;
    return type ? groupByType[type] : null;
  });

  readonly helptext = helptextDevice;
  readonly VmDeviceType = VmDeviceType;
  readonly VmDisplayType = VmDisplayType;
  protected readonly NewOrExisting = NewOrExisting;

  readonly newOrExistingOptions = [
    { label: this.translate.instant('Create new disk image'), value: NewOrExisting.New },
    { label: this.translate.instant('Use existing disk image'), value: NewOrExisting.Existing },
  ];

  readonly datastoreOptions$ = this.api
    .call('pool.filesystem_choices', [[DatasetType.Filesystem]])
    .pipe(singleArrayToOptions());

  readonly usbDeviceOptions$ = this.api.call('vm.device.usb_passthrough_choices').pipe(
    map((usbDevices) => {
      const options = Object.entries(usbDevices).map(([id, device]) => {
        let label = device.description;
        if (!label) {
          label = id;
          label += device.capability?.product ? ` ${device.capability.product}` : '';
          label += device.capability?.vendor ? ` (${device.capability.vendor})` : '';
        }
        return { label, value: id };
      });
      options.push({
        label: this.translate.instant(specifyCustom),
        value: specifyCustom,
      });
      return options;
    }),
  );

  readonly usbControllerOptions$ = this.api.call('vm.device.usb_controller_choices').pipe(
    map((usbControllers) => {
      return Object.entries(usbControllers).map(([key, controller]) => {
        return {
          label: controller,
          value: key,
        };
      });
    }),
  );

  readonly bindOptions$ = this.api.call('vm.device.bind_choices').pipe(choicesToOptions());
  readonly resolutions$ = this.api.call('vm.resolution_choices').pipe(choicesToOptions());
  readonly nicOptions$ = this.api.call('vm.device.nic_attach_choices').pipe(nicChoicesToOptions());
  readonly nicTypes$ = of(mapToOptions(vmNicTypeLabels, this.translate));
  readonly displayTypes$ = new BehaviorSubject<{ label: string; value: VmDisplayType }[]>([]);

  // The template subscribes to this again every time the user returns to the PCI device type, and
  // `api.call` is cold - the replay keeps the choices from being re-fetched on each visit.
  readonly passthroughOptions$ = this.api.call('vm.device.passthrough_device_choices').pipe(
    map((passthroughDevices) => {
      return Object.keys(passthroughDevices).map((id) => {
        return {
          label: passthroughDevices[id].description || id,
          value: id,
        };
      });
    }),
    shareReplay({ bufferSize: 1, refCount: false }),
  );

  zvolOptions$: Observable<SelectOption[]>;
  private annotatedZvolOptions: AnnotatedZvolOption[] = [];

  readonly fileNodeProvider = this.filesystemService.getFilesystemNodeProvider();

  readonly deviceTypeOptions = mapToOptions(vmDeviceTypeLabels, this.translate);
  readonly deviceTypes$ = new BehaviorSubject(this.deviceTypeOptions);

  readonly diskModes$ = of(mapToOptions(vmDiskModeLabels, this.translate));
  readonly sectorSizes$ = of([
    { label: this.translate.instant('Default'), value: 0 },
    { label: '512', value: 512 },
    { label: '4096', value: 4096 },
  ]);

  private virtualMachineId: number;

  get selectedZvolOtherVmNames(): string[] {
    const selectedPath = this.model().disk.path;
    const match = this.annotatedZvolOptions.find((opt) => opt.value === selectedPath);
    return match?.otherVmNames ?? [];
  }

  /**
   * Resolves the host-supplied context and derives the zvol options from it. Runs at the top of
   * `ngOnInit` rather than in the constructor because the `deviceFormData` input the
   * `<tn-side-panel>` host sets is only populated before `ngOnInit`.
   */
  private resolveHostData(): void {
    this.hostData = this.deviceFormData();
    this.vmName = this.hostData.vmName;

    const existingDiskPath = this.hostData.device?.attributes?.dtype === VmDeviceType.Disk
      ? (this.hostData.device as VmDiskDevice).attributes.path
      : null;

    this.zvolOptions$ = forkJoin([
      this.api.call('vm.device.disk_choices'),
      this.api.query('vm.device.query'),
      this.api.query('vm.query', [], { select: ['id', 'name'] }),
    ]).pipe(
      tap(([choices, allDevices, vms]) => {
        const diskDevices = allDevices.map(toVmDevice).filter(
          (device): device is VmDiskDevice => device.attributes.dtype === VmDeviceType.Disk,
        );
        this.annotatedZvolOptions = buildAnnotatedZvolOptions(
          choices,
          diskDevices,
          vms,
          this.hostData.virtualMachineId ?? null,
          existingDiskPath,
        );
      }),
      map(() => this.annotatedZvolOptions.map((option) => this.toSelectOption(option))),
      catchError(() => of([])),
    );
  }

  ngOnInit(): void {
    this.resolveHostData();

    if (this.hostData.virtualMachineId) {
      this.virtualMachineId = this.hostData.virtualMachineId;
      this.setVirtualMachineId();
    }

    if (this.hostData.device) {
      this.existingDevice = this.hostData.device;
      this.setDeviceForEdit();
    }
  }

  private toSelectOption(option: AnnotatedZvolOption): SelectOption {
    if (option.usedByCurrentVm) {
      return {
        label: `${option.label} (${this.translate.instant('attached')})`,
        value: option.value,
        disabled: true,
      };
    }
    return { label: option.label, value: option.value };
  }

  setVirtualMachineId(): void {
    this.hideDisplayIfCannotBeAdded();
  }

  setDeviceForEdit(): void {
    const { attributes, order } = toFormModel(this.existingDevice);
    const model = { ...this.model(), dtype: attributes.dtype, order };
    switch (attributes.dtype) {
      case VmDeviceType.Pci:
        model.pci = patchModelValue(model.pci, attributes);
        break;
      case VmDeviceType.Raw:
        model.raw = patchModelValue(model.raw, {
          ...attributes,
          sectorsize: attributes.logical_sectorsize === null ? 0 : attributes.logical_sectorsize,
          exists: true,
        });
        break;
      case VmDeviceType.Nic:
        model.nic = patchModelValue(model.nic, attributes);
        break;
      case VmDeviceType.Display:
        model.display = patchModelValue(model.display, {
          type: attributes.type,
          bind: attributes.bind,
          password: attributes.password,
          resolution: attributes.resolution,
          port: attributes.port,
          web: attributes.web,
          web_port: attributes.web_port,
        });
        break;
      case VmDeviceType.Disk:
        model.disk = patchModelValue(model.disk, {
          ...attributes,
          sectorsize: attributes.logical_sectorsize === null ? 0 : attributes.logical_sectorsize,
        });
        break;
      case VmDeviceType.Cdrom:
        model.cdrom = patchModelValue(model.cdrom, attributes);
        break;
      case VmDeviceType.Usb:
        model.usb = patchModelValue(model.usb, {
          ...attributes,
          device: attributes.device || specifyCustom,
          // A device picked from the list has no vendor and product ids.
          usb: attributes.usb ?? null,
        });
        break;
      default:
        assertUnreachable(attributes as never);
    }
    this.model.set(model);
  }

  generateMacAddress(): void {
    this.api.call('vm.random_mac').pipe(
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((randomMac) => {
      this.form.nic.mac().value.set(randomMac);
    });
  }

  /** Runs when the user picks a device type: a new NIC starts with a random MAC address. */
  protected onDeviceTypeChange(type: VmDeviceType | null): void {
    if (type === VmDeviceType.Nic && this.model().nic.mac === '') {
      this.generateMacAddress();
    }
  }

  /**
   * Tracks what was picked in the raw file picker and updates the exists field.
   * - Sets exists to true when a file is selected from the listing
   * - Sets exists to false when a directory is selected or path is cleared
   * - Does not update exists when path is manually typed (handled by shouldIncludeExistsField)
   *
   * The path's "must be a file" rule reads {@link rawFileItem}, so it re-checks once the item is set.
   */
  protected onRawFileSelection({ value, items }: FilePickerSelection): void {
    const paths = [value].flat();
    const lastItem = items[items.length - 1];
    // Items carry the picker's absolute path; keep the one the form holds.
    const selectedItem = lastItem ? { ...lastItem, path: paths[paths.length - 1] } : null;
    this.rawFileItem.set(selectedItem);

    if (selectedItem?.type === 'file') {
      // User selected an existing file from the listing
      this.form.raw.exists().value.set(true);
    } else if (selectedItem || !this.model().raw.path) {
      // User selected a directory or dataset, or cleared the path - reset exists
      this.form.raw.exists().value.set(false);
    }
    // Note: if no item was listed (manual typing), don't update exists here
  }

  /**
   * Whether to send `exists: true` for a raw file device. It is left out only when a new device
   * gives a size for a path not picked from the tree, so the backend creates the file.
   */
  private shouldIncludeExistsField(): boolean {
    // If editing an existing device, always include exists: true
    if (!this.isNew) {
      return true;
    }

    const selectedItem = this.rawFileItem();
    const hasSize = !!this.model().raw.size;

    // User selected an existing file from the tree
    if (selectedItem?.type === 'file') {
      return true;
    }

    // Creating a new file (size is specified) - don't include exists
    if (hasSize) {
      return false;
    }

    // Path was typed manually and no size specified - assume existing file
    return true;
  }

  protected handleSubmit = (event: FormSubmitEvent<DeviceFormModel>): SubmitResult => ({
    // A PCI device without a reset mechanism asks first; declining completes the request without
    // emitting, which `<ix-form>` reads as "nothing happened" — no snackbar, no close. Folding the
    // pre-flight into the request is also what keeps Save disabled across it, so a second press
    // can't stack another dialog and a duplicate create.
    request$: this.confirmPciResetMechanismIfNeeded().pipe(
      filter(Boolean),
      switchMap(() => {
        const update: VmDeviceUpdate = {
          vm: this.virtualMachineId,
          order: this.model().order,
          attributes: this.getUpdateAttributes(),
        };

        return this.isNew
          ? this.api.call('vm.device.create', [update])
          // `vm.device.update` types `attributes` as a loose record, which a device interface has no
          // index signature to satisfy; the copy is the same object as an anonymous type.
          : this.api.call('vm.device.update', [this.existingDevice.id, { ...update, attributes: { ...update.attributes } }]);
      }),
    ),
    successMessage: event.isEdit
      ? this.translate.instant('Device updated')
      : this.translate.instant('Device added'),
    // Errors name `attributes.<field>`, which lives in the active type's group — and the raw-file
    // branch rewrites one API message before mapping it.
    onError: (error) => {
      this.handleFormError(error);
      return true;
    },
  });

  /** `true` straight away for every device type but PCI; see {@link confirmPciResetMechanism}. */
  private confirmPciResetMechanismIfNeeded(): Observable<boolean> {
    if (this.model().dtype !== VmDeviceType.Pci) {
      return of(true);
    }
    return this.confirmPciResetMechanism();
  }

  /**
   * Emits whether the PCI device may be submitted: `true` outright when it has a reset mechanism
   * (or is an isolated GPU), otherwise whatever the user answers in the warning dialog.
   */
  private confirmPciResetMechanism(): Observable<boolean> {
    return forkJoin([
      this.api.call('vm.device.passthrough_device_choices'),
      this.api.call('system.advanced.config'),
    ]).pipe(
      switchMap(([passthroughDevices, advancedConfig]) => {
        const dev = this.model().pci.pptdev;
        if (passthroughDevices[dev]?.reset_mechanism_defined || advancedConfig.isolated_gpu_pci_ids.includes(dev)) {
          return of(true);
        }

        return this.dialogService.confirm({
          title: this.translate.instant('Warning'),
          message: this.translate.instant('PCI device does not have a reset mechanism defined and you may experience inconsistent/degraded behavior when starting/stopping the VM.'),
        });
      }),
    );
  }

  /**
   * helper function for processing form errors coming from the API.
   * currently has the following behavior:
   *   * if we get an API error while on the raw device form, transform the error message
   *     'Path must exist when "exists" is set' to something more user-friendly.
   *   * either way, pin the errors under the active group's fields: middleware names them
   *     `attributes.<field>`, so each of that group's fields is mapped by its leaf name.
   */
  private handleFormError(error: unknown): void {
    const transformed = this.model().dtype === VmDeviceType.Raw && isApiCallError(error)
      ? transformApiCallErrorMessage(
          error,
          'Path must exist when "exists" is set',
          this.translate.instant('The specified file path does not exist. Please select an existing file or specify a file size to create a new file.'),
        )
      : error;
    this.serverErrors.handleValidationErrors(transformed, this.activeGroupFieldsMap());
  }

  /** `{ path: 'raw.path', ... }` for the active group, so a leaf name in an API error finds its field. */
  private activeGroupFieldsMap(): Record<string, string> {
    const group = this.activeGroup();
    if (!group) {
      return {};
    }
    const fieldsMap = Object.fromEntries(Object.keys(this.model()[group]).map((key) => [key, `${group}.${key}`]));
    if (group === 'usb') {
      // An error on the custom ids as a whole (`attributes.usb`, e.g. "HA capable systems do not support USB
      // passthrough") goes under their first field: only fields bound to a control can show an error.
      fieldsMap.usb = 'usb.usb.vendor_id';
    }
    return fieldsMap;
  }

  private getUpdateAttributes(): VmDeviceUpdate['attributes'] {
    const { dtype, newOrExisting } = this.model();
    const group = groupByType[dtype];
    const values: Record<string, unknown> = {
      ...activeValue(this.form[group] as unknown as FieldTree<Record<string, unknown>>),
      dtype,
    };

    if (dtype === VmDeviceType.Usb && values.device === specifyCustom) {
      values.device = null;
    }

    if (dtype === VmDeviceType.Disk || dtype === VmDeviceType.Raw) {
      // `exists` is decided below, and the zvol location and size only go into a new zvol.
      const { sectorsize, ...otherAttributes } = omit(values, ['exists', 'datastore', 'volsize']);
      const sectorSize = sectorsize === 0 ? null : sectorsize;

      // Handle creating a new zvol for disk devices
      if (dtype === VmDeviceType.Disk && newOrExisting === NewOrExisting.New) {
        const { disk } = this.model();
        const randomSuffix = crypto.randomUUID().slice(0, 8);
        const vmName = this.vmName?.replace(/\s+/g, '-') || 'vm';
        const zvolName = `${disk.datastore}/${vmName}-${randomSuffix}`;

        return {
          dtype: VmDeviceType.Disk,
          create_zvol: true,
          zvol_name: zvolName,
          zvol_volsize: disk.volsize,
          type: disk.type,
          logical_sectorsize: sectorSize,
          physical_sectorsize: sectorSize,
        } as VmDeviceUpdate['attributes'];
      }

      const attributes: Record<string, unknown> = {
        ...otherAttributes,
        logical_sectorsize: sectorSize,
        physical_sectorsize: sectorSize,
      };

      // Include exists field for raw file devices when file exists
      if (dtype === VmDeviceType.Raw && this.shouldIncludeExistsField()) {
        attributes.exists = true;
      }

      return attributes as unknown as VmDeviceUpdate['attributes'];
    }

    // Handle display device attributes
    if (dtype === VmDeviceType.Display) {
      const { display } = this.model();
      return {
        dtype: VmDeviceType.Display,
        type: display.type,
        bind: display.bind,
        password: display.password,
        resolution: display.resolution,
        port: display.port,
        web: display.type === VmDisplayType.Spice ? display.web : false,
        web_port: display.type === VmDisplayType.Spice ? display.web_port : null,
      } as VmDeviceUpdate['attributes'];
    }

    return values as unknown as VmDeviceUpdate['attributes'];
  }

  /**
   * Only one display of each type can be added.
   */
  private hideDisplayIfCannotBeAdded(): void {
    this.api.call('vm.get_display_devices', [this.virtualMachineId])
      .pipe(
        // Middleware types the display type as a literal; the UI narrows it to its enum.
        map((devices) => devices as VmDisplayDevice[]),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((devices) => {
        const spiceDevices = devices.filter((device) => device.attributes.type === VmDisplayType.Spice);
        const vncDevices = devices.filter((device) => device.attributes.type === VmDisplayType.Vnc);

        // If editing an existing device, allow the current device type
        if (this.existingDevice && this.existingDevice.attributes.dtype === VmDeviceType.Display) {
          const currentType = this.existingDevice.attributes.type;
          const availableTypes = [
            { label: 'SPICE', value: VmDisplayType.Spice },
            { label: 'VNC', value: VmDisplayType.Vnc },
          ].filter((type) => type.value === currentType
            || (type.value === VmDisplayType.Spice && spiceDevices.length === 0)
            || (type.value === VmDisplayType.Vnc && vncDevices.length === 0));
          this.displayTypes$.next(availableTypes);
          return;
        }

        // For new devices, show available display types
        const availableTypes = [
          { label: 'SPICE', value: VmDisplayType.Spice },
          { label: 'VNC', value: VmDisplayType.Vnc },
        ].filter((type) => (type.value === VmDisplayType.Spice && spiceDevices.length === 0)
          || (type.value === VmDisplayType.Vnc && vncDevices.length === 0));

        this.displayTypes$.next(availableTypes);

        // Auto-select display type if only one is available
        if (availableTypes.length === 1 && this.isNew) {
          this.form.display.type().value.set(availableTypes[0].value);
          this.form.display.type().markAsTouched();
        }

        // Hide display option from device type dropdown if no display types are available
        if (availableTypes.length === 0) {
          const optionsWithoutDisplay = this.deviceTypeOptions.filter(
            (option) => option.value !== VmDeviceType.Display,
          );
          this.deviceTypes$.next(optionsWithoutDisplay);
        } else {
          // Ensure display option is available in device type dropdown
          this.deviceTypes$.next(this.deviceTypeOptions);
        }
      });
  }
}
