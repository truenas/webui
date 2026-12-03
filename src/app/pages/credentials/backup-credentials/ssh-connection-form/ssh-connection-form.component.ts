import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, input, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnButtonComponent,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import {
  Observable, of, throwError,
} from 'rxjs';
import {
  catchError, map, switchMap,
} from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { SshConnectionsSetupMethod } from 'app/enums/ssh-connections-setup-method.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { idNameArrayToOptions } from 'app/helpers/operators/options.operators';
import { helptextSshConnections } from 'app/helptext/system/ssh-connections';
import {
  KeychainCredential,
  KeychainCredentialUpdate,
  KeychainSshCredentials,
} from 'app/interfaces/keychain-credential.interface';
import { Option } from 'app/interfaces/option.interface';
import {
  SshConnectionManualSetup,
  SshConnectionSemiAutomaticSetup,
  SshConnectionSetup,
  SshConnectionSetupPrivateKey,
} from 'app/interfaces/ssh-connection-setup.interface';
import { SshCredentials } from 'app/interfaces/ssh-credentials.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { LoaderService } from 'app/modules/loader/loader.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { KeychainCredentialService } from 'app/services/keychain-credential.service';

const generateNewKeyValue = 'GENERATE_NEW_KEY';
const sslCertificationError = 'ESSLCERTVERIFICATIONERROR';

interface SshConnectionFormModel {
  connection_name: string;
  setup_method: SshConnectionsSetupMethod;
  host: string;
  port: number | null;
  remote_host_key: string;
  url: string;
  username: string;
  admin_username: string;
  password: string;
  sudo: boolean;
  otp_token: string;
  private_key: number | typeof generateNewKeyValue | null;
  connect_timeout: number | null;
}

