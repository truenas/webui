import {
  ChangeDetectionStrategy, Component, computed, input,
} from '@angular/core';
import {
  FieldTree, hidden, max, min, pattern, required, SchemaPath, SchemaPathTree,
} from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { ActiveDirectorySchemaMode, IdmapBackend } from 'app/enums/directory-services.enum';
import { helptextIdmap } from 'app/helptext/directory-service/idmap';
import { helptextLdap } from 'app/helptext/directory-service/ldap';
import { domainIdmapTypeOptions } from 'app/interfaces/active-directory-config.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import {
  IdmapDomainModel, IdmapModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

/** A NetBIOS-style short domain name, as middleware checks it. */
const idmapNamePattern = /^(?![0-9]*$)[a-zA-Z0-9._\-!@#$%^&()'{}~]{1,15}$/;
const idmapRangeMin = 1000;
const idmapRangeMax = 2147000000;

/**
 * Rules for one IDMAP domain, the primary one or a trusted domain row. The fields of the other backends are
 * hidden, so they neither validate nor block a save. With `strict`, the primary domain also checks the name's
 * shape and the range bounds.
 */
export function idmapDomainSchema(path: SchemaPathTree<IdmapDomainModel>, options: { strict?: boolean } = {}): void {
  const backendFields: [IdmapBackend[], SchemaPath<unknown>[]][] = [
    [[IdmapBackend.Ad], [path.schema_mode, path.unix_primary_group, path.unix_nss_info]],
    [
      [IdmapBackend.Ldap, IdmapBackend.Rfc2307],
      [path.ldap_url, path.ldap_user_dn, path.ldap_user_dn_password, path.validate_certificates],
    ],
    [[IdmapBackend.Ldap], [path.ldap_base_dn, path.readonly]],
    [[IdmapBackend.Rfc2307], [path.bind_path_user, path.bind_path_group, path.user_cn, path.ldap_realm]],
    [[IdmapBackend.Rid], [path.sssd_compat]],
  ];
  backendFields.forEach(([backends, fields]) => {
    fields.forEach((field) => {
      hidden(field, { when: ({ valueOf }) => !backends.includes(valueOf(path.idmap_backend)) });
    });
  });

  required(path.idmap_backend);
  required(path.name);
  required(path.range_low);
  required(path.range_high);
  required(path.schema_mode);
  required(path.ldap_url);
  required(path.ldap_user_dn);
  required(path.ldap_user_dn_password);
  required(path.ldap_base_dn);
  required(path.bind_path_user);
  required(path.bind_path_group);

  if (options.strict) {
    pattern(path.name, idmapNamePattern);
    min(path.range_low, idmapRangeMin);
    max(path.range_low, idmapRangeMax);
    min(path.range_high, idmapRangeMin);
    max(path.range_high, idmapRangeMax);
  }
}

/** Rules for the IDMAP group. Nothing below the checkbox counts while the server defaults are used. */
export function idmapSchema(path: SchemaPathTree<IdmapModel>): void {
  hidden(path.builtin, { when: ({ valueOf }) => valueOf(path.use_default_idmap) });
  hidden(path.idmap_domain, { when: ({ valueOf }) => valueOf(path.use_default_idmap) });

  pattern(path.builtin.name, idmapNamePattern);
  required(path.builtin.range_low);
  required(path.builtin.range_high);
  idmapDomainSchema(path.idmap_domain, { strict: true });
}

@Component({
  selector: 'ix-idmap-config',
  templateUrl: './idmap-config.component.html',
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdmapConfigComponent {
  /** The IDMAP group of the Active Directory configuration; its rules are {@link idmapSchema}. */
  readonly form = input.required<FieldTree<IdmapModel>>();

  protected readonly helptext = helptextIdmap.idmap;
  protected readonly helptextLdap = helptextLdap;

  protected readonly useDefaultIdmap = computed(() => this.form().use_default_idmap().value());
  protected readonly idmapType = computed(() => this.form().idmap_domain.idmap_backend().value());

  protected readonly IdmapBackend = IdmapBackend;
  protected readonly InputType = InputType;

  protected readonly domainIdmapTypeOptions = domainIdmapTypeOptions;
  protected readonly schemaModeOptions = [
    { label: ActiveDirectorySchemaMode.Rfc2307, value: ActiveDirectorySchemaMode.Rfc2307 },
    { label: ActiveDirectorySchemaMode.Sfu, value: ActiveDirectorySchemaMode.Sfu },
    { label: ActiveDirectorySchemaMode.Sfu20, value: ActiveDirectorySchemaMode.Sfu20 },
  ];
}
