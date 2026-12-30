import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, effect, output, signal, inject, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { apply, disabled, form, FormRoot } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnStepComponent, TnStepperComponent, TnStepperNextDirective, TnStepperPreviousDirective,
  TnTestIdDirective,
} from '@truenas/ui-components';
import {
  lastValueFrom, forkJoin,
  map,
  of,
} from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { DatasetType } from 'app/enums/dataset.enum';
import {
  IscsiAuthMethod,
  IscsiExtentRpm,
  IscsiExtentType,
  IscsiExtentUsefor,
  IscsiTargetMode,
} from 'app/enums/iscsi.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import {
  Dataset, DatasetCreate, toDataset, toDatasetCreateArgs,
} from 'app/interfaces/dataset.interface';
import { FcPortFormValue } from 'app/interfaces/fibre-channel.interface';
import {
  IscsiExtent,
  IscsiExtentUpdate,
  IscsiInitiatorGroup,
  IscsiInitiatorGroupUpdate,
  IscsiInterface,
  IscsiPortal,
  IscsiPortalUpdate,
  IscsiTarget,
  IscsiTargetExtent,
  IscsiTargetExtentUpdate, IscsiTargetGroup,
  IscsiTargetUpdate,
  toIscsiExtent,
  toIscsiExtentCreateArgs,
  toIscsiTarget,
} from 'app/interfaces/iscsi.interface';
import { newOption } from 'app/interfaces/option.interface';
import { LoaderService } from 'app/modules/loader/loader.service';
import { SidePanelHostCloseable } from 'app/modules/slide-ins/side-panel-form.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { getNewZvolSync } from 'app/pages/datasets/utils/new-zvol-sync.utils';
import {
  fcPortRowValue, newFcPortRow,
} from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-port-item-controls/fc-port-item-controls.component';
import {
  IscsiWizardModel, newIscsiWizardModel,
} from 'app/pages/sharing/iscsi/iscsi-wizard/iscsi-wizard.model';
import {
  ExtentWizardStepComponent, extentStepSchema,
} from 'app/pages/sharing/iscsi/iscsi-wizard/steps/extent-wizard-step/extent-wizard-step.component';
import {
  ProtocolOptionsWizardStepComponent, protocolOptionsStepSchema,
} from 'app/pages/sharing/iscsi/iscsi-wizard/steps/protocol-options-wizard-step/protocol-options-wizard-step.component';
import {
  TargetWizardStepComponent, targetStepSchema,
} from 'app/pages/sharing/iscsi/iscsi-wizard/steps/target-wizard-step/target-wizard-step.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FibreChannelService } from 'app/services/fibre-channel.service';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { ServicesState } from 'app/store/services/services.reducer';

