import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, inject, output, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnInputComponent, TnStepComponent,
  TnStepperComponent, TnStepperNextDirective, TnStepperPreviousDirective, TnTestIdDirective,
} from '@truenas/ui-components';
import {
  catchError,
  finalize, forkJoin, map, Observable, of, switchMap,
  tap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import {
  CreateNvmeOfNamespace, NvmeOfHost, NvmeOfPort, NvmeOfSubsystem, toNvmeOfSubsystem,
} from 'app/interfaces/nvme-of.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SidePanelHostCloseable } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AddSubsystemHostsComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-hosts/add-subsystem-hosts.component';
import {
  AddSubsystemNamespacesComponent,

} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-namespaces/add-subsystem-namespaces.component';
import {
  AddSubsystemPortsComponent,
} from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem-ports/add-subsystem-ports.component';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';
import { NvmeOfService } from 'app/pages/sharing/nvme-of/services/nvme-of.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

interface AddSubsystemModel {
  name: string;
  subnqn: string;
  namespaces: NamespaceChanges[];
  allowAnyHost: boolean;
  allowedHosts: NvmeOfHost[];
  ports: NvmeOfPort[];
}

@Component({
  selector: 'ix-add-subsystem',
  styleUrls: ['./add-subsystem.component.scss'],
  templateUrl: './add-subsystem.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    signalFormImports,
    TnStepperComponent,
    TnStepComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TnStepperPreviousDirective,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    AddSubsystemHostsComponent,
    AddSubsystemNamespacesComponent,
    RequiresRolesDirective,
    AddSubsystemPortsComponent,
    DetailsItemComponent,
    DetailsTableComponent,
    EditableComponent,
    TnTestIdDirective,
  ],
})
export class AddSubsystemComponent implements SidePanelHostCloseable<NvmeOfSubsystem> {
  private api = inject(ApiService);
  private snackbar = inject(SnackbarService);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private nvmeOfService = inject(NvmeOfService);
  private store$ = inject<Store<AppState>>(Store);
  private dialogService = inject(DialogService);
  private destroyRef = inject(DestroyRef);

  protected isLoading = signal(false);
  requiredRoles = [Role.SharingNvmeTargetWrite];

  /** Emitted to a `tn-side-panel` host with the created subsystem on save. */
  readonly closed = output<NvmeOfSubsystem>();

  /** Host hook (tn-side-panel closeGuard) to confirm before discarding unsaved edits. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  /** The footerless `<tn-side-panel>` host shows its progress bar while this is true. */
  isBusy(): boolean {
    return this.isLoading();
  }

  private readonly model = signal<AddSubsystemModel>({
    name: '',
    subnqn: '',
    namespaces: [],
    allowAnyHost: true,
    allowedHosts: [],
    ports: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
  });

  protected readonly helptext = helptextNvmeOf;

  // Drives the stepper's "finished step" pencil icon.
  protected readonly whatToShareCompleted = computed(() => this.form.name().valid());

  protected onSubmit(): void {
    this.isLoading.set(true);

    this.createSubsystem().pipe(
      switchMap((subsystem) => {
        return this.createRelatedEntities(subsystem).pipe(
          map((relatedErrors) => ({ subsystem, relatedErrors })),
        );
      }),
      tap(() => this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.NvmeOf }))),
      finalize(() => this.isLoading.set(false)),
      this.errorHandler.withErrorHandler(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(({ subsystem, relatedErrors }) => {
      if (subsystem && relatedErrors?.length > 0) {
        this.dialogService.subsystemPartiallyCreated({
          subsystem,
          relatedErrors,
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe();
      }

      this.snackbar.success(this.translate.instant('New subsystem added'));
      this.closed.emit(subsystem);
    });
  }

  private createRelatedEntities(subsystem: NvmeOfSubsystem): Observable<string[]> {
    const errors: string[] = [];

    const withErrorHandling = (source$: Observable<unknown>, label: string): Observable<unknown> => {
      return source$.pipe(
        catchError((err: unknown) => {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(this.translate.instant('{label} Error: {error}', { label, error: message }));
          return of(null);
        }),
      );
    };

    const values = this.model();
    const operations: Observable<unknown>[] = [
      withErrorHandling(this.nvmeOfService.associatePorts(subsystem, values.ports), this.translate.instant('Ports')),
    ];

    if (!values.allowAnyHost) {
      operations.push(
        withErrorHandling(this.nvmeOfService.associateHosts(subsystem, values.allowedHosts), this.translate.instant('Hosts')),
      );
    }

    if (values.namespaces.length) {
      const namespaceOps = this.createNamespaces(subsystem, values.namespaces)
        .map((ns$) => withErrorHandling(ns$, 'Namespaces'));
      operations.push(...namespaceOps);
    }

    return forkJoin(operations).pipe(
      map(() => errors),
    );
  }

  private createSubsystem(): Observable<NvmeOfSubsystem> {
    const values = this.model();
    const payload = {
      name: values.name,
      subnqn: values.subnqn || null,
      allow_any_host: values.allowAnyHost,
    };

    return this.api.call('nvmet.subsys.create', [payload]).pipe(map(toNvmeOfSubsystem));
  }

  private createNamespaces(subsystem: NvmeOfSubsystem, namespaces: NamespaceChanges[]): Observable<unknown>[] {
    return namespaces.map((namespace) => {
      const payload: CreateNvmeOfNamespace = {
        subsys_id: subsystem.id,
        device_type: namespace.device_type,
        filesize: namespace.filesize,
        device_path: namespace.device_path,
      };
      return this.api.call('nvmet.namespace.create', [payload]);
    });
  }
}
