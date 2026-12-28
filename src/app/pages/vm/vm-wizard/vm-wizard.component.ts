import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, linkedSignal, output, signal, viewChild, inject,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { apply, form } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnStepComponent, TnStepperComponent, TnStepperPreviousDirective,
} from '@truenas/ui-components';
import { pick } from 'lodash-es';
import {
  forkJoin, Observable, of, switchMap,
} from 'rxjs';
import {
  catchError, defaultIfEmpty, map, skip,
} from 'rxjs/operators';
import { GiB, MiB } from 'app/constants/bytes.constant';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { DatasetSync, DatasetType } from 'app/enums/dataset.enum';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { Role } from 'app/enums/role.enum';
import { VmDeviceType, VmDisplayType, VmNicType } from 'app/enums/vm.enum';
import { toVirtualMachine, VirtualMachine, VirtualMachineUpdate } from 'app/interfaces/virtual-machine.interface';
import { toVmDevice, VmDevice, VmDeviceUpdate } from 'app/interfaces/vm-device.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { SidePanelHostCloseable } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { SummaryComponent } from 'app/modules/summary/summary.component';
import { SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { getNewZvolSync } from 'app/pages/datasets/utils/new-zvol-sync.utils';
import { CpuValidatorService } from 'app/pages/vm/utils/cpu-validator.service';
import { VmGpuService } from 'app/pages/vm/utils/vm-gpu.service';
import { OsStepComponent, osStepSchema } from 'app/pages/vm/vm-wizard/steps/1-os-step/os-step.component';
import {
  CpuAndMemoryStepComponent, cpuAndMemoryStepSchema,
} from 'app/pages/vm/vm-wizard/steps/2-cpu-and-memory-step/cpu-and-memory-step.component';
import {
  DiskStepComponent, diskStepSchema, ImageConversionError,
} from 'app/pages/vm/vm-wizard/steps/3-disk-step/disk-step.component';
import {
  NetworkInterfaceStepComponent, networkInterfaceStepSchema,
} from 'app/pages/vm/vm-wizard/steps/4-network-interface-step/network-interface-step.component';
import {
  InstallationMediaStepComponent,
} from 'app/pages/vm/vm-wizard/steps/5-installation-media-step/installation-media-step.component';
import { GpuStepComponent, gpuStepSchema } from 'app/pages/vm/vm-wizard/steps/6-gpu-step/gpu-step.component';
import { newVmWizardModel, VmWizardModel, vmDefaultsForOs } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ErrorParserService } from 'app/services/errors/error-parser.service';
import { GpuService } from 'app/services/gpu/gpu.service';
import { AppState } from 'app/store';

@Component({
  selector: 'ix-vm-wizard',
  templateUrl: './vm-wizard.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // Provided here, not by the CPU step: the wizard's schema and the step's warning share its one maximum.
  providers: [CpuValidatorService],
  imports: [
    TnStepperComponent,
    TnStepComponent,
    OsStepComponent,
    CpuAndMemoryStepComponent,
    DiskStepComponent,
    NetworkInterfaceStepComponent,
    InstallationMediaStepComponent,
    GpuStepComponent,
    SummaryComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    RequiresRolesDirective,
    TranslateModule,
  ],
})
export class VmWizardComponent implements SidePanelHostCloseable {
  private translate = inject(TranslateService);
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private gpuService = inject(GpuService);
  private vmGpuService = inject(VmGpuService);
  private snackbar = inject(SnackbarService);
  private errorParser = inject(ErrorParserService);
  private destroyRef = inject(DestroyRef);
  private store$ = inject<Store<AppState>>(Store);
  private datasetApi = inject(DatasetApiService);

  /**
   * Emitted to the hosting `<tn-side-panel>`. The wizard is opened footerless — its stepper
   * owns the Back/Save buttons — so the panel has no Save of its own and closes on this.
   */
  readonly closed = output<boolean>();

  private readonly osStep = viewChild.required(OsStepComponent);
  private readonly cpuAndMemoryStep = viewChild.required(CpuAndMemoryStepComponent);
  private readonly diskStep = viewChild.required(DiskStepComponent);
  private readonly networkInterfaceStep = viewChild.required(NetworkInterfaceStepComponent);
  private readonly installationMediaStep = viewChild.required(InstallationMediaStepComponent);
  private readonly gpuStep = viewChild.required(GpuStepComponent);
  protected readonly stepper = viewChild.required(TnStepperComponent);

  protected readonly requiredRoles = [Role.VmWrite];

  private readonly model = signal<VmWizardModel>(newVmWizardModel());

