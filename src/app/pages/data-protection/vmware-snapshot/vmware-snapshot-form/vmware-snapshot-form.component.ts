import {
  ChangeDetectionStrategy, Component, OnInit, inject, DestroyRef, Injector, computed, input, output, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { Observable, of } from 'rxjs';
import { filter, skip, switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { helptextVmwareSnapshot } from 'app/helptext/storage/vmware-snapshot/vmware-snapshot';
import { Option } from 'app/interfaces/option.interface';
import {
  MatchDatastoresWithDatasets, VmwareDatastore, VmwareFilesystem, VmwareSnapshot,
} from 'app/interfaces/vmware.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface VmwareSnapshotFormModel {
  hostname: string;
  username: string;
  password: string;
  filesystem: string;
  datastore: string;
}

const defaultModel: VmwareSnapshotFormModel = {
  hostname: '',
  username: '',
  password: '',
  filesystem: '',
  datastore: '',
};

@Component({
  selector: 'ix-vmware-snapshot-form',
  templateUrl: './vmware-snapshot-form.component.html',
  styleUrls: ['./vmware-snapshot-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnButtonComponent,
    RequiresRolesDirective,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class VmwareSnapshotFormComponent implements OnInit {
  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  protected dialogService = inject(DialogService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);
  private serverErrors = inject(SignalFormErrors);
  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly snapshotToEdit = input<VmwareSnapshot | undefined>(undefined);

  // This form hosts `<ix-form>` directly and forwards its submit()/canSubmit()/isBusy()/closed, so it
  // follows the ix-form dual-host recipe rather than extending `SidePanelForm` (whose `submit()` drives a
  // subclass-owned form group + `canSubmit` signal — incompatible with delegating to the inner ix-form).
  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (forwarded from `<ix-form>`). */
  readonly closed = output<boolean>();

  /** The inner `<ix-form>`, used to expose the host-facing dual-host surface. */
  private readonly ixForm = viewChild(IxFormComponent);

  readonly requiredRoles = [Role.SnapshotTaskWrite];
  protected readonly InputType = InputType;

  get isNew(): boolean {
    return !this.editingSnapshot;
  }

  private readonly model = signal<VmwareSnapshotFormModel>({ ...defaultModel });

  protected readonly form = form(this.model, (path) => {
    required(path.hostname);
    required(path.username);
    required(path.password);
    required(path.filesystem);
    required(path.datastore);
    this.serverErrors.apply(path);
  });

  protected readonly isLoading = signal(false);
  protected editingSnapshot: VmwareSnapshot | undefined;

  readonly labels = {
    hostname: helptextVmwareSnapshot.hostnameLabel,
    username: helptextVmwareSnapshot.usernameLabel,
    password: helptextVmwareSnapshot.passwordLabel,
    filesystem: helptextVmwareSnapshot.filesystemLabel,
    datastore: helptextVmwareSnapshot.datastoreLabel,
  };

  readonly tooltips = {
    hostname: helptextVmwareSnapshot.hostnameTooltip,
    username: helptextVmwareSnapshot.usernameTooltip,
    password: helptextVmwareSnapshot.passwordTooltip,
    filesystem: helptextVmwareSnapshot.filesystemTooltip,
    datastore: helptextVmwareSnapshot.datastoreTooltip,
  };

  private datastoreList: VmwareDatastore[];
  private filesystemList: VmwareFilesystem[];

  protected readonly filesystemOptions = signal<Option[]>([]);
  protected readonly datastoreOptions = signal<Option[]>([]);

  /** Host entry point (`<tn-side-panel>` footer Save) to trigger submission. */
  submit(): void {
    this.ixForm()?.submit();
  }

  /** Whether the form may be submitted right now; the `<tn-side-panel>` host reads this for its Save action. */
  canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  /** Whether the form is currently submitting; the host shows a progress bar while true. */
  isBusy(): boolean {
    return this.ixForm()?.isLoading() ?? false;
  }

  /** Host hook (`<tn-side-panel>` closeGuard) to confirm before discarding unsaved edits. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  ngOnInit(): void {
    this.editingSnapshot = this.snapshotToEdit();

    if (this.editingSnapshot) {
      this.model.set(patchModelValue({ ...defaultModel }, toFormModel(this.editingSnapshot)));
      this.onFetchDataStores();
    }

    this.selectFirstFilesystemOnDatastoreChange();
  }

  protected readonly disableFetchDatastores = computed(() => {
    const { hostname, username, password } = this.model();
    return !hostname || !username || !password;
  });

  /**
   * Picking a datastore picks its first filesystem. Started after the edited record is in the model, and
   * skipping the value it starts with, so loading a record never overrides the filesystem it was saved with.
   */
  private selectFirstFilesystemOnDatastoreChange(): void {
    toObservable(computed(() => this.model().datastore), { injector: this.injector }).pipe(
      skip(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      const fileSystemValue = this.datastoreList?.find((datastore) => datastore.name === value)?.filesystems[0];
      if (fileSystemValue) {
        this.form.filesystem().value.set(fileSystemValue);
      }
    });
  }

  onFetchDataStores(): void {
    const { hostname, username, password } = this.model();

    if (!hostname || !username || !password) {
      return;
    }

    this.isLoading.set(true);
    this.api.call('vmware.match_datastores_with_datasets', [{
      hostname,
      username,
      password,
    }]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (matches: MatchDatastoresWithDatasets) => {
        this.isLoading.set(false);
        this.filesystemList = matches.filesystems;
        this.datastoreList = matches.datastores;

        this.filesystemOptions.set(
          this.filesystemList.map((filesystem) => ({
            label: filesystem.name,
            value: filesystem.name,
          })),
        );

        this.datastoreOptions.set(
          this.datastoreList.map((datastore) => ({
            label: datastore.name,
            value: datastore.name,
          })),
        );
      },
      error: (error: unknown) => {
        this.isLoading.set(false);
        this.datastoreOptions.set([]);
        const apiError = extractApiErrorDetails(error);
        if (apiError?.reason?.includes('[ETIMEDOUT]')) {
          this.dialogService.error({
            title: helptextVmwareSnapshot.connectionErrorDialog.title,
            message: helptextVmwareSnapshot.connectionErrorDialog.message,
          });
        } else {
          this.errorHandler.showErrorModal(error);
        }
      },
    });
  }

  protected handleSubmit = (): SubmitResult => {
    const values = this.model();

    const datastoreObj = this.datastoreList.find((datastore) => datastore.name === values.datastore);
    const fileSystemObj = this.filesystemList.find((filesystem) => filesystem.name === values.filesystem);

    if (!datastoreObj || !fileSystemObj) {
      throw new Error('Datastore or filesystem not found');
    }

    // Confirm only when the chosen filesystem isn't the datastore's primary one.
    const confirm$ = datastoreObj.filesystems[0] !== values.filesystem
      ? this.dialogService.confirm({
          title: this.translate.instant('Are you sure?'),
          message: this.translate.instant(
            'The filesystem {filesystemName} is {filesystemDescription}, but datastore {datastoreName} is {datastoreDescription}. Is this correct?',
            {
              filesystemName: fileSystemObj.name,
              filesystemDescription: fileSystemObj.description || this.translate.instant('(No description)'),
              datastoreName: datastoreObj.name,
              datastoreDescription: datastoreObj.description || this.translate.instant('(No description)'),
            },
          ),
          hideCheckbox: true,
        })
      : of(true);

    const request$: Observable<unknown> = confirm$.pipe(
      filter(Boolean),
      switchMap(() => (this.editingSnapshot
        ? this.api.call('vmware.update', [this.editingSnapshot.id, values])
        : this.api.call('vmware.create', [values]))),
    );

    return {
      request$,
      successMessage: this.translate.instant('VM Snapshot saved'),
    };
  };
}
