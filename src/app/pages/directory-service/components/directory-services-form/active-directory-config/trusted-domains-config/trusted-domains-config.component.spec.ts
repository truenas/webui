import { TnFormListHarness } from '@truenas/ui-components';
import { DirectoryServiceCredentialType, DirectoryServiceType, IdmapBackend } from 'app/enums/directory-services.enum';
import { ActiveDirectoryConfig } from 'app/interfaces/active-directory-config.interface';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';

const trusted = 'ix-trusted-domains-config';

const storedWithTrustedDomain = {
  service_type: DirectoryServiceType.ActiveDirectory,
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
    hostname: 'truenas',
    domain: 'ad.example.com',
    site: null,
    computer_account_ou: null,
    use_default_domain: false,
    enable_trusted_domains: true,
    trusted_domains: [{
      idmap_backend: IdmapBackend.Rid,
      name: 'TRUSTED',
      range_low: 300000001,
      range_high: 400000000,
      sssd_compat: true,
    }],
    idmap: null,
  } as ActiveDirectoryConfig,
} as DirectoryServicesConfig;

describe('TrustedDomainsConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const rows = (): number => testbed.tree().activeDirectory.trusted_domains().value().length;
  const isValid = (): boolean => testbed.tree().activeDirectory.trusted_domains().valid();
  const list = (): Promise<TnFormListHarness> => testbed.loader.getHarness(TnFormListHarness);

  describe('a new join', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'Active Directory' });
    });

    it('shows the list once Enable Trusted Domains is ticked', async () => {
      expect(await testbed.loader.getHarnessOrNull(TnFormListHarness)).toBeNull();

      await testbed.fill({ 'Enable Trusted Domains': true });

      expect(await list()).toBeTruthy();
    });

    it('adds a row whose backend decides what it needs', async () => {
      await testbed.fill({ 'Enable Trusted Domains': true });
      await (await list()).add();
      await testbed.spectator.fixture.whenStable();
      expect(rows()).toBe(1);
      expect(isValid()).toBe(false);

      await testbed.fill({
        'IDMAP Backend': 'AD (RFC2307/SFU attributes from Active Directory)',
        Name: 'TRUSTED',
        'Range Low': 300000001,
        'Range High': 400000000,
      }, trusted);
      expect(isValid()).toBe(false);

      await testbed.fill({ 'Schema Mode': 'RFC2307' }, trusted);
      expect(isValid()).toBe(true);

      await testbed.fill({ 'IDMAP Backend': 'LDAP' }, trusted);
      expect(isValid()).toBe(false);

      await testbed.fill({ 'IDMAP Backend': 'RID (Default - algorithmic mapping based on RID values)' }, trusted);
      expect(isValid()).toBe(true);
    });
  });

  describe('a stored join with a trusted domain', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm(storedWithTrustedDomain);
    });

    it('shows the stored row and saves it back', async () => {
      expect(await (await testbed.control('Name', trusted)).getValue()).toBe('TRUSTED');
      expect(await (await testbed.control('SSSD Compat', trusted)).getValue()).toBe(true);

      expect((await testbed.save()).configuration).toMatchObject({
        enable_trusted_domains: true,
        trusted_domains: [{
          idmap_backend: IdmapBackend.Rid,
          name: 'TRUSTED',
          range_low: 300000001,
          range_high: 400000000,
          sssd_compat: true,
        }],
      });
    });

    it('removes a row', async () => {
      const [item] = await (await list()).getItems();
      await item.remove();
      await testbed.spectator.fixture.whenStable();

      expect(rows()).toBe(0);
      expect((await testbed.save()).configuration).toMatchObject({ trusted_domains: [] });
    });
  });
});
