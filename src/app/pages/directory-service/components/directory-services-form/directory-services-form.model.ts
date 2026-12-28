import {
  ActiveDirectorySchemaMode, DirectoryServiceCredentialType, DirectoryServiceType, IdmapBackend, LdapSchema,
} from 'app/enums/directory-services.enum';
import {
  ActiveDirectoryConfig, DomainIdmap,
} from 'app/interfaces/active-directory-config.interface';
import {
  adAndIpaSupportedCredentialTypes, DirectoryServiceCredential, ldapSupportedCredentialTypes,
} from 'app/interfaces/directoryservice-credentials.interface';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { IpaConfig } from 'app/interfaces/ipa-config.interface';
import { LdapAttributeMaps, LdapConfig, LdapSearchBases } from 'app/interfaces/ldap-config.interface';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { hasDeepNonNullValue } from 'app/pages/directory-service/components/directory-services-form/utils';

/** Every credential type's fields; `credential_type` picks the ones that are shown and sent. */
export interface CredentialModel {
  credential_type: DirectoryServiceCredentialType | null;
  principal: string | null;
  username: string | null;
  password: string | null;
  binddn: string | null;
  bindpw: string | null;
  client_certificate: string | null;
}

/**
 * One IDMAP domain with every backend's fields, for the primary domain and each trusted domain row.
 * `idmap_backend` picks the ones that are shown, validated and sent.
 */
export interface IdmapDomainModel {
  idmap_backend: IdmapBackend | null;
  name: string | null;
  range_low: number | null;
  range_high: number | null;
  schema_mode: ActiveDirectorySchemaMode | null;
  unix_primary_group: boolean;
  unix_nss_info: boolean;
  ldap_url: string | null;
  ldap_user_dn: string | null;
  ldap_user_dn_password: string | null;
  ldap_base_dn: string | null;
  readonly: boolean;
  validate_certificates: boolean;
  bind_path_user: string | null;
  bind_path_group: string | null;
  user_cn: boolean;
  ldap_realm: boolean;
  sssd_compat: boolean;
}

export interface IdmapModel {
  /** UI only: with it ticked, no `idmap` is sent and middleware uses its defaults. */
  use_default_idmap: boolean;
  builtin: {
    name: string | null;
    range_low: number | null;
    range_high: number | null;
  };
  idmap_domain: IdmapDomainModel;
}

export interface ActiveDirectoryModel {
  hostname: string | null;
  domain: string | null;
  site: string | null;
  computer_account_ou: string | null;
  use_default_domain: boolean;
  enable_trusted_domains: boolean;
  trusted_domains: IdmapDomainModel[];
  idmap: IdmapModel;
}

export interface LdapModel {
  server_urls: string[];
  basedn: string | null;
  starttls: boolean;
  validate_certificates: boolean;
  schema: LdapSchema | null;
  use_standard_search_bases: boolean;
  search_bases: LdapSearchBases;
  use_standard_attribute_maps: boolean;
  attribute_maps: LdapAttributeMaps;
  use_standard_auxiliary_parameters: boolean;
  auxiliary_parameters: string | null;
}

export interface IpaModel {
  target_server: string | null;
  hostname: string | null;
  domain: string | null;
  basedn: string | null;
  validate_certificates: boolean;
  use_default_smb_domain: boolean;
  smb_domain_name: string | null;
  smb_domain_domain_name: string | null;
  smb_domain_domain_sid: string | null;
  smb_domain_range_low: number | null;
  smb_domain_range_high: number | null;
}

/**
 * The whole directory services form. The configuration groups are named after the service rather than
 * `credential` / `configuration`, so a middleware error path like `credential.credential_type` does not land
 * on a field by name: those go through the host's fields map (onto Configuration Type) or to the error modal.
 */
export interface DirectoryServicesFormModel {
  service_type: DirectoryServiceType | null;
  enable: boolean;
  enable_account_cache: boolean;
  enable_dns_updates: boolean;
  timeout: number | null;
  kerberos_realm: string | null;
  credentialConfig: CredentialModel;
  activeDirectory: ActiveDirectoryModel;
  ldap: LdapModel;
  ipa: IpaModel;
}

export const smbDomainRangeLowDefault = 100000001;
export const smbDomainRangeHighDefault = 200000000;

