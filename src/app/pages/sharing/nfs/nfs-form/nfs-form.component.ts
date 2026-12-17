import {
  ChangeDetectionStrategy, Component, OnInit, inject, input, signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  applyEach, form, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import {
  Observable, catchError, filter, map, of, switchMap,
} from 'rxjs';
import { DatasetPreset } from 'app/enums/dataset.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { NfsProtocol } from 'app/enums/nfs-protocol.enum';
import { NfsSecurityProvider } from 'app/enums/nfs-security-provider.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { helptextSharingNfs } from 'app/helptext/sharing';
import { NfsShare } from 'app/interfaces/nfs-share.interface';
import { IxIpInputWithNetmaskComponent } from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { CreateDatasetActionPipe, ExplorerDatasetProperties } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import {
  advancedModeFooterAction, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { translateOptions } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { validateNotRootDataset } from 'app/pages/sharing/utils/root-datasets-validator';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { PathConflictOptions, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { ServicesState } from 'app/store/services/services.reducer';

/** Edit/default data supplied by the panel host (via `nfsShareData` input). */
export interface NfsFormData {
  existingNfsShare?: NfsShare;
  defaultNfsShare?: NfsShare;
}

/**
 * The form's value. Networks and hosts are rows of objects, not strings, so a removed row takes its
 * touched state and errors with it; {@link NfsFormComponent.handleSubmit} flattens them back.
 */
interface NfsFormModel {
  path: string;
  comment: string;
  enabled: boolean;
  expose_snapshots: boolean;
  ro: boolean;
  maproot_user: string;
  maproot_group: string;
  mapall_user: string;
  mapall_group: string;
  security: NfsSecurityProvider[];
  networks: { network: string }[];
  hosts: { host: string }[];
}

/** The model with its rows flattened back to the strings `sharing.nfs.create` / `update` take. */
type NfsSharePayload = Omit<NfsFormModel, 'networks' | 'hosts' | 'expose_snapshots'> & {
  networks: string[];
  hosts: string[];
  expose_snapshots?: boolean;
};

const defaultModel: NfsFormModel = {
  path: '',
  comment: '',
  enabled: true,
  expose_snapshots: false,
  ro: false,
  maproot_user: '',
  maproot_group: '',
  mapall_user: '',
  mapall_group: '',
  security: [],
  networks: [],
  hosts: [],
};

@Component({
  selector: 'ix-nfs-form',
  templateUrl: './nfs-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormListComponent,
    TnFormListItemComponent,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    IxIpInputWithNetmaskComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class NfsFormComponent extends IxFormHostForm<boolean, NfsFormModel> implements OnInit {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private entitlements = inject(EntitlementsService);
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);
  private datasetService = inject(DatasetService);
  private errorHandler = inject(ErrorHandlerService);
  private store$ = inject<Store<ServicesState>>(Store);
  private serverErrors = inject(SignalFormErrors);

  /** Edit/default data supplied by the `<tn-side-panel>` host. */
  readonly nfsShareData = input<NfsFormData | undefined>(undefined);

  existingNfsShare: NfsShare | undefined;
  defaultNfsShare: NfsShare | undefined;

  protected isAdvancedMode = signal(false);
  createDatasetProps: ExplorerDatasetProperties = {
    share_type: DatasetPreset.Multiprotocol,
  };

  private readonly model = signal<NfsFormModel>({ ...defaultModel });

  readonly form = form(this.model, (path) => {
    required(path.path);
    // An edited share may keep the root dataset it already points at.
    validateNotRootDataset(path.path, () => (this.existingNfsShare ? [this.existingNfsShare.path] : []));
    validatePrincipalExists(path.maproot_user, { kind: 'user', editedOnly: true });
    validatePrincipalExists(path.maproot_group, { kind: 'group', editedOnly: true });
    validatePrincipalExists(path.mapall_user, { kind: 'user', editedOnly: true });
    validatePrincipalExists(path.mapall_group, { kind: 'group', editedOnly: true });
    applyEach(path.networks, (row) => {
      required(row.network);
      validateIpAddress(row.network, { cidr: true });
    });
    applyEach(path.hosts, (row) => required(row.host));
    this.serverErrors.apply(path);
  });

  get isNew(): boolean {
    return !this.existingNfsShare;
  }

  readonly requiredRoles = [Role.SharingNfsWrite, Role.SharingWrite];

  /** The Advanced/Basic toggle rendered in the `<tn-side-panel>` footer (before Save). */
  private readonly advancedToggle = advancedModeFooterAction(this.isAdvancedMode);

  get footerActions(): SidePanelFooterAction[] {
    return this.advancedToggle();
  }

  readonly helptext = helptextSharingNfs;
  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });
  readonly hasNfsSnapshots = this.entitlements.entitled(EntitlementFeature.NfsSnapshot);

  /** The Security select only applies when the NFS service has protocol v4 enabled. */
  protected readonly hasNfsSecurityField = toSignal(
    this.api.call('nfs.config').pipe(
      map((config) => !!config.protocols?.includes(NfsProtocol.V4)),
      catchError((error: unknown) => {
        this.errorHandler.handleError(error);
        return of(false);
      }),
    ),
    { initialValue: false },
  );

  readonly securityOptions = translateOptions(this.translate, [
    { label: 'SYS', value: NfsSecurityProvider.Sys },
    { label: 'KRB5', value: NfsSecurityProvider.Krb5 },
    { label: 'KRB5I', value: NfsSecurityProvider.Krb5i },
    { label: 'KRB5P', value: NfsSecurityProvider.Krb5p },
  ]);

  /** `patchValue` of the share over the form, as the Reactive form did for defaults and for an edit. */
  private patchFromShare(share: NfsShare): void {
    const { networks, hosts, ...rest } = toFormModel(share);
    this.model.update((model) => ({
      ...patchModelValue(model, rest),
      ...(networks ? { networks: networks.map((network) => ({ network })) } : {}),
      ...(hosts ? { hosts: hosts.map((host) => ({ host })) } : {}),
    }));
  }

  ngOnInit(): void {
    // Edit/default data arrives via the `nfsShareData` input from the side-panel host.
    const data = this.nfsShareData();
    this.existingNfsShare = data?.existingNfsShare;
    this.defaultNfsShare = data?.defaultNfsShare;

    if (this.defaultNfsShare) {
      this.patchFromShare(this.defaultNfsShare);
    }

    if (this.existingNfsShare) {
      this.patchFromShare(this.existingNfsShare);
    }
  }

  protected addNetworkControl(): void {
    this.model.update((model) => ({ ...model, networks: [...model.networks, { network: '' }] }));
  }

  protected removeNetworkControl(index: number): void {
    this.model.update((model) => ({ ...model, networks: model.networks.filter((_, i) => i !== index) }));
  }

  protected addHostControl(): void {
    this.model.update((model) => ({ ...model, hosts: [...model.hosts, { host: '' }] }));
  }

  protected removeHostControl(index: number): void {
    this.model.update((model) => ({ ...model, hosts: model.hosts.filter((_, i) => i !== index) }));
  }

  protected handleSubmit = (): SubmitResult => {
    // No field in this form is ever hidden or disabled, so the whole model is the payload, as
    // `getRawValue()` was: Security is sent even while the NFS service has no v4 to show it for.
    const { networks, hosts, ...values } = this.model();
    const nfsShare: NfsSharePayload = {
      ...values,
      networks: networks.map((row) => row.network),
      hosts: hosts.map((row) => row.host),
    };

    if (!this.hasNfsSnapshots()) {
      delete nfsShare.expose_snapshots;
    }

    const saveShare$ = (options: PathConflictOptions): Observable<unknown> => (this.existingNfsShare
      ? this.api.call('sharing.nfs.update', [this.existingNfsShare.id, nfsShare, options])
      : this.api.call('sharing.nfs.create', [nfsShare, options]));
    // Only an enabled share is a consumer of its path.
    const options$ = this.pathConflicts.confirmConflictsWhen(
      Boolean(nfsShare.enabled),
      () => this.api.call('sharing.nfs.path_compatibility_checks', [[nfsShare.path]]),
    );
    const apiCall$ = options$.pipe(switchMap((options) => saveShare$(options)));

    // The root-level dataset warning prompts confirmation before the create/update fires;
    // a cancel completes the chain without emitting, so the wrapper just resets its loading state.
    const request$ = this.datasetService.rootLevelDatasetWarning(
      nfsShare.path,
      this.translate.instant(helptextSharingNfs.rootLevelWarning),
      !this.form.path().dirty(),
    ).pipe(
      filter(Boolean),
      switchMap(() => apiCall$),
    );

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('NFS share created')
        : this.translate.instant('NFS share updated'),
      onSuccess: () => {
        this.store$.dispatch(checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }));
      },
    };
  };
}