  /**
   * The image conversion that failed on the last Save, shown under Image Source. Any edit on the Disks step
   * clears it, so the user can retry with another target, or with the same one.
   */
  private readonly conversionError = linkedSignal<VmWizardModel['disk'], ImageConversionError | null>({
    source: () => this.model().disk,
    computation: () => null,
  });

  /** One form for every step. Each step renders its group and exports its rules, applied here. */
  protected readonly form = form(this.model, (path) => {
    apply(path.os, osStepSchema);
    apply(path.cpuAndMemory, cpuAndMemoryStepSchema);
    apply(path.disk, (disk) => diskStepSchema(disk, { conversionError: () => this.conversionError() }));
    apply(path.nic, networkInterfaceStepSchema);
    apply(path.gpu, gpuStepSchema);
  });

  private readonly os = computed(() => this.model().os.os);

  private get osForm(): VmWizardModel['os'] {
    return this.model().os;
  }

  private get cpuAndMemoryForm(): VmWizardModel['cpuAndMemory'] {
    return this.model().cpuAndMemory;
  }

  private get diskForm(): VmWizardModel['disk'] {
    return this.model().disk;
  }

  private get nicForm(): VmWizardModel['nic'] {
    return this.model().nic;
  }

  private get mediaForm(): VmWizardModel['media'] {
    return this.model().media;
  }

  private get gpuForm(): VmWizardModel['gpu'] {
    return this.model().gpu;
  }

  protected readonly isLoading = signal(false);
  protected readonly summary = signal<SummarySection[]>([]);

  constructor() {
    this.setDefaultsFromOs();
  }

  /**
   * Host hook (`<tn-side-panel>` closeGuard): any edited step means there are edits to confirm
   * discarding. Replaces the SlideIn host's `requireConfirmationWhen`.
   */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  /** The footerless `<tn-side-panel>` host shows its progress bar while this is true. */
  isBusy(): boolean {
    return this.isLoading();
  }

  protected updateSummary(): void {
    const steps = [
      this.osStep(),
      this.cpuAndMemoryStep(),
      this.diskStep(),
      this.networkInterfaceStep(),
      this.installationMediaStep(),
      this.gpuStep(),
    ];

    this.summary.set(steps.map((step) => step.getSummary()));
  }

