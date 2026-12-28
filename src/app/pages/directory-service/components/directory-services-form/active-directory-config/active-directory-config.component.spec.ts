import { DirectoryServiceCredentialType, DirectoryServiceType, IdmapBackend } from 'app/enums/directory-services.enum';
import { ActiveDirectoryConfig } from 'app/interfaces/active-directory-config.interface';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import {
  activeDirectoryPayload,
} from 'app/pages/directory-service/components/directory-services-form/active-directory-config/active-directory-config.component';
import {
  ActiveDirectoryModel, newDirectoryServicesFormModel, newTrustedDomainModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';

describe('ActiveDirectoryConfigComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  const isValid = (): boolean => testbed.tree().activeDirectory().valid();

  it('requires the hostname and the domain name', async () => {
    testbed = await setupDirectoryServicesForm();
    await testbed.fill({ 'Configuration Type': 'Active Directory' });
    expect(isValid()).toBe(false);

    await testbed.fill({ 'TrueNAS Hostname': 'truenas' });
    expect(isValid()).toBe(false);

    await testbed.fill({ 'Domain Name': 'ad.example.com' });
    expect(isValid()).toBe(true);
  });

  it('shows a stored configuration', async () => {
    testbed = await setupDirectoryServicesForm({
      service_type: DirectoryServiceType.ActiveDirectory,
      enable: false,
      credential: {
        credential_type: DirectoryServiceCredentialType.KerberosPrincipal,
        principal: 'host/test@REALM.COM',
      },
      configuration: {
        hostname: 'truenas',
        domain: 'ad.example.com',
        site: 'Default-First-Site',
        computer_account_ou: 'Computers/Servers',
        use_default_domain: true,
        enable_trusted_domains: false,
        trusted_domains: [],
        idmap: null,
      } as ActiveDirectoryConfig,
    } as DirectoryServicesConfig);

    expect(await (await testbed.control('TrueNAS Hostname')).getValue()).toBe('truenas');
    expect(await (await testbed.control('Domain Name')).getValue()).toBe('ad.example.com');
    expect(await (await testbed.control('Site Name')).getValue()).toBe('Default-First-Site');
    expect(await (await testbed.control('Computer Account OU')).getValue()).toBe('Computers/Servers');
    expect(await (await testbed.control('Use Default Domain')).getValue()).toBe(true);
  });

  describe('activeDirectoryPayload', () => {
    const model = (changes: Partial<ActiveDirectoryModel> = {}): ActiveDirectoryModel => ({
      ...newDirectoryServicesFormModel().activeDirectory,
      hostname: 'truenas',
      domain: 'ad.example.com',
      ...changes,
    });

    it('leaves out an empty site and the IDMAP while the server defaults are used', () => {
      expect(activeDirectoryPayload(model({ computer_account_ou: '' }))).toEqual({
        hostname: 'truenas',
        domain: 'ad.example.com',
        use_default_domain: false,
        enable_trusted_domains: false,
        computer_account_ou: null,
        trusted_domains: [],
      });
    });

    it('sends the site once it is filled', () => {
      expect(activeDirectoryPayload(model({ site: 'Default-First-Site' }))).toMatchObject({
        site: 'Default-First-Site',
      });
    });

    it('sends the IDMAP, with only the fields of its backend, once the defaults are unticked', () => {
      const defaults = newDirectoryServicesFormModel().activeDirectory.idmap;
      const payload = activeDirectoryPayload(model({
        idmap: {
          use_default_idmap: false,
          builtin: { name: null, range_low: 90000001, range_high: 100000000 },
          idmap_domain: {
            ...defaults.idmap_domain,
            idmap_backend: IdmapBackend.Rid,
            name: 'AD',
            sssd_compat: true,
            ldap_url: 'ldap://left-over',
          },
        },
      }));

      expect(payload.idmap).toEqual({
        builtin: { name: null, range_low: 90000001, range_high: 100000000 },
        idmap_domain: {
          idmap_backend: IdmapBackend.Rid,
          name: 'AD',
          range_low: 100000001,
          range_high: 200000000,
          sssd_compat: true,
        },
      });
    });

    it('leaves out a trusted domain row with no backend picked', () => {
      const payload = activeDirectoryPayload(model({
        trusted_domains: [
          newTrustedDomainModel(),
          {
            ...newTrustedDomainModel(), idmap_backend: IdmapBackend.Rid, name: 'TRUSTED', range_low: 1000, range_high: 2000,
          },
        ],
      }));

      expect(payload.trusted_domains).toEqual([{
        idmap_backend: IdmapBackend.Rid, name: 'TRUSTED', range_low: 1000, range_high: 2000, sssd_compat: false,
      }]);
    });
  });
});
