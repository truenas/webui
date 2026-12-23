import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, input, inject,
} from '@angular/core';
import {
  FieldTree, required, SchemaPath, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { map, Observable } from 'rxjs';
import { DirectoryServiceCredentialType, DirectoryServiceType } from 'app/enums/directory-services.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { helptextCredentials } from 'app/helptext/directory-service/credentials';
import {
  adAndIpaSupportedCredentialTypes,
  DirectoryServiceCredential,
  ldapSupportedCredentialTypes,
} from 'app/interfaces/directoryservice-credentials.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { ApiService } from 'app/modules/websocket/api.service';
import { CredentialModel } from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

/** Rules for the credential group: the fields of the chosen credential type are required. */
export function credentialSchema(path: SchemaPathTree<CredentialModel>): void {
  const fieldsByType: [DirectoryServiceCredentialType, SchemaPath<string | null>[]][] = [
    [DirectoryServiceCredentialType.KerberosPrincipal, [path.principal]],
    [DirectoryServiceCredentialType.KerberosUser, [path.username, path.password]],
    [DirectoryServiceCredentialType.LdapPlain, [path.binddn, path.bindpw]],
    [DirectoryServiceCredentialType.LdapMtls, [path.client_certificate]],
  ];

  required(path.credential_type);
  fieldsByType.forEach(([type, fields]) => {
    fields.forEach((field) => required(field, { when: ({ valueOf }) => valueOf(path.credential_type) === type }));
  });
}

/** The `credential` of the `directoryservices.update` payload: the chosen type and its own fields. */
export function credentialPayload(credential: CredentialModel): DirectoryServiceCredential | null {
  switch (credential.credential_type) {
    case DirectoryServiceCredentialType.KerberosUser:
      return {
        credential_type: DirectoryServiceCredentialType.KerberosUser,
        username: credential.username,
        password: credential.password,
      };
    case DirectoryServiceCredentialType.KerberosPrincipal:
      return {
        credential_type: DirectoryServiceCredentialType.KerberosPrincipal,
        principal: credential.principal,
      };
    case DirectoryServiceCredentialType.LdapPlain:
      return {
        credential_type: DirectoryServiceCredentialType.LdapPlain,
        binddn: credential.binddn,
        bindpw: credential.bindpw,
      };
    case DirectoryServiceCredentialType.LdapAnonymous:
      return { credential_type: DirectoryServiceCredentialType.LdapAnonymous };
    case DirectoryServiceCredentialType.LdapMtls:
      return {
        credential_type: DirectoryServiceCredentialType.LdapMtls,
        client_certificate: credential.client_certificate,
      };
    default:
      return null;
  }
}

@Component({
  selector: 'ix-credential-config',
  templateUrl: './credential-config.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TranslateModule,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
  ],
})
export class CredentialConfigComponent {
  private api = inject(ApiService);

  /** The credential group of the directory services form; its rules are {@link credentialSchema}. */
  readonly form = input.required<FieldTree<CredentialModel>>();
  readonly serviceType = input.required<DirectoryServiceType | null>();

  protected readonly helptext = helptextCredentials;
  protected readonly InputType = InputType;
  protected readonly DirectoryServicesCredentialType = DirectoryServiceCredentialType;

  protected readonly credentialType = computed(() => this.form().credential_type().value());

  protected readonly credentialTypeOptions = computed<Option[]>(() => {
    return this.serviceType() === DirectoryServiceType.Ldap
      ? ldapSupportedCredentialTypes
      : adAndIpaSupportedCredentialTypes;
  });

  protected readonly clientCertsOptions$ = this.api.call('directoryservices.certificate_choices').pipe(
    choicesToOptions(),
  );

  protected readonly kerberosPrincipals$: Observable<Option[]> = this.api.callUndeclared(
    'kerberos.keytab.kerberos_principal_choices',
  ).pipe(
    map((choices) => choices.map((choice) => ({ label: choice, value: choice } as Option))),
  );
}