  protected onSubmit(): void {
    this.isLoading.set(true);

    // Start with image import if needed; remember the zvol path if one is created for it
    getNewZvolSync(this.store$).pipe(
      switchMap((newZvolSync) => {
        const importedZvolPath$ = this.diskForm.import_image && this.diskForm.image_source
          ? this.handleImageImportBeforeVmCreation(newZvolSync)
          : of(null);
        return importedZvolPath$.pipe(
          switchMap((importedZvolPath) => this.createVm().pipe(
            switchMap((vm) => this.createDevices(vm, newZvolSync, importedZvolPath)),
          )),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    )
      .subscribe({
        next: () => {
          this.isLoading.set(false);
          this.snackbar.success(this.translate.instant('Virtual machine created'));
          this.closed.emit(true);
        },
        error: (error: unknown) => {
          this.isLoading.set(false);

          if (this.diskForm.import_image && error instanceof Error && error.message.includes('Image conversion failed')) {
            // Shown under Image Source, back on the Disks step.
            this.conversionError.set({ message: error.message });
            this.form.disk.image_source().markAsTouched();
            this.stepper().selectedIndex.set(2);
          } else {
            // For other errors, show the error modal
            this.errorHandler.showErrorModal(error);
          }
        },
      });
  }

  /** Picking a guest OS resets the CPU, memory and disk size to its defaults. The initial empty OS is no pick. */
  private setDefaultsFromOs(): void {
    toObservable(this.os)
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((os) => {
        const defaults = vmDefaultsForOs(os);
        this.model.update((model) => ({
          ...model,
          cpuAndMemory: { ...model.cpuAndMemory, ...defaults.cpuAndMemory },
          disk: { ...model.disk, volsize: defaults.volsize },
        }));
      });
  }

  private createVm(): Observable<VirtualMachine> {
    const vmPayload: VirtualMachineUpdate = {
      // Set outside `pick`, which types every field it picks as optional.
      name: this.osForm.name,
      ...pick(this.osForm, [
        'description', 'time', 'hyperv_enlightenments',
        'bootloader', 'shutdown_timeout', 'autostart', 'enable_secure_boot', 'trusted_platform_module',
      ]),
      ...pick(this.cpuAndMemoryForm, [
        'cpu_mode', 'vcpus', 'cores', 'threads', 'cpuset', 'nodeset',
      ]),
      // Pin vcpus is disabled, and so off, while there is no CPU Set to pin to.
      pin_vcpus: this.cpuAndMemoryForm.cpuset ? this.cpuAndMemoryForm.pin_vcpus : false,
      cpu_model: this.cpuAndMemoryForm.cpu_model || null,
      // Middleware expects values in MiBs
      memory: Math.round(this.cpuAndMemoryForm.memory / MiB),
      min_memory: this.cpuAndMemoryForm.min_memory ? Math.round(this.cpuAndMemoryForm.min_memory / MiB) : null,
      ...pick(this.gpuForm, [
        'ensure_display_device', 'hide_from_msr',
      ]),
    };

    return this.api.call('vm.create', [vmPayload]).pipe(map(toVirtualMachine));
  }

  private createDevices(
    vm: VirtualMachine,
    newZvolSync: DatasetSync.Always | null,
    importedZvolPath: string | null,
  ): Observable<unknown[]> {
    const requests: Observable<unknown>[] = [
      this.getNicRequest(vm),
      this.getDiskRequest(vm, newZvolSync, importedZvolPath),
    ];

    if (this.mediaForm.iso_path) {
      requests.push(this.getCdromRequest(vm));
    }

    if (this.osForm.enable_vnc) {
      requests.push(this.getVncDisplayRequest(vm));
    }

    if (this.gpuForm.gpus.length) {
      requests.push(this.getGpuRequests(vm));
    }

    return forkJoin(requests);
  }

  private getNicRequest(vm: VirtualMachine): Observable<VmDevice | null> {
    return this.makeDeviceRequest(vm.id, {
      attributes: {
        dtype: VmDeviceType.Nic,
        type: this.nicForm.nic_type,
        mac: this.nicForm.nic_mac,
        nic_attach: this.nicForm.nic_attach,
        trust_guest_rx_filters: this.nicForm.nic_type === VmNicType.Virtio
          ? this.nicForm.trust_guest_rx_filters
          : false,
      },
    });
  }

  private getDiskRequest(
    vm: VirtualMachine,
    newZvolSync: DatasetSync.Always | null,
    importedZvolPath: string | null,
  ): Observable<VmDevice | null> {
    // If we already created and imported to a zvol, just attach it
    if (importedZvolPath) {
      return this.makeDeviceRequest(vm.id, {
        attributes: {
          dtype: VmDeviceType.Disk,
          path: importedZvolPath,
          type: this.diskForm.hdd_type,
          physical_sectorsize: null,
          logical_sectorsize: null,
        },
      });
    }

    // Normal flow: create new zvol or use existing
    if (this.diskForm.newOrExisting === NewOrExisting.New) {
      const hdd = this.diskForm.datastore + '/' + this.osForm.name.replace(/\s+/g, '-') + '-' + Math.random().toString(36).substring(7);
      return this.makeDeviceRequest(vm.id, {
        attributes: {
          dtype: VmDeviceType.Disk,
          create_zvol: true,
          type: this.diskForm.hdd_type,
          physical_sectorsize: null,
          logical_sectorsize: null,
          zvol_name: hdd,
          zvol_volsize: this.diskForm.volsize,
        },
      }).pipe(
        switchMap((device) => (device ? this.setNewZvolSync(hdd, newZvolSync).pipe(map(() => device)) : of(device))),
      );
    }

    return this.makeDeviceRequest(vm.id, {
      attributes: {
        dtype: VmDeviceType.Disk,
        path: this.diskForm.hdd_path,
        type: this.diskForm.hdd_type,
        physical_sectorsize: null,
        logical_sectorsize: null,
      },
    });
  }

  private getCdromRequest(vm: VirtualMachine): Observable<VmDevice | null> {
    return this.makeDeviceRequest(vm.id, {
      attributes: {
        dtype: VmDeviceType.Cdrom,
        path: this.mediaForm.iso_path,
      },
    });
  }

  private getGpuRequests(vm: VirtualMachine): Observable<unknown> {
    const gpusIds = this.gpuForm.gpus;

    return this.gpuService.addIsolatedGpuPciIds(gpusIds).pipe(
      defaultIfEmpty([]),
      switchMap(() => this.vmGpuService.updateVmGpus(vm, gpusIds)),
    );
  }

  private getVncDisplayRequest(vm: VirtualMachine): Observable<VmDevice | null> {
    return this.api.call('vm.port_wizard').pipe(
      switchMap((port) => {
        return this.makeDeviceRequest(vm.id, {
          attributes: {
            dtype: VmDeviceType.Display,
            port: port.port,
            bind: this.osForm.vnc_bind,
            password: this.osForm.vnc_password,
            resolution: '1920x1080',
            web: false,
            type: VmDisplayType.Vnc,
          },
        });
      }),
    );
  }

  private makeDeviceRequest(vmId: number, payload: Omit<VmDeviceUpdate, 'vm'>): Observable<VmDevice | null> {
    return this.api.call('vm.device.create', [{
      vm: vmId,
      ...payload,
    }])
      .pipe(
        map(toVmDevice),
        catchError((error: unknown) => {
          const parsedErrors = this.errorParser.parseError(error);
          const firstReport = Array.isArray(parsedErrors) ? parsedErrors[0] : parsedErrors;
          this.dialogService.error({
            title: this.translate.instant('Error creating device'),
            message: firstReport.message,
          });
          return of(null);
        }),
      );
  }

  /**
   * `vm.device.create` makes the zvol itself and takes no sync, so it is set once the zvol exists.
   * The VM and its disk stay if this fails; the user is told and can set Sync on the zvol.
   */
  private setNewZvolSync(zvolName: string, sync: DatasetSync.Always | null): Observable<unknown> {
    if (!sync) {
      return of(null);
    }
    return this.datasetApi.updateDataset(zvolName, { sync }).pipe(
      catchError((error: unknown) => {
        const parsedErrors = this.errorParser.parseError(error);
        const firstReport = Array.isArray(parsedErrors) ? parsedErrors[0] : parsedErrors;
        this.dialogService.error({
          title: this.translate.instant('Error setting Sync on the disk zvol'),
          message: firstReport.message,
        });
        return of(null);
      }),
    );
  }

  private handleImageImportBeforeVmCreation(newZvolSync: DatasetSync.Always | null): Observable<string | null> {
    if (this.diskForm.newOrExisting === NewOrExisting.New) {
      // Create zvol first, then convert image to it
      const zvolName = this.diskForm.datastore + '/' + this.osForm.name.replace(/\s+/g, '-') + '-' + Math.random().toString(36).substring(7);
      const zvolPath = `/dev/zvol/${zvolName}`;

      return this.api.call('pool.dataset.create', [{
        name: zvolName,
        type: DatasetType.Volume,
        volsize: this.diskForm.volsize || 10 * GiB,
        ...(newZvolSync ? { sync: newZvolSync } : {}),
      }]).pipe(
        switchMap(() => {
          // Now convert the image to the created zvol
          const jobDialog = this.dialogService.jobDialog(
            this.api.job('vm.device.convert', [{
              source: this.diskForm.image_source,
              destination: zvolPath,
            }]),
            {
              title: this.translate.instant('Converting disk image'),
              description: this.translate.instant('Converting {source} to {destination}', {
                source: this.diskForm.image_source,
                destination: zvolPath,
              }),
            },
          );

          return jobDialog.afterClosed().pipe(
            switchMap(() => of(zvolPath)), // Return the path for later use
            catchError((conversionError: unknown) => {
              // Conversion failed, clean up the zvol we just created
              const errorReport = this.errorParser.parseError(conversionError);
              const errorMessage = Array.isArray(errorReport) ? errorReport[0]?.message : errorReport.message;

              return this.api.call('pool.dataset.delete', [zvolName, { recursive: false }]).pipe(
                switchMap(() => {
                  // Re-throw with formatted message
                  throw new Error(`Image conversion failed: ${errorMessage || 'Unknown error'}`);
                }),
                catchError(() => {
                  // If cleanup fails, still throw the conversion error
                  throw new Error(`Image conversion failed: ${errorMessage || 'Unknown error'}`);
                }),
              );
            }),
          );
        }),
        catchError((error: unknown) => {
          // Don't show error here, it will be shown in onSubmit's error handler
          throw error;
        }),
      );
    }
    // For existing disk, just convert to it
    const jobDialog = this.dialogService.jobDialog(
      this.api.job('vm.device.convert', [{
        source: this.diskForm.image_source,
        destination: this.diskForm.hdd_path,
      }]),
      {
        title: this.translate.instant('Converting disk image'),
        description: this.translate.instant('Converting {source} to {destination}', {
          source: this.diskForm.image_source,
          destination: this.diskForm.hdd_path,
        }),
      },
    );

    return jobDialog.afterClosed().pipe(
      switchMap(() => of(null)), // No new path created, will use existing
      catchError((error: unknown) => {
        // Format and re-throw as conversion error
        const errorReport = this.errorParser.parseError(error);
        const errorMessage = Array.isArray(errorReport) ? errorReport[0]?.message : errorReport.message;
        throw new Error(`Image conversion failed: ${errorMessage || 'Unknown error'}`);
      }),
    );
  }
}
