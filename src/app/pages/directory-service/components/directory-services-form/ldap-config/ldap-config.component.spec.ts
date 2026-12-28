import { TnChipInputHarness } from '@truenas/ui-components';
import { DirectoryServiceCredentialType, DirectoryServiceType, LdapSchema } from 'app/enums/directory-services.enum';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { LdapConfig } from 'app/interfaces/ldap-config.interface';
import {
  LdapModel, newDirectoryServicesFormModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';
import { ldapPayload } from 'app/pages/directory-service/components/directory-services-form/ldap-config/ldap-config.component';

const storedLdap = {
  service_type: DirectoryServiceType.Ldap,
  enable: false,
  enable_account_cache: true,
  enable_dns_updates: false,
  timeout: 30,
  kerberos_realm: null,
  credential: { credential_type: DirectoryServiceCredentialType.LdapAnonymous },
  configuration: {
    server_urls: ['ldap://ldap.example.com'],
    basedn: 'dc=example,dc=com',
    starttls: true,
    validate_certificates: true,
    schema: LdapSchema.Rfc2307Bis,
    search_bases: { base_user: 'ou=users', base_group: null, base_netgroup: null },
    attribute_maps: null,
    auxiliary_parameters: null,
  } as LdapConfig,
} as DirectoryServicesConfig;

describe('LdapConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const isValid = (): boolean => testbed.tree().ldap().valid();
  const serverUrls = (): Promise<TnChipInputHarness> => {
    return testbed.loader.getHarness(TnChipInputHarness.with({ testId: 'chip-input-server-urls' }));
  };

  describe('a new bind', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'LDAP' });
    });

    it('requires server URLs, a base DN and a schema', async () => {
      expect(isValid()).toBe(false);

      await (await serverUrls()).addChip('ldap://ldap.example.com');
      await testbed.fill({ 'Base DN': 'dc=example,dc=com' });
      expect(isValid()).toBe(false);

      await testbed.fill({ Schema: 'RFC2307' });
      expect(isValid()).toBe(true);
    });

    it('offers both schemas', async () => {
      expect(await (await testbed.control('Schema')).getSelectOptions()).toEqual(['RFC2307', 'RFC2307BIS']);
    });

    it('shows the search bases, attribute maps and auxiliary parameters once their standard box is unticked', async () => {
      expect(await testbed.controlOrNull('User Base DN')).toBeNull();
      expect(await testbed.controlOrNull('User Object Class')).toBeNull();
      expect(await testbed.controlOrNull('Auxiliary Parameters')).toBeNull();

      await testbed.fill({
        'Use Standard Search Bases': false,
        'Use Standard Attribute Maps': false,
        'Use Standard Auxiliary Parameters': false,
      });

      expect(await testbed.controlOrNull('User Base DN')).not.toBeNull();
      expect(await testbed.controlOrNull('User Object Class')).not.toBeNull();
      expect(await testbed.controlOrNull('Netgroup Triple Attribute')).not.toBeNull();
      expect(await testbed.controlOrNull('Auxiliary Parameters')).not.toBeNull();
    });
  });

  describe('a stored bind', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm(storedLdap);
    });

    it('shows what is stored, with standard boxes ticked for what is not', async () => {
      expect(await (await serverUrls()).getChips()).toEqual(['ldap://ldap.example.com']);
      expect(await (await testbed.control('Base DN')).getValue()).toBe('dc=example,dc=com');
      expect(await (await testbed.control('Start TLS')).getValue()).toBe(true);
      expect(await (await testbed.control('Schema')).getValue()).toBe('RFC2307BIS');
      expect(await (await testbed.control('Use Standard Search Bases')).getValue()).toBe(false);
      expect(await (await testbed.control('User Base DN')).getValue()).toBe('ou=users');
      expect(await (await testbed.control('Use Standard Attribute Maps')).getValue()).toBe(true);
    });

    it('saves it back', async () => {
      expect((await testbed.save()).configuration).toEqual({
        server_urls: ['ldap://ldap.example.com'],
        basedn: 'dc=example,dc=com',
        starttls: true,
        validate_certificates: true,
        schema: LdapSchema.Rfc2307Bis,
        search_bases: { base_user: 'ou=users', base_group: null, base_netgroup: null },
      });
    });
  });

  describe('ldapPayload', () => {
    const model = (changes: Partial<LdapModel>): LdapModel => ({
      ...newDirectoryServicesFormModel().ldap,
      server_urls: ['ldap://ldap.example.com'],
      basedn: 'dc=example,dc=com',
      schema: LdapSchema.Rfc2307,
      ...changes,
    });

    it('sends the attribute maps and auxiliary parameters once their standard box is unticked', () => {
      const defaults = newDirectoryServicesFormModel().ldap;
      const attributeMaps = {
        ...defaults.attribute_maps,
        passwd: { ...defaults.attribute_maps.passwd, user_name: 'uid' },
      };

      expect(ldapPayload(model({
        use_standard_attribute_maps: false,
        attribute_maps: attributeMaps,
        use_standard_auxiliary_parameters: false,
        auxiliary_parameters: 'ldap_deref = always',
      }))).toMatchObject({
        attribute_maps: attributeMaps,
        auxiliary_parameters: 'ldap_deref = always',
      });
    });

    it('leaves out what a ticked standard box covers, and empty auxiliary parameters', () => {
      const payload = ldapPayload(model({
        auxiliary_parameters: 'left over',
        search_bases: { base_user: 'ou=users', base_group: null, base_netgroup: null },
      }));

      expect(payload).not.toHaveProperty('search_bases');
      expect(payload).not.toHaveProperty('attribute_maps');
      expect(payload).not.toHaveProperty('auxiliary_parameters');
      expect(ldapPayload(model({ use_standard_auxiliary_parameters: false, auxiliary_parameters: '' })))
        .not.toHaveProperty('auxiliary_parameters');
    });
  });
});
