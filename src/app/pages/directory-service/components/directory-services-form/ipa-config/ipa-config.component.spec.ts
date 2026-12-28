import { DirectoryServiceCredentialType, DirectoryServiceType, IdmapBackend } from 'app/enums/directory-services.enum';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { IpaConfig } from 'app/interfaces/ipa-config.interface';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';

const ipaFields = {
  'Target Server': 'ipa.example.com',
  'TrueNAS Hostname': 'truenas',
  Domain: 'example.com',
  'Base DN': 'dc=example,dc=com',
};

const storedSmbDomain = {
  name: 'IPA',
  domain_name: 'example.com',
  domain_sid: 'S-1-5-21-1',
  range_low: 300000001,
  range_high: 400000000,
  idmap_backend: IdmapBackend.Sss,
} as const;

function storedIpa(smbDomain: IpaConfig['smb_domain']): DirectoryServicesConfig {
  return {
    service_type: DirectoryServiceType.Ipa,
    enable: false,
    enable_account_cache: true,
    enable_dns_updates: false,
    timeout: 30,
    kerberos_realm: null,
    credential: {
      credential_type: DirectoryServiceCredentialType.KerberosPrincipal,
      principal: 'host/test@REALM.COM',
    },
    configuration: {
      target_server: 'ipa.example.com',
      hostname: 'truenas',
      domain: 'example.com',
      basedn: 'dc=example,dc=com',
      validate_certificates: true,
      smb_domain: smbDomain,
    },
  } as DirectoryServicesConfig;
}

describe('IpaConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const isValid = (): boolean => testbed.tree().ipa().valid();

  describe('a new join', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'IPA' });
    });

    it('requires the target server, hostname, domain and base DN', async () => {
      expect(isValid()).toBe(false);

      await testbed.fill(ipaFields);
      expect(isValid()).toBe(true);
    });

    it('shows the SMB domain with its default ranges once the default is unticked, and checks it', async () => {
      await testbed.fill(ipaFields);
      expect(await testbed.controlOrNull('Domain SID')).toBeNull();

      await testbed.fill({ 'Use Default SMB Domain Configuration': false });

      expect(await (await testbed.control('Range Low')).getValue()).toBe('100000001');
      expect(await (await testbed.control('Range High')).getValue()).toBe('200000000');

      await testbed.fill({ Name: '12345' }, 'ix-ipa-config');
      expect(isValid()).toBe(false);
      await testbed.fill({ Name: 'IPA', 'Range Low': 999 }, 'ix-ipa-config');
      expect(testbed.tree().ipa.smb_domain_range_low().errors()).toEqual([expect.objectContaining({ kind: 'min' })]);
    });

    it('sends no SMB domain while the default is used', async () => {
      await testbed.fill(ipaFields);
      await testbed.fill({ 'Credential Type': 'Kerberos Principal', 'Kerberos Principal': 'host/test@REALM.COM' });

      expect((await testbed.save()).configuration).toEqual({
        target_server: 'ipa.example.com',
        hostname: 'truenas',
        domain: 'example.com',
        basedn: 'dc=example,dc=com',
        validate_certificates: false,
        smb_domain: null,
      });
    });
  });

  describe('a stored join with an SMB domain', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm(storedIpa(storedSmbDomain));
    });

    it('shows it and saves it back', async () => {
      expect(await (await testbed.control('Use Default SMB Domain Configuration')).getValue()).toBe(false);
      expect(await (await testbed.control('Domain SID')).getValue()).toBe('S-1-5-21-1');

      expect((await testbed.save()).configuration).toEqual({
        target_server: 'ipa.example.com',
        hostname: 'truenas',
        domain: 'example.com',
        basedn: 'dc=example,dc=com',
        validate_certificates: true,
        smb_domain: storedSmbDomain,
      });
    });

    it('clears the SMB domain when the default is ticked, and brings the stored one back when unticked', async () => {
      await testbed.fill({ 'Use Default SMB Domain Configuration': true });
      expect(testbed.tree().ipa().value().smb_domain_domain_sid).toBeNull();
      expect((await testbed.save()).configuration).toMatchObject({ smb_domain: null });

      await testbed.fill({ 'Use Default SMB Domain Configuration': false });
      expect(await (await testbed.control('Domain SID')).getValue()).toBe('S-1-5-21-1');
      expect(await (await testbed.control('Range Low')).getValue()).toBe('300000001');
    });
  });
});
