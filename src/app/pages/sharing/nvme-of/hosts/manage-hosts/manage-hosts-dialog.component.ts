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
import { Role } from 'app/enums/role.enum';
import { NvmeOfHost, PortOrHostDeleteDialogData, PortOrHostDeleteType } from 'app/interfaces/nvme-of.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { toUniqueRowTag } from 'app/modules/tn-table/utils';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { HostFormComponent } from 'app/pages/sharing/nvme-of/hosts/host-form/host-form.component';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import { SubsystemPortOrHostDeleteDialogComponent } from 'app/pages/sharing/nvme-of/subsystem-details/subsystem-port-ot-host-delete-dialog/subsystem-port-ot-host-delete-dialog.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface NvmeOfHostAndUsage extends NvmeOfHost {
  usedInSubsystems: number;
}

@Component({
  selector: 'ix-manage-hosts-dialog',
  templateUrl: './manage-hosts-dialog.component.html',
  styleUrl: './manage-hosts-dialog.component.scss',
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
  ],
})
export class ManageHostsDialog {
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

  protected readonly displayedColumns = ['hostnqn', 'description', 'dhchap_key', 'usedInSubsystems'];

  private readonly table = viewChild<TnTableComponent<NvmeOfHostAndUsage>>(TnTableComponent);
  protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);
  /** A card judges a field empty by its raw value, but a host without a key still reads "No". */
  protected readonly isNeverEmpty = (): boolean => false;

  protected readonly trackByHostId = (_: number, row: NvmeOfHostAndUsage): number => row.id;

  protected readonly uniqueRowTag = (row: NvmeOfHostAndUsage): string => toUniqueRowTag('host-' + row.hostnqn);

  protected readonly actions: IconActionConfig<NvmeOfHostAndUsage>[] = [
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

  protected readonly rows = computed((): NvmeOfHostAndUsage[] => {
    const subsystems = this.nvmeOfStore.subsystems();
    return this.nvmeOfStore.hosts().map((host) => ({
      ...host,
      usedInSubsystems: subsystems
        .filter((subsystem) => subsystem.hosts.some((subsystemHost) => subsystemHost.id === host.id))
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
      .open(HostFormComponent, { title: this.translate.instant('Add Host') })
      .onSuccess(() => {
        this.snackbar.success(this.translate.instant('Host Added'));
        this.nvmeOfStore.reloadHosts();
      }, this.destroyRef);
  }

  onEdit(host: NvmeOfHostAndUsage): void {
    this.formPanel
      .open(HostFormComponent, { title: this.translate.instant('Edit Host'), inputs: { host } })
      .onSuccess(() => {
        this.snackbar.success(this.translate.instant('Host Updated'));
        this.nvmeOfStore.reloadHosts();
      }, this.destroyRef);
  }

  onDelete(host: NvmeOfHostAndUsage): void {
    const subsystemsInUse = this.nvmeOfStore.subsystems()
      .filter((subsystem) => subsystem.hosts.some((subSystemHost) => subSystemHost.id === host.id));

    this.tnDialog.open(
      SubsystemPortOrHostDeleteDialogComponent,
      {
        data: {
          type: PortOrHostDeleteType.Host,
          item: host,
          name: host.hostnqn,
          subsystemsInUse,
        } as PortOrHostDeleteDialogData,
        minWidth: '500px',
      },
    )
      .closed
      .pipe(
        filter((data: { confirmed: boolean; force: boolean }) => !!data?.confirmed),
        switchMap(({ force }) => {
          return this.api.call('nvmet.host.delete', [host.id, { force }]).pipe(
            this.errorHandler.withErrorHandler(),
            this.loader.withLoader(),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe(() => {
        this.nvmeOfStore.reloadHosts();
      });
  }
}
