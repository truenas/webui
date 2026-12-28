import { DirectoryServiceCredentialType, DirectoryServiceType } from 'app/enums/directory-services.enum';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { credentialPayload } from 'app/pages/directory-service/components/directory-services-form/credential-config/credential-config.component';
import {
  newDirectoryServicesFormModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';

describe('CredentialConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const isValid = (): boolean => testbed.tree().credentialConfig().valid();

  describe('with Active Directory', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'Active Directory' });
    });

    it('offers the Kerberos credential types', async () => {
      expect(await (await testbed.control('Credential Type')).getSelectOptions()).toEqual([
        'Kerberos User',
        'Kerberos Principal',
      ]);
    });

    it('requires a username and password for Kerberos User', async () => {
      expect(isValid()).toBe(false);

      await testbed.fill({ Username: 'admin' });
      expect(isValid()).toBe(false);

      await testbed.fill({ Password: 'secret' });
      expect(isValid()).toBe(true);
    });

    it('requires a principal for Kerberos Principal, from the keytab principals', async () => {
      await testbed.fill({ 'Credential Type': 'Kerberos Principal' });
      expect(await testbed.controlOrNull('Username')).toBeNull();
      expect(isValid()).toBe(false);

      const principal = await testbed.control('Kerberos Principal');
      expect(await principal.getSelectOptions()).toEqual(['host/test@REALM.COM', 'nfs/test@REALM.COM']);

      await principal.setValue('host/test@REALM.COM');
      expect(isValid()).toBe(true);
    });
  });

  describe('with LDAP', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'LDAP' });
    });

    it('offers the LDAP and Kerberos credential types, and starts on none', async () => {
      const credentialType = await testbed.control('Credential Type');
      expect(await credentialType.getSelectOptions()).toEqual([
        'LDAP Plain',
        'LDAP Anonymous',
        'LDAP MTLS',
        'Kerberos Principal',
        'Kerberos User',
      ]);
      expect(isValid()).toBe(false);
    });

    it('requires a bind DN and password for LDAP Plain', async () => {
      await testbed.fill({ 'Credential Type': 'LDAP Plain', 'Bind DN': 'cn=admin' });
      expect(isValid()).toBe(false);

      await testbed.fill({ 'Bind Password': 'secret' });
      expect(isValid()).toBe(true);
    });

    it('requires a client certificate for LDAP MTLS', async () => {
      await testbed.fill({ 'Credential Type': 'LDAP MTLS' });
      expect(isValid()).toBe(false);

      await testbed.fill({ 'Client Certificate': 'truenas_default' });
      expect(isValid()).toBe(true);
    });

    it('requires nothing more for LDAP Anonymous', async () => {
      await testbed.fill({ 'Credential Type': 'LDAP Anonymous' });
      expect(isValid()).toBe(true);
    });
  });

  it('shows stored LDAP Plain credentials', async () => {
    testbed = await setupDirectoryServicesForm({
      service_type: DirectoryServiceType.Ldap,
      enable: false,
      credential: {
        credential_type: DirectoryServiceCredentialType.LdapPlain,
        binddn: 'cn=admin,dc=example,dc=com',
        bindpw: 'secret',
      },
      configuration: null,
    } as DirectoryServicesConfig);

    expect(await (await testbed.control('Credential Type')).getValue()).toBe('LDAP Plain');
    expect(await (await testbed.control('Bind DN')).getValue()).toBe('cn=admin,dc=example,dc=com');
    expect(await (await testbed.control('Bind Password')).getValue()).toBe('secret');
  });

  describe('credentialPayload', () => {
    const filled = {
      ...newDirectoryServicesFormModel().credentialConfig,
      principal: 'host/test@REALM.COM',
      username: 'admin',
      password: 'secret',
      binddn: 'cn=admin',
      bindpw: 'bind-secret',
      client_certificate: 'truenas_default',
    };

    it('sends only the fields of the chosen type', () => {
      const payloadFor = (type: DirectoryServiceCredentialType): unknown => {
        return credentialPayload({ ...filled, credential_type: type });
      };

      expect(payloadFor(DirectoryServiceCredentialType.KerberosUser)).toEqual({
        credential_type: DirectoryServiceCredentialType.KerberosUser, username: 'admin', password: 'secret',
      });
      expect(payloadFor(DirectoryServiceCredentialType.KerberosPrincipal)).toEqual({
        credential_type: DirectoryServiceCredentialType.KerberosPrincipal, principal: 'host/test@REALM.COM',
      });
      expect(payloadFor(DirectoryServiceCredentialType.LdapPlain)).toEqual({
        credential_type: DirectoryServiceCredentialType.LdapPlain, binddn: 'cn=admin', bindpw: 'bind-secret',
      });
      expect(payloadFor(DirectoryServiceCredentialType.LdapAnonymous)).toEqual({
        credential_type: DirectoryServiceCredentialType.LdapAnonymous,
      });
      expect(payloadFor(DirectoryServiceCredentialType.LdapMtls)).toEqual({
        credential_type: DirectoryServiceCredentialType.LdapMtls, client_certificate: 'truenas_default',
      });
    });

    it('sends nothing before a type is chosen', () => {
      expect(credentialPayload(filled)).toBeNull();
    });
  });
});
