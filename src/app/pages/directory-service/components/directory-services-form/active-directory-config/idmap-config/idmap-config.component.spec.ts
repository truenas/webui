import { TnInputHarness } from '@truenas/ui-components';
import {
  ActiveDirectorySchemaMode, DirectoryServiceCredentialType, DirectoryServiceType, IdmapBackend,
} from 'app/enums/directory-services.enum';
import { ActiveDirectoryConfig } from 'app/interfaces/active-directory-config.interface';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';

const idmap = 'ix-idmap-config';

describe('IdmapConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const isValid = (): boolean => testbed.tree().activeDirectory.idmap().valid();
  const input = (name: string): Promise<TnInputHarness> => {
    return testbed.loader.getHarness(TnInputHarness.with({ name, ancestor: idmap }));
  };

  async function fillInput(name: string, value: string): Promise<void> {
    await (await input(name)).setValue(value);
    await testbed.spectator.fixture.whenStable();
  }

  describe('a new join', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
      await testbed.fill({ 'Configuration Type': 'Active Directory' });
    });

    it('shows only the defaults box until it is unticked, and does not check what it hides', async () => {
      expect(await testbed.controlOrNull('IDMAP Backend', idmap)).toBeNull();
      expect(isValid()).toBe(true);

      await testbed.fill({ 'Use TrueNAS Server IDMAP Defaults': false });

      expect(await testbed.controlOrNull('IDMAP Backend', idmap)).not.toBeNull();
      expect(await (await input('builtin_range_low')).getValue()).toBe('90000001');
      expect(await (await input('range_high')).getValue()).toBe('200000000');
      expect(isValid()).toBe(false);
    });

    it('shows the fields of the picked backend, and only those count', async () => {
      await testbed.fill({ 'Use TrueNAS Server IDMAP Defaults': false });
      await fillInput('name', 'AD');

      await testbed.fill({ 'IDMAP Backend': 'AD (RFC2307/SFU attributes from Active Directory)' }, idmap);
      expect(await testbed.controlOrNull('Schema Mode', idmap)).not.toBeNull();
      expect(isValid()).toBe(false);
      await testbed.fill({ 'Schema Mode': 'RFC2307' }, idmap);
      expect(isValid()).toBe(true);

      await testbed.fill({ 'IDMAP Backend': 'LDAP' }, idmap);
      expect(await testbed.controlOrNull('Schema Mode', idmap)).toBeNull();
      expect(await testbed.controlOrNull('LDAP Base DN', idmap)).not.toBeNull();
      expect(isValid()).toBe(false);

      await testbed.fill({ 'IDMAP Backend': 'RID (Default - algorithmic mapping based on RID values)' }, idmap);
      expect(await testbed.controlOrNull('LDAP Base DN', idmap)).toBeNull();
      expect(await testbed.controlOrNull('SSSD Compat', idmap)).not.toBeNull();
      expect(isValid()).toBe(true);
    });

    it('checks the domain name and the ranges', async () => {
      await testbed.fill({ 'Use TrueNAS Server IDMAP Defaults': false });
      await testbed.fill({ 'IDMAP Backend': 'RID (Default - algorithmic mapping based on RID values)' }, idmap);
      const domain = testbed.tree().activeDirectory.idmap.idmap_domain;

      await fillInput('name', '12345');
      expect(domain.name().errors()).toEqual([expect.objectContaining({ kind: 'pattern' })]);
      await fillInput('name', 'AD');
      expect(domain.name().errors()).toEqual([]);

      await fillInput('range_low', '999');
      expect(domain.range_low().errors()).toEqual([expect.objectContaining({ kind: 'min' })]);
      await fillInput('range_high', '2147000001');
      expect(domain.range_high().errors()).toEqual([expect.objectContaining({ kind: 'max' })]);
    });
  });

  it('shows a stored IDMAP and saves it with only its backend fields', async () => {
    testbed = await setupDirectoryServicesForm({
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
        enable_trusted_domains: false,
        trusted_domains: [],
        idmap: {
          builtin: { name: 'BUILTIN', range_low: 90000001, range_high: 100000000 },
          idmap_domain: {
            idmap_backend: IdmapBackend.Ad,
            name: 'AD',
            range_low: 100000001,
            range_high: 200000000,
            schema_mode: ActiveDirectorySchemaMode.Sfu,
            unix_primary_group: true,
            unix_nss_info: false,
          },
        },
      } as ActiveDirectoryConfig,
    } as DirectoryServicesConfig);

    expect(await (await testbed.control('Use TrueNAS Server IDMAP Defaults')).getValue()).toBe(false);
    expect(await (await input('builtin_name')).getValue()).toBe('BUILTIN');
    expect(await (await testbed.control('Schema Mode', idmap)).getValue()).toBe('SFU');
    expect(await (await testbed.control('Unix Primary Group', idmap)).getValue()).toBe(true);

    expect((await testbed.save()).configuration).toMatchObject({
      idmap: {
        builtin: { name: 'BUILTIN', range_low: 90000001, range_high: 100000000 },
        idmap_domain: {
          idmap_backend: IdmapBackend.Ad,
          name: 'AD',
          range_low: 100000001,
          range_high: 200000000,
          schema_mode: ActiveDirectorySchemaMode.Sfu,
          unix_primary_group: true,
          unix_nss_info: false,
        },
      },
    });
  });

  it('shows a stored RID IDMAP with its SSSD Compat value and saves it back', async () => {
    testbed = await setupDirectoryServicesForm({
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
        enable_trusted_domains: false,
        trusted_domains: [],
        idmap: {
          builtin: { name: 'BUILTIN', range_low: 90000001, range_high: 100000000 },
          idmap_domain: {
            idmap_backend: IdmapBackend.Rid,
            name: 'AD',
            range_low: 100000001,
            range_high: 200000000,
            sssd_compat: true,
          },
        },
      } as ActiveDirectoryConfig,
    } as DirectoryServicesConfig);

    expect(await (await testbed.control('SSSD Compat', idmap)).getValue()).toBe(true);
    expect((await testbed.save()).configuration).toMatchObject({
      idmap: {
        idmap_domain: {
          idmap_backend: IdmapBackend.Rid,
          name: 'AD',
          range_low: 100000001,
          range_high: 200000000,
          sssd_compat: true,
        },
      },
    });
  });
});
