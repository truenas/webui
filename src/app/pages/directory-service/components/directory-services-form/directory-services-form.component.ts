import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, input, OnInit, signal, inject,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  apply, form, hidden, max, min, required,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { finalize, skip } from 'rxjs/operators';
import { DirectoryServiceType } from 'app/enums/directory-services.enum';
import { Role } from 'app/enums/role.enum';
import { helptextDirectoryServices } from 'app/helptext/directory-service/directory-services';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import {
  DirectoryServicesUpdate,
  toDirectoryServicesUpdateArgs,
} from 'app/interfaces/directoryservices-update.interface';
import { IpaConfig } from 'app/interfaces/ipa-config.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import {
  SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  ActiveDirectoryConfigComponent, activeDirectoryPayload, activeDirectorySchema,
} from 'app/pages/directory-service/components/directory-services-form/active-directory-config/active-directory-config.component';
import {
  CredentialConfigComponent, credentialPayload, credentialSchema,
} from 'app/pages/directory-service/components/directory-services-form/credential-config/credential-config.component';
import {
  credentialTypeFor, DirectoryServicesFormModel, directoryServicesFormModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';
import {
  IpaConfigComponent, ipaPayload, ipaSchema,
} from 'app/pages/directory-service/components/directory-services-form/ipa-config/ipa-config.component';
import {
  LdapConfigComponent, ldapPayload, ldapSchema,
} from 'app/pages/directory-service/components/directory-services-form/ldap-config/ldap-config.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * Middleware names the fields of `credential` and `configuration` by their own keys. These have always been
 * shown under Configuration Type, which is where the reason for a refused join or bind is read; anything not
 * listed (`credential.credential_type`, a trusted domain's field) goes to the error modal.
 */
const fieldsMap: Record<string, string> = Object.fromEntries([
  'hostname', 'domain', 'use_default_domain', 'enable_trusted_domains', 'site', 'computer_account_ou',
  'username', 'password', 'principal',
  'server_urls', 'basedn', 'starttls', 'validate_certificates', 'schema',
  'ipa_server', 'ipa_domain',
].map((field) => [field, 'service_type']));

@Component({
  selector: 'ix-directory-services-form',
  templateUrl: './directory-services-form.component.html',
  styleUrls: ['./directory-services-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
    CredentialConfigComponent,
    ActiveDirectoryConfigComponent,
    LdapConfigComponent,
    IpaConfigComponent,
  ],
  providers: [SignalFormErrors],
})
export class DirectoryServicesFormComponent extends IxFormHostForm<boolean, DirectoryServicesFormModel>
  implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** Existing config to edit; supplied by the `<tn-side-panel>` host. */
  readonly existingConfig = input<DirectoryServicesConfig | undefined>(undefined);

  /** The "Clear Config" footer action's job — a separate write from the form's own save. */
  private readonly isClearingConfig = signal(false);

  readonly requiredRoles = [Role.DirectoryServiceWrite];
  protected readonly helptext = helptextDirectoryServices;
  protected readonly InputType = InputType;
  protected readonly DirectoryServiceType = DirectoryServiceType;

  private readonly model = signal<DirectoryServicesFormModel>(directoryServicesFormModel(null));

  /**
   * One model for the whole form. Each configuration section renders its group and exports the rules for it.
   * A service's group is only checked while that service is picked, and the credentials once any is.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.service_type);
    required(path.timeout);
    min(path.timeout, 5);
    max(path.timeout, 60);

    hidden(path.credentialConfig, { when: ({ valueOf }) => !valueOf(path.service_type) });
    hidden(path.activeDirectory, {
      when: ({ valueOf }) => valueOf(path.service_type) !== DirectoryServiceType.ActiveDirectory,
    });
    hidden(path.ldap, { when: ({ valueOf }) => valueOf(path.service_type) !== DirectoryServiceType.Ldap });
    hidden(path.ipa, { when: ({ valueOf }) => valueOf(path.service_type) !== DirectoryServiceType.Ipa });

    apply(path.credentialConfig, credentialSchema);
    apply(path.activeDirectory, activeDirectorySchema);
    apply(path.ldap, ldapSchema);
    apply(path.ipa, ipaSchema);

    this.serverErrors.apply(path);
  });

  private isRevertingServiceType = false;
  protected readonly serviceType = computed(() => this.form.service_type().value());

  protected readonly ipaConfig = computed(() => {
    const stored = this.existingConfig();
    return stored?.service_type === DirectoryServiceType.Ipa ? stored.configuration as IpaConfig : null;
  });

  protected readonly configurationTypeOptions: Option[] = [
    { label: 'Active Directory', value: DirectoryServiceType.ActiveDirectory },
    { label: 'LDAP', value: DirectoryServiceType.Ldap },
    { label: 'IPA', value: DirectoryServiceType.Ipa },
  ];

  /** Secondary footer action rendered by the side-panel host beside Save. */
  readonly footerActions: SidePanelFooterAction[] = [{
    label: T('Clear Config'),
    testId: 'clear-config',
    requiredRoles: this.requiredRoles,
    onClick: () => this.onClearConfig(),
  }];

  constructor() {
    super();
    // Reacts to a pick, not to the load: the stored type is in the model before this first emits.
    toObservable(this.serviceType).pipe(
      skip(1),
      takeUntilDestroyed(),
    ).subscribe((serviceType) => this.onServiceTypeChanged(serviceType));
  }

  override canSubmit(): boolean {
    return !this.isClearingConfig() && super.canSubmit();
  }

  /** Folds the "Clear Config" job into the panel's progress bar. */
  override isBusy(): boolean {
    return super.isBusy() || this.isClearingConfig();
  }

  ngOnInit(): void {
    // Data arrives from the side-panel host via the `existingConfig` input.
    this.model.set(directoryServicesFormModel(this.existingConfig()));
    this.form().reset();
  }

  private getServiceTypeDisplayName(serviceType: DirectoryServiceType): string {
    const label = this.configurationTypeOptions.find((option) => option.value === serviceType)?.label;
    return this.translate.instant(label || serviceType);
  }

  private onServiceTypeChanged(serviceType: DirectoryServiceType | null): void {
    // Putting back a refused type is not a change the user made, so it leaves the rest of the form alone.
    if (this.isRevertingServiceType) {
      this.isRevertingServiceType = false;
      return;
    }

    // Switching away from a service that is enabled would lose its configuration, so it is refused and undone.
    const stored = this.existingConfig();
    const storedServiceType = stored?.service_type;
    if (stored?.enable && storedServiceType && serviceType !== storedServiceType) {
      this.dialogService.info(
        this.translate.instant('Directory Service Type Change Not Allowed'),
        this.translate.instant('The directory service is currently enabled and configured as {currentType}. To change to {newType}, first uncheck "Enable Service", save the configuration, then you can change the service type.', {
          currentType: this.getServiceTypeDisplayName(storedServiceType),
          newType: this.getServiceTypeDisplayName(serviceType),
        }),
      ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.isRevertingServiceType = true;
        this.form.service_type().value.set(storedServiceType);
      });
      return;
    }

    // A credential type the new service does not offer gives way to that service's default.
    const credentialType = this.form.credentialConfig.credential_type();
    credentialType.value.set(credentialTypeFor(serviceType, credentialType.value()));

    // Picking a configuration type turns the service on.
    if (serviceType) {
      this.form.enable().value.set(true);
    }
  }

  protected handleSubmit = (): SubmitResult => ({
    request$: this.dialogService.jobDialog(
      this.api.job('directoryservices.update', [toDirectoryServicesUpdateArgs(this.buildPayload())]),
      { title: this.translate.instant('Updating Directory Services Configuration') },
    ).afterClosed(),
    successMessage: this.translate.instant('Directory services configuration updated.'),
    onError: (error) => {
      this.serverErrors.handleValidationErrors(error, fieldsMap);
      return true;
    },
  });

  protected onClearConfig(): void {
    this.dialogService.confirm({
      title: this.translate.instant('Clear Directory Services Configuration'),
      message: this.translate.instant('Directory service will be disabled and all settings will be lost. Are you sure you want to continue?'),
      buttonText: this.translate.instant('Clear'),
    }).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((confirmed) => {
      if (!confirmed) {
        return;
      }

      this.isClearingConfig.set(true);
      this.dialogService.jobDialog(
        this.api.job('directoryservices.update', [{ enable: false, service_type: null }]),
        { title: this.translate.instant('Clearing Directory Services Configuration') },
      )
        .afterClosed()
        .pipe(
          finalize(() => this.isClearingConfig.set(false)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: () => {
            this.closed.emit(true);
          },
          error: (error: unknown) => {
            this.errorHandler.showErrorModal(error);
          },
        });
    });
  }

  /** The `directoryservices.update` payload: the picked service's configuration and the credentials for it. */
  private buildPayload(): DirectoryServicesUpdate {
    const model = this.model();
    const payload: Partial<DirectoryServicesUpdate> = {
      service_type: model.service_type,
      enable: model.enable,
      enable_account_cache: model.enable_account_cache,
      enable_dns_updates: model.enable_dns_updates,
      timeout: model.timeout ?? 60,
      force: false,
      credential: model.service_type ? credentialPayload(model.credentialConfig) : null,
      configuration: null,
    };

    if (model.kerberos_realm) {
      payload.kerberos_realm = model.kerberos_realm;
    }

    switch (model.service_type) {
      case DirectoryServiceType.ActiveDirectory:
        payload.configuration = activeDirectoryPayload(model.activeDirectory);
        break;
      case DirectoryServiceType.Ldap:
        payload.configuration = ldapPayload(model.ldap);
        break;
      case DirectoryServiceType.Ipa:
        payload.configuration = ipaPayload(model.ipa);
        break;
    }

    return payload as DirectoryServicesUpdate;
  }
}