@Component({
  selector: 'ix-iscsi-wizard',
  templateUrl: './iscsi-wizard.component.html',
  styleUrls: ['./iscsi-wizard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormRoot,
    TnStepperComponent,
    TnStepComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TnStepperPreviousDirective,
    TargetWizardStepComponent,
    ExtentWizardStepComponent,
    ProtocolOptionsWizardStepComponent,
    RequiresRolesDirective,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class IscsiWizardComponent implements SidePanelHostCloseable<IscsiTarget> {
  private fcService = inject(FibreChannelService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private translate = inject(TranslateService);
  private loader = inject(LoaderService);
  private store$ = inject<Store<ServicesState>>(Store);
  private destroyRef = inject(DestroyRef);

  /** Emitted to the `tn-side-panel` host with the created target on save. */
  readonly closed = output<IscsiTarget>();

  protected isLoading = signal<boolean>(false);
  private toStop = signal<boolean>(false);
  private fcHosts = signal<{ id: number; alias: string }[]>([]);
  protected availableFcPorts = signal<string[]>([]);

  private createdZvol: Dataset | undefined;
  private createdExtent: IscsiExtent | undefined;
  private createdPortal: IscsiPortal | undefined;
  private createdInitiator: IscsiInitiatorGroup | undefined;
  private createdTarget: IscsiTarget | undefined;
  private createdTargetExtent: IscsiTargetExtent | undefined;

  private readonly model = signal<IscsiWizardModel>(newIscsiWizardModel());

  /**
   * One model for the three steps. Each step renders its group and exports the rules for it. Protocol Options
   * only applies to a new target, so it is disabled, rules and all, while an existing target is picked.
   */
  readonly form = form(this.model, (path) => {
    apply(path.target, targetStepSchema);
    apply(path.extent, extentStepSchema);
    disabled(path.options, { when: ({ valueOf }) => valueOf(path.target.target) !== newOption });
    apply(path.options, (options) => protocolOptionsStepSchema(options, {
      isIscsiMode: () => this.model().target.mode === IscsiTargetMode.Iscsi,
    }));
  });

  protected readonly requiredRoles = [
    Role.SharingIscsiTargetWrite,
    Role.SharingIscsiWrite,
    Role.SharingWrite,
  ];

  protected readonly isNewTarget = computed(() => this.model().target.target === newOption);
  protected readonly isFibreChannelMode = computed(() => this.model().target.mode === IscsiTargetMode.Fc);
  private readonly isNewZvol = computed(() => !this.form.extent.dataset().disabled());
  private readonly isNewPortal = computed(() => !this.form.options.listen().disabled());
  private readonly isNewInitiator = computed(() => !this.form.options.initiators().disabled());

  /** What each FC row would send, which is what the physical-port checks read. */
  private readonly fcPortValues = computed<FcPortFormValue[]>(() => this.model().options.fcPorts.map(fcPortRowValue));

  /** Two FC rows on the same physical port, as messages. */
  protected readonly fcPortValidationErrors = computed(() => {
    const validation = this.fcService.validatePhysicalPortUniqueness(this.fcPortValues(), this.fcHosts());
    if (validation.valid) {
      return [];
    }
    return validation.duplicates.map((port) => this.translate.instant(
      'Physical port {port} is used multiple times. Each target port must use a different physical FC port.',
      { port },
    ));
  });

  // Array of used physical ports for each index (excluding that index)
  protected readonly usedPhysicalPortsByIndex = computed(() => {
    const ports = this.fcPortValues();
    const hosts = this.fcHosts();

    return ports.map((_item, currentIndex) => ports
      .filter((_port, idx) => idx !== currentIndex)
      .map((port) => this.fcService.getPhysicalPort(port, hosts))
      .filter((port): port is string => port !== null));
  });

  get zvolPayload(): DatasetCreate {
    const extent = this.model().extent;
    return {
      name: extent.dataset.replace(`${mntPath}/`, '') + '/' + extent.name,
      type: DatasetType.Volume,
      volsize: extent.volsize || undefined,
    };
  }

  get extentPayload(): IscsiExtentUpdate {
    const value = this.model().extent;
    const blocksizeDefault = 512;
    const blocksizeModernos = 4096;
    const extentPayload = {
      name: value.name,
      type: value.type,
      blocksize: value.usefor === IscsiExtentUsefor.Modernos ? blocksizeModernos : blocksizeDefault,
      insecure_tpc: true,
      xen: value.usefor === IscsiExtentUsefor.Xen,
      rpm: IscsiExtentRpm.Ssd,
      product_id: null,
    } as IscsiExtentUpdate;

    if (extentPayload.type === IscsiExtentType.File) {
      const filesize = value.filesize;
      extentPayload.filesize = filesize % blocksizeDefault
        ? (filesize + (blocksizeDefault - filesize % blocksizeDefault))
        : filesize;
      extentPayload.path = value.path;
    } else if (extentPayload.type === IscsiExtentType.Disk) {
      if (value.disk === newOption) {
        extentPayload.disk = 'zvol/' + this.createdZvol.id.replace(' ', '+');
      } else {
        extentPayload.disk = value.disk;
      }

      extentPayload.ro = value.ro;
    }
    return extentPayload;
  }

  get portalPayload(): IscsiPortalUpdate {
    const { extent, options } = this.model();
    return {
      comment: extent.name,
      listen: options.listen.map((row) => ({ ip: row.ip } as IscsiInterface)),
    };
  }

  get initiatorPayload(): IscsiInitiatorGroupUpdate {
    const { extent, options } = this.model();
    return {
      comment: extent.name,
      ...(options.initiators.length ? { initiators: options.initiators } : {}),
    };
  }

  get targetPayload(): IscsiTargetUpdate {
    const { extent, target, options } = this.model();

    return {
      name: extent.name,
      mode: target.mode,
      groups: this.isFibreChannelMode()
        ? []
        : [{
            portal: this.isNewPortal() ? this.createdPortal.id : options.portal,
            initiator: this.isNewInitiator() ? this.createdInitiator.id : null,
            authmethod: IscsiAuthMethod.None,
            auth: null,
          } as IscsiTargetGroup],
    } as IscsiTargetUpdate;
  }

  get targetExtentPayload(): IscsiTargetExtentUpdate {
    return {
      target: this.isNewTarget() ? this.createdTarget.id : this.model().target.target,
      extent: this.createdExtent.id,
    } as IscsiTargetExtentUpdate;
  }

  /** Host hook (tn-side-panel closeGuard) to confirm before discarding unsaved edits. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  /** The footerless `<tn-side-panel>` host shows its progress bar while this is true. */
  isBusy(): boolean {
    return this.isLoading();
  }

  constructor() {
    // Picking "Create New" as the target (again) starts it in iSCSI mode.
    const target = computed(() => this.model().target.target);
    effect(() => {
      if (target() === newOption && untracked(() => this.model().target.mode) !== IscsiTargetMode.Iscsi) {
        untracked(() => this.form.target.mode().value.set(IscsiTargetMode.Iscsi));
      }
    });

    // Fibre Channel mode has no portal; it loads the FC hosts and ports and starts with one port row.
    const mode = computed(() => this.model().target.mode);
    effect(() => {
      if (mode() !== IscsiTargetMode.Iscsi) {
        untracked(() => this.switchToFibreChannel());
      }
    });
  }

  private switchToFibreChannel(): void {
    this.form.options.portal().value.set(null);

    // Load FC hosts for validation
    this.api.query('fc.fc_host.query').pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((hosts) => {
      this.fcHosts.set(hosts.map((host) => ({ id: host.id, alias: host.alias })));
    });

    // Load available FC port choices
    this.api.call('fcport.port_choices', [false]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((portsData) => {
      this.availableFcPorts.set(Object.keys(portsData));
    });

    // Auto-add first port when switching to FC mode (UX improvement)
    if (this.model().options.fcPorts.length === 0) {
      this.form.options.fcPorts().value.set([newFcPortRow()]);
    }
  }

  private createZvol(payload: DatasetCreate): Promise<Dataset> {
    return lastValueFrom(this.api.call('pool.dataset.create', [toDatasetCreateArgs(payload)]).pipe(map(toDataset)));
  }

  private createExtent(payload: IscsiExtentUpdate): Promise<IscsiExtent> {
    return lastValueFrom(this.api.call('iscsi.extent.create', [toIscsiExtentCreateArgs(payload)]).pipe(map(toIscsiExtent)));
  }

  private createPortal(payload: IscsiPortalUpdate): Promise<IscsiPortal> {
    return lastValueFrom(this.api.call('iscsi.portal.create', [payload]));
  }

  private createInitiator(payload: IscsiInitiatorGroupUpdate): Promise<IscsiInitiatorGroup> {
    return lastValueFrom(this.api.call('iscsi.initiator.create', [payload]));
  }

  private createTarget(payload: IscsiTargetUpdate): Promise<IscsiTarget> {
    return lastValueFrom(this.api.call('iscsi.target.create', [payload]).pipe(map(toIscsiTarget)));
  }

  private createTargetFiberChannel(targetId: number): Promise<unknown> {
    return lastValueFrom(
      this.fcService.linkFiberChannelPortsToTarget(targetId, this.fcPortValues()),
    );
  }

  private createTargetExtent(payload: IscsiTargetExtentUpdate): Promise<IscsiTargetExtent> {
    return lastValueFrom(this.api.call('iscsi.targetextent.create', [payload]));
  }

  private rollBack(): void {
    this.isLoading.set(false);

    const requests = [];

    if (this.createdZvol) {
      requests.push(this.api.call('pool.dataset.delete', [this.createdZvol.id, { recursive: true, force: true }]));
    }

    if (this.createdExtent) {
      requests.push(this.api.call('iscsi.extent.delete', [this.createdExtent.id, true, true]));
    }

    if (this.createdPortal) {
      requests.push(this.api.call('iscsi.portal.delete', [this.createdPortal.id]));
    }

    if (this.createdInitiator) {
      requests.push(this.api.call('iscsi.initiator.delete', [this.createdInitiator.id]));
    }

    if (this.createdTarget) {
      requests.push(this.api.call('iscsi.target.delete', [this.createdTarget.id]));
    }

    // CRITICAL: Cleanup FC ports if wizard fails after creating them
    if (this.createdTarget && this.isFibreChannelMode()) {
      requests.push(
        this.fcService.loadTargetPorts(this.createdTarget.id).pipe(
          switchMap((ports) => {
            if (ports.length === 0) return of(null);
            return forkJoin(
              ports.map((port) => this.api.call('fcport.delete', [port.id])),
            );
          }),
        ),
      );
    }

    if (this.createdTargetExtent) {
      requests.push(this.api.call('iscsi.targetextent.delete', [this.createdTargetExtent.id]));
    }

    if (requests.length) {
      this.loader.open(this.translate.instant('Rollback'));
      forkJoin(requests).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => this.loader.close(),
        error: () => this.loader.close(),
      });
    }
  }

  private handleError(error: unknown): void {
    this.toStop.set(true);
    this.errorHandler.showErrorModal(error);
  }

  async onSubmit(): Promise<void> {
    this.isLoading.set(true);
    this.toStop.set(false);

    this.createdZvol = undefined;
    this.createdExtent = undefined;
    this.createdPortal = undefined;
    this.createdInitiator = undefined;
    this.createdTarget = undefined;
    this.createdTargetExtent = undefined;

    if (this.isNewZvol()) {
      const sync = await lastValueFrom(getNewZvolSync(this.store$));
      await this.createZvol(sync ? { ...this.zvolPayload, sync } : this.zvolPayload).then(
        (createdZvol) => this.createdZvol = createdZvol,
        (err: unknown) => this.handleError(err),
      );
    }

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    await this.createExtent(this.extentPayload).then(
      (createdExtent) => this.createdExtent = createdExtent,
      (err: unknown) => this.handleError(err),
    );

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    if (this.isNewPortal()) {
      await this.createPortal(this.portalPayload).then(
        (createdPortal) => this.createdPortal = createdPortal,
        (err: unknown) => this.handleError(err),
      );
    }

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    if (this.isNewInitiator()) {
      await this.createInitiator(this.initiatorPayload).then(
        (createdInitiator) => this.createdInitiator = createdInitiator,
        (err: unknown) => this.handleError(err),
      );
    }

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    if (this.isNewTarget()) {
      await this.createTarget(this.targetPayload).then(
        (createdTarget) => this.createdTarget = createdTarget,
        (err: unknown) => this.handleError(err),
      );
    }

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    await this.createTargetExtent(this.targetExtentPayload).then(
      (createdTargetExtent) => this.createdTargetExtent = createdTargetExtent,
      (err: unknown) => this.handleError(err),
    );

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    if (this.isNewTarget() && this.isFibreChannelMode()) {
      await this.createTargetFiberChannel(this.createdTarget.id)
        .then(() => {}, (err: unknown) => this.handleError(err));
    }

    if (this.toStop()) {
      this.rollBack();
      return;
    }

    this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Iscsi }));

    this.isLoading.set(false);
    this.form().reset();
    this.closed.emit(this.createdTarget);
  }
}