export function newIdmapDomainModel(ranges: Pick<IdmapDomainModel, 'range_low' | 'range_high'>): IdmapDomainModel {
  return {
    idmap_backend: null,
    name: null,
    ...ranges,
    schema_mode: null,
    unix_primary_group: false,
    unix_nss_info: false,
    ldap_url: null,
    ldap_user_dn: null,
    ldap_user_dn_password: null,
    ldap_base_dn: null,
    readonly: false,
    validate_certificates: false,
    bind_path_user: null,
    bind_path_group: null,
    user_cn: false,
    ldap_realm: false,
    sssd_compat: false,
  };
}

/** A row added with Add, and the shape a stored trusted domain is laid over. */
export function newTrustedDomainModel(): IdmapDomainModel {
  return newIdmapDomainModel({ range_low: null, range_high: null });
}

export function newDirectoryServicesFormModel(): DirectoryServicesFormModel {
  return {
    service_type: null,
    enable: false,
    enable_account_cache: true,
    enable_dns_updates: false,
    timeout: 30,
    kerberos_realm: null,
    credentialConfig: {
      credential_type: null,
      principal: null,
      username: null,
      password: null,
      binddn: null,
      bindpw: null,
      client_certificate: null,
    },
    activeDirectory: {
      hostname: null,
      domain: null,
      site: null,
      computer_account_ou: null,
      use_default_domain: false,
      enable_trusted_domains: false,
      trusted_domains: [],
      idmap: {
        use_default_idmap: true,
        builtin: { name: null, range_low: 90000001, range_high: 100000000 },
        idmap_domain: newIdmapDomainModel({ range_low: 100000001, range_high: 200000000 }),
      },
    },
    ldap: {
      server_urls: [],
      basedn: null,
      starttls: false,
      validate_certificates: false,
      schema: null,
      use_standard_search_bases: true,
      search_bases: { base_user: null, base_group: null, base_netgroup: null },
      use_standard_attribute_maps: true,
      attribute_maps: {
        passwd: {
          user_object_class: null,
          user_name: null,
          user_uid: null,
          user_gid: null,
          user_gecos: null,
          user_home_directory: null,
          user_shell: null,
        },
        shadow: {
          shadow_last_change: null,
          shadow_min: null,
          shadow_max: null,
          shadow_warning: null,
          shadow_inactive: null,
          shadow_expire: null,
        },
        group: { group_object_class: null, group_gid: null, group_member: null },
        netgroup: { netgroup_object_class: null, netgroup_member: null, netgroup_triple: null },
      },
      use_standard_auxiliary_parameters: true,
      auxiliary_parameters: null,
    },
    ipa: {
      target_server: null,
      hostname: null,
      domain: null,
      basedn: null,
      validate_certificates: false,
      use_default_smb_domain: true,
      smb_domain_name: null,
      smb_domain_domain_name: null,
      smb_domain_domain_sid: null,
      smb_domain_range_low: smbDomainRangeLowDefault,
      smb_domain_range_high: smbDomainRangeHighDefault,
    },
  };
}

/** The credential types a service type offers. */
export function supportedCredentialTypes(serviceType: DirectoryServiceType | null): DirectoryServiceCredentialType[] {
  const options = serviceType === DirectoryServiceType.Ldap
    ? ldapSupportedCredentialTypes
    : adAndIpaSupportedCredentialTypes;
  return options.map((option) => option.value);
}

/**
 * The credential type to show for `serviceType`: the current one if that service offers it, else Kerberos User
 * for Active Directory and nothing for the others.
 */
export function credentialTypeFor(
  serviceType: DirectoryServiceType | null,
  current: DirectoryServiceCredentialType | null,
): DirectoryServiceCredentialType | null {
  if (current && supportedCredentialTypes(serviceType).includes(current)) {
    return current;
  }
  return serviceType === DirectoryServiceType.ActiveDirectory ? DirectoryServiceCredentialType.KerberosUser : null;
}

function credentialModel(credential: DirectoryServiceCredential | null): Partial<CredentialModel> {
  return credential ? { ...credential } : {};
}

function activeDirectoryModel(config: ActiveDirectoryConfig): Partial<ActiveDirectoryModel> {
  const { idmap, trusted_domains: trustedDomains, ...rest } = config;
  const defaults = newDirectoryServicesFormModel().activeDirectory.idmap;
  return {
    ...rest,
    trusted_domains: (trustedDomains ?? []).map((domain) => patchModelValue(newTrustedDomainModel(), domain)),
    idmap: idmap
      ? { ...patchModelValue(defaults, idmap), use_default_idmap: false }
      : defaults,
  };
}

