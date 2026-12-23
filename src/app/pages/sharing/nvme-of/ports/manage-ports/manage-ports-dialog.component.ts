import {
  ChangeDetectionStrategy, Component, DestroyRef, computed, inject, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCellDefDirective, TnDialog, TnDialogShellComponent,
  TnRowActionsDefDirective,
  TnTableColumnDirective, TnTableComponent, TnTestIdDirective, tnIconMarker,
} from '@truenas/ui-components';
import { filter, switchMap } from 'rxjs/operators';
import { EmptyType } from 'app/enums/empty-type.enum';
import { nvmeOfTransportTypeLabels } from 'app/enums/nvme-of.enum';
import { Role } from 'app/enums/role.enum';
import { NvmeOfPort, PortOrHostDeleteDialogData, PortOrHostDeleteType } from 'app/interfaces/nvme-of.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { toUniqueRowTag } from 'app/modules/tn-table/utils';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { PortDescriptionComponent } from 'app/pages/sharing/nvme-of/ports/port-description/port-description.component';
import { PortFormComponent } from 'app/pages/sharing/nvme-of/ports/port-form/port-form.component';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import { SubsystemPortOrHostDeleteDialogComponent } from 'app/pages/sharing/nvme-of/subsystem-details/subsystem-port-ot-host-delete-dialog/subsystem-port-ot-host-delete-dialog.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface NvmeOfPortAndUsage extends NvmeOfPort {
  usedInSubsystems: number;
}

@Component({
  selector: 'ix-manage-ports-dialog',
  templateUrl: './manage-ports-dialog.component.html',
  styleUrl: './manage-ports-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnDialogShellComponent,
    TnButtonComponent,
    TranslateModule,
    TnTableComponent,
    TnTableColumnDirective,
    TnCellDefDirective, TnRowActionsDefDirective,
    TnTestIdDirective,
    TableActionsCellComponent,
    PortDescriptionComponent,
  ],
})
export class ManagePortsDialog {
  private nvmeOfStore = inject(NvmeOfStore);
  private translate = inject(TranslateService);
  protected emptyService = inject(EmptyService);
  private api = inject(ApiService);
  private errorHandler = inject(ErrorHandlerService);
  private loader = inject(LoaderService);
  private tnDialog = inject(TnDialog);
  private formPanel = inject(FormSidePanelService);
  private snackbar = inject(SnackbarService);
  private destroyRef = inject(DestroyRef);

  protected readonly requiredRoles = [Role.SharingNvmeTargetWrite];

  protected readonly displayedColumns = ['addr_trtype', 'addr_traddr', 'addr_trsvcid', 'usedInSubsystems'];

  private readonly table = viewChild<TnTableComponent<NvmeOfPortAndUsage>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

  protected readonly trackByPortId = (_: number, row: NvmeOfPortAndUsage): number => row.id;

  protected readonly uniqueRowTag = (row: NvmeOfPortAndUsage): string => (
    toUniqueRowTag(`port-${row.addr_trtype}-${row.addr_traddr}-${row.addr_trsvcid}`)
  );

  protected readonly actions: IconActionConfig<NvmeOfPortAndUsage>[] = [
    {
      iconName: tnIconMarker('pencil', 'mdi'),
      tooltip: this.translate.instant('Edit'),
      onClick: (row) => this.onEdit(row),
    },
    {
      iconName: tnIconMarker('delete', 'mdi'),
      tooltip: this.translate.instant('Delete'),
      requiredRoles: this.requiredRoles,
      onClick: (row) => this.onDelete(row),
    },
  ];

  protected transportLabel(row: NvmeOfPortAndUsage): string {
    return this.translate.instant(nvmeOfTransportTypeLabels.get(row.addr_trtype) ?? row.addr_trtype);
  }

  protected readonly rows = computed((): NvmeOfPortAndUsage[] => {
    const subsystems = this.nvmeOfStore.subsystems();
    return this.nvmeOfStore.ports().map((port) => ({
      ...port,
      usedInSubsystems: subsystems
        .filter((subsystem) => subsystem.ports.some((subsystemPort) => subsystemPort.id === port.id))
        .length,
    }));
  });

  protected readonly isLoading = this.nvmeOfStore.isLoading;
  protected readonly emptyType = computed(() => (this.isLoading() ? EmptyType.Loading : EmptyType.NoPageData));

  onAdd(): void {
    // The panel stacks above this dialog (tn-side-panel attaches through CDK's Overlay, so open
    // order decides), so the dialog stays open behind it and the user is
    // back on the list as soon as the form closes — no need to close it first as the slide-in did.
    this.formPanel
      .open(PortFormComponent, { title: this.translate.instant('Add Port') })
      .onSuccess(() => {
        this.snackbar.success(this.translate.instant('Port Added'));
        this.nvmeOfStore.reloadPorts();
      }, this.destroyRef);
  }

  onEdit(port: NvmeOfPort): void {
    this.formPanel
      .open(PortFormComponent, { title: this.translate.instant('Edit Port'), inputs: { port } })
      .onSuccess(() => {
        this.snackbar.success(this.translate.instant('Port Updated'));
        this.nvmeOfStore.reloadPorts();
      }, this.destroyRef);
  }

  onDelete(port: NvmeOfPortAndUsage): void {
    const name = port.addr_trsvcid ? `${port.addr_traddr}:${port.addr_trsvcid}` : port.addr_traddr;
    const subsystemsInUse = this.nvmeOfStore.subsystems()
      .filter((subsystem) => subsystem.ports.some((subsystemPort) => subsystemPort.id === port.id));

    this.tnDialog.open(
      SubsystemPortOrHostDeleteDialogComponent,
      {
        data: {
          type: PortOrHostDeleteType.Port,
          item: port,
          name,
          subsystemsInUse,
        } as PortOrHostDeleteDialogData,
        minWidth: '500px',
      },
    )
      .closed
      .pipe(
        filter((data: { confirmed: boolean; force: boolean }) => !!data?.confirmed),
        switchMap(({ force }) => {
          return this.api.call('nvmet.port.delete', [port.id, { force }]).pipe(
            this.errorHandler.withErrorHandler(),
            this.loader.withLoader(),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe(() => {
        this.nvmeOfStore.reloadPorts();
      });
  }
}
