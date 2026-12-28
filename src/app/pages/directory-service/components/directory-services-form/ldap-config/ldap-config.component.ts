import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { FieldTree, required, SchemaPathTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent,
  TnChipInputComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { LdapSchema } from 'app/enums/directory-services.enum';
import { helptextLdap } from 'app/helptext/directory-service/ldap';
import { LdapConfig } from 'app/interfaces/ldap-config.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { LdapModel } from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';

/** Rules for the LDAP group. */
export function ldapSchema(path: SchemaPathTree<LdapModel>): void {
  requiredList(path.server_urls);
  required(path.basedn);
  required(path.schema);
}

/**
 * The LDAP `configuration` of the `directoryservices.update` payload. Search bases, attribute maps and
 * auxiliary parameters are left out while their standard box is ticked, so middleware uses its own.
 */
export function ldapPayload(model: LdapModel): LdapConfig {
  const config: Partial<LdapConfig> = {
    server_urls: model.server_urls,
    basedn: model.basedn,
    starttls: model.starttls,
    validate_certificates: model.validate_certificates,
    schema: model.schema,
  };

  if (!model.use_standard_search_bases) {
    config.search_bases = {
      base_user: model.search_bases.base_user || null,
      base_group: model.search_bases.base_group || null,
      base_netgroup: model.search_bases.base_netgroup,
    };
  }

  if (!model.use_standard_attribute_maps) {
    config.attribute_maps = model.attribute_maps;
  }

  if (!model.use_standard_auxiliary_parameters && model.auxiliary_parameters) {
    config.auxiliary_parameters = model.auxiliary_parameters;
  }

  return config as LdapConfig;
}

@Component({
  selector: 'ix-ldap-config',
  templateUrl: './ldap-config.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    TranslateModule,
  ],
})
export class LdapConfigComponent {
  /** The LDAP group of the directory services form; its rules are {@link ldapSchema}. */
  readonly form = input.required<FieldTree<LdapModel>>();

  protected readonly helptext = helptextLdap;

  protected readonly useStandardSearchBases = computed(() => this.form().use_standard_search_bases().value());
  protected readonly useStandardAttributeMaps = computed(() => this.form().use_standard_attribute_maps().value());
  protected readonly useStandardAuxiliaryParameters = computed(() => {
    return this.form().use_standard_auxiliary_parameters().value();
  });

  protected readonly ldapSchemaOptions: Option[] = [
    { label: LdapSchema.Rfc2307, value: LdapSchema.Rfc2307 },
    { label: LdapSchema.Rfc2307Bis, value: LdapSchema.Rfc2307Bis },
  ];
}