function ldapModel(config: LdapConfig): Partial<LdapModel> {
  return {
    ...config,
    use_standard_search_bases: !hasDeepNonNullValue(config.search_bases),
    use_standard_attribute_maps: !hasDeepNonNullValue(config.attribute_maps),
    use_standard_auxiliary_parameters: !hasDeepNonNullValue(config.auxiliary_parameters),
  };
}

function ipaModel(config: IpaConfig): Partial<IpaModel> {
  const { smb_domain: smbDomain, ...rest } = config;
  return {
    ...rest,
    use_default_smb_domain: !hasDeepNonNullValue(smbDomain),
    smb_domain_name: smbDomain?.name ?? null,
    smb_domain_domain_name: smbDomain?.domain_name ?? null,
    smb_domain_domain_sid: smbDomain?.domain_sid ?? null,
    smb_domain_range_low: smbDomain?.range_low ?? null,
    smb_domain_range_high: smbDomain?.range_high ?? null,
  };
}

/**
 * The stored configuration as the form's model. Only the group for the stored service type is filled from it;
 * the others keep their defaults, as the sections did when they were opened for a service with no config.
 */
export function directoryServicesFormModel(
  stored: DirectoryServicesConfig | null | undefined,
): DirectoryServicesFormModel {
  const model = newDirectoryServicesFormModel();
  if (!stored) {
    return model;
  }
  const config = toFormModel(stored);
  const configuration = config.configuration;
  const serviceType = config.service_type;

  const patch: Partial<Record<keyof DirectoryServicesFormModel, unknown>> = {
    service_type: serviceType,
    enable: config.enable,
    enable_account_cache: config.enable_account_cache,
    enable_dns_updates: config.enable_dns_updates,
    timeout: config.timeout,
    kerberos_realm: config.kerberos_realm ?? null,
    credentialConfig: credentialModel(config.credential),
  };
  if (configuration && serviceType === DirectoryServiceType.ActiveDirectory) {
    patch.activeDirectory = activeDirectoryModel(configuration as ActiveDirectoryConfig);
  } else if (configuration && serviceType === DirectoryServiceType.Ldap) {
    patch.ldap = ldapModel(configuration as LdapConfig);
  } else if (configuration && serviceType === DirectoryServiceType.Ipa) {
    patch.ipa = ipaModel(configuration as IpaConfig);
  }

  // A key the answer leaves out keeps its default: a field whose value is `undefined` cannot be bound.
  const definedPatch = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  const result = patchModelValue(model, definedPatch);
  result.credentialConfig.credential_type = credentialTypeFor(serviceType, result.credentialConfig.credential_type);
  return result;
}

/** One IDMAP domain as `directoryservices.update` takes it: the shared fields and its backend's own. */
export function domainIdmapPayload(domain: IdmapDomainModel): DomainIdmap {
  const base = {
    name: domain.name,
    range_low: domain.range_low,
    range_high: domain.range_high,
  };
  switch (domain.idmap_backend) {
    case IdmapBackend.Ad:
      return {
        ...base,
        idmap_backend: IdmapBackend.Ad,
        schema_mode: domain.schema_mode,
        unix_primary_group: domain.unix_primary_group,
        unix_nss_info: domain.unix_nss_info,
      };
    case IdmapBackend.Ldap:
      return {
        ...base,
        idmap_backend: IdmapBackend.Ldap,
        ldap_base_dn: domain.ldap_base_dn,
        ldap_url: domain.ldap_url,
        ldap_user_dn: domain.ldap_user_dn,
        ldap_user_dn_password: domain.ldap_user_dn_password,
        readonly: domain.readonly,
        validate_certificates: domain.validate_certificates,
      };
    case IdmapBackend.Rfc2307:
      return {
        ...base,
        idmap_backend: IdmapBackend.Rfc2307,
        ldap_url: domain.ldap_url,
        ldap_user_dn: domain.ldap_user_dn,
        ldap_user_dn_password: domain.ldap_user_dn_password,
        bind_path_user: domain.bind_path_user,
        bind_path_group: domain.bind_path_group,
        user_cn: domain.user_cn,
        ldap_realm: domain.ldap_realm,
        validate_certificates: domain.validate_certificates,
      };
    case IdmapBackend.Rid:
      return {
        ...base,
        idmap_backend: IdmapBackend.Rid,
        sssd_compat: domain.sssd_compat,
      };
    default:
      return { ...base, idmap_backend: domain.idmap_backend } as unknown as DomainIdmap;
  }
}