@Component({
  selector: 'ix-ssh-connection-form',
  templateUrl: './ssh-connection-form.component.html',
  styleUrls: ['./ssh-connection-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class SshConnectionFormComponent
  extends IxFormHostForm<KeychainCredential | null, SshConnectionFormModel>
  implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private keychainCredentialService = inject(KeychainCredentialService);
  private loader = inject(LoaderService);
  formatter = inject(IxFormatterService);
  private dialogService = inject(DialogService);
  private destroyRef = inject(DestroyRef);

  readonly requiredRoles = [Role.KeychainCredentialWrite];
  protected readonly InputType = InputType;

  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly editConnection = input<KeychainSshCredentials | undefined>(undefined);

  private readonly model = signal<SshConnectionFormModel>({
    connection_name: '',
    setup_method: SshConnectionsSetupMethod.SemiAutomatic,
    host: '',
    port: 22,
    remote_host_key: '',
    url: '',
    username: 'root',
    admin_username: 'root',
    password: '',
    sudo: false,
    otp_token: '',
    private_key: generateNewKeyValue,
    connect_timeout: 10,
  });

  protected readonly isManualSetup = computed(() => this.model().setup_method === SshConnectionsSetupMethod.Manual);
  protected readonly isNotRootUsername = computed(() => this.model().username !== 'root');

  /**
   * Each setup method hides the fields of the other one, so a required field the user cannot see never
   * blocks Save. Payloads are built per method below, so hiding does not change what is sent.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.connection_name);

    hidden(path.host, { when: () => !this.isManualSetup() });
    required(path.host);
    hidden(path.port, { when: () => !this.isManualSetup() });
    required(path.port);
    hidden(path.remote_host_key, { when: () => !this.isManualSetup() });

    hidden(path.url, { when: () => this.isManualSetup() });
    required(path.url);
    hidden(path.admin_username, { when: () => this.isManualSetup() });
    hidden(path.password, { when: () => this.isManualSetup() });
    required(path.password);
    hidden(path.otp_token, { when: () => this.isManualSetup() });
    hidden(path.sudo, { when: () => this.isManualSetup() || !this.isNotRootUsername() });

    required(path.username);
    required(path.private_key);
    this.serverErrors.apply(path);
  });

  get isNew(): boolean {
    return !this.existingConnection;
  }

  readonly setupMethods$ = of([
    {
      label: this.translate.instant('Manual'),
      value: SshConnectionsSetupMethod.Manual,
    }, {
      label: this.translate.instant('Semi-automatic (TrueNAS only)'),
      value: SshConnectionsSetupMethod.SemiAutomatic,
    },
  ]);

  readonly privateKeys$ = this.keychainCredentialService.getSshKeys().pipe(
    idNameArrayToOptions(),
    // Typed as Option[] (value: string | number | null) so the synchronous `tn-select`
    // accepts both the numeric key ids and the string "Generate New" sentinel.
    map((keyOptions): Option[] => {
      if (!this.isNew) {
        return keyOptions;
      }

      return [
        {
          label: this.translate.instant('Generate New'),
          value: generateNewKeyValue,
        },
        ...keyOptions,
      ];
    }),
  );

  readonly helptext = helptextSshConnections;

  private existingConnection: KeychainSshCredentials | undefined;

  ngOnInit(): void {
    this.existingConnection = this.editConnection();
    if (this.existingConnection) {
      this.setConnectionForEdit();
    }
  }

  protected readonly isManualAuthFormValid = computed(() => {
    return this.form.host().valid() && this.form.private_key().valid() && this.form.username().valid();
  });

  setConnectionForEdit(): void {
    this.model.set(patchModelValue(this.model(), toFormModel({
      ...this.existingConnection.attributes,
      connection_name: this.existingConnection.name,
      setup_method: SshConnectionsSetupMethod.Manual,
    })));
    this.form().reset();
  }

  onDiscoverRemoteHostKeyPressed(): void {
    const { host, port, connect_timeout: connectTimeout } = this.model();
    const requestParams = { host, port, connect_timeout: connectTimeout };

    this.api.call('keychaincredential.remote_ssh_host_key_scan', [requestParams])
      .pipe(this.loader.withLoader(), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (remoteHostKey) => {
          this.model.update((model) => ({ ...model, remote_host_key: remoteHostKey }));
        },
        error: (error: unknown) => {
          this.serverErrors.handleValidationErrors(error);
        },
      });
  }

  protected handleSubmit = (): SubmitResult<KeychainCredential | null, KeychainCredential> => ({
    request$: this.isNew ? this.prepareSetupRequest() : this.prepareUpdateRequest(),
    successMessage: this.translate.instant('SSH Connection saved'),
    // Richer payload than the default boolean — hand back the created/updated credential so
    // `ix-ssh-credentials-select` can auto-select it.
    closeWith: (newCredential) => newCredential,
  });

  private prepareSetupRequest(): Observable<KeychainCredential> {
    const values = this.model();

    const privateKey: SshConnectionSetupPrivateKey = values.private_key === generateNewKeyValue
      ? { generate_key: true, name: `${values.connection_name} Key` }
      : { generate_key: false, existing_key_id: values.private_key };

    const params: SshConnectionSetup = values.setup_method === SshConnectionsSetupMethod.Manual
      ? this.prepareManualSetup(privateKey)
      : this.prepareSemiAutomaticSetup(privateKey);

    return this.keychainCredentialService.addSshConnection(params).pipe(
      catchError((error: unknown) => {
        const apiError = extractApiErrorDetails(error);
        if (apiError?.errname?.includes(sslCertificationError) || apiError?.reason?.includes(sslCertificationError)) {
          return this.errorHandler.showErrorModal(error).pipe(
            switchMap(() => {
              return this.dialogService.confirm({
                title: this.translate.instant('Confirm'),
                message: this.translate.instant('Would you like to ignore this error and try again?'),
              });
            }),
            switchMap((retry) => {
              if (retry && 'semi_automatic_setup' in params) {
                params.semi_automatic_setup.verify_ssl = false;
                return this.keychainCredentialService.addSshConnection(params);
              }
              return throwError(() => error);
            }),
          );
        }
        return throwError(() => error);
      }),
    );
  }

  private prepareManualSetup(privateKey: SshConnectionSetupPrivateKey): SshConnectionManualSetup {
    const values = this.model();
    return {
      setup_type: SshConnectionsSetupMethod.Manual,
      connection_name: values.connection_name,
      private_key: privateKey,
      manual_setup: {
        host: values.host,
        port: values.port,
        username: values.username,
        remote_host_key: values.remote_host_key,
        connect_timeout: values.connect_timeout,
      } as SshCredentials,
    };
  }

  private prepareSemiAutomaticSetup(privateKey: SshConnectionSetupPrivateKey): SshConnectionSemiAutomaticSetup {
    const values = this.model();
    return {
      setup_type: SshConnectionsSetupMethod.SemiAutomatic,
      connection_name: values.connection_name,
      private_key: privateKey,
      semi_automatic_setup: {
        // tn-input has no `[parse]`; normalize the bare URL (prepend protocol) at submit,
        // matching the legacy input control's `stringAsUrlParsing` behavior. Safe to defer to submit:
        // the `url` control only validates presence (conditional `Validators.required`), so the
        // normalized value never feeds a format validator.
        url: this.formatter.stringAsUrlParsing(values.url),
        admin_username: values.admin_username,
        password: values.password,
        username: values.username,
        otp_token: values.otp_token,
        connect_timeout: values.connect_timeout,
        sudo: values.sudo,
      },
    };
  }

  private prepareUpdateRequest(): Observable<KeychainCredential> {
    const values = this.model();
    const params: KeychainCredentialUpdate = {
      name: values.connection_name,
      attributes: {
        host: values.host,
        port: values.port,
        username: values.username,
        private_key: values.private_key,
        remote_host_key: values.remote_host_key,
        connect_timeout: values.connect_timeout,
      } as SshCredentials,
    };

    return this.api.call('keychaincredential.update', [this.existingConnection.id, params]).pipe(
      // The entry type is the union of both credential kinds; this form only ever updates a connection.
      map((credential) => credential as KeychainSshCredentials),
    );
  }
}
