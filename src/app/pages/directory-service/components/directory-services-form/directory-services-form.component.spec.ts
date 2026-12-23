import { TnChipInputHarness, TnFormFieldHarness } from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import {
  DirectoryServiceCredentialType, DirectoryServiceType, LdapSchema,
} from 'app/enums/directory-services.enum';
import { ActiveDirectoryConfig } from 'app/interfaces/active-directory-config.interface';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  DirectoryServicesFormTestbed, setupDirectoryServicesForm,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.testing';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ApiCallError } from 'app/services/errors/error.classes';

/** A stored, enabled Active Directory join with Kerberos User credentials. */
const storedActiveDirectory = {
  id: 1,
  service_type: DirectoryServiceType.ActiveDirectory,
  enable: true,
  enable_account_cache: true,
  enable_dns_updates: false,
  timeout: 30,
  kerberos_realm: 'AD.EXAMPLE.COM',
  credential: {
    credential_type: DirectoryServiceCredentialType.KerberosUser,
    username: 'admin',
    password: 'secret',
  },
  configuration: {
    hostname: 'truenas',
    domain: 'ad.example.com',
    site: null,
    computer_account_ou: null,
    use_default_domain: false,
    enable_trusted_domains: false,
    trusted_domains: [],
    idmap: null,
  } as ActiveDirectoryConfig,
} as DirectoryServicesConfig;

function validationError(field: string, message: string): ApiCallError {
  return new ApiCallError({
    code: JsonRpcErrorCode.CallError,
    message: 'Validation error',
    data: {
      error: 11,
      errname: ApiErrorName.Validation,
      reason: '',
      trace: null,
      extra: [[field, message, 22]],
    } as unknown as ApiErrorDetails,
  });
}

describe('DirectoryServicesFormComponent', () => {
  let testbed: DirectoryServicesFormTestbed;

  describe('a new configuration', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm();
    });

    it('cannot be saved before a configuration type is picked', async () => {
      await testbed.fill({ 'Enable Service': true });

      expect(testbed.spectator.component.canSubmit()).toBe(false);
      expect(testbed.spectator.query('ix-credential-config')).toBeNull();
    });

    it('shows the section of the picked type and ticks Enable Service', async () => {
      await testbed.fill({ 'Configuration Type': 'LDAP' });

      expect(testbed.spectator.query('ix-ldap-config')).toExist();
      expect(testbed.spectator.query('ix-active-directory-config')).toBeNull();
      expect(await (await testbed.control('Enable Service')).getValue()).toBe(true);

      await testbed.fill({ 'Configuration Type': 'IPA' });
      expect(testbed.spectator.query('ix-ipa-config')).toExist();
      expect(testbed.spectator.query('ix-ldap-config')).toBeNull();
    });

    it('checks Timeout is from 5 to 60 seconds', async () => {
      const timeout = testbed.tree().timeout;
      await testbed.fill({ 'Timeout (seconds)': 4 });
      expect(timeout().errors()).toEqual([expect.objectContaining({ kind: 'min' })]);

      await testbed.fill({ 'Timeout (seconds)': 61 });
      expect(timeout().errors()).toEqual([expect.objectContaining({ kind: 'max' })]);

      await testbed.fill({ 'Timeout (seconds)': 60 });
      expect(timeout().errors()).toEqual([]);
    });

    it('joins Active Directory with Kerberos User credentials, which it starts on', async () => {
      await testbed.fill({ 'Configuration Type': 'Active Directory' });
      expect(await (await testbed.control('Credential Type')).getValue()).toBe('Kerberos User');

      await testbed.fill({
        Username: 'admin',
        Password: 'secret',
        'Kerberos Realm': 'AD.EXAMPLE.COM',
        'TrueNAS Hostname': 'truenas',
        'Domain Name': 'ad.example.com',
      });

      expect(await testbed.save()).toEqual({
        service_type: DirectoryServiceType.ActiveDirectory,
        enable: true,
        enable_account_cache: true,
        enable_dns_updates: false,
        timeout: 30,
        force: false,
        kerberos_realm: 'AD.EXAMPLE.COM',
        credential: {
          credential_type: DirectoryServiceCredentialType.KerberosUser,
          username: 'admin',
          password: 'secret',
        },
        configuration: {
          hostname: 'truenas',
          domain: 'ad.example.com',
          use_default_domain: false,
          enable_trusted_domains: false,
          computer_account_ou: null,
          trusted_domains: [],
        },
      });
    });

    it('binds to LDAP and leaves out the Kerberos realm while it is empty', async () => {
      await testbed.fill({ 'Configuration Type': 'LDAP' });
      const serverUrls = await testbed.loader.getHarness(TnChipInputHarness.with({ testId: 'chip-input-server-urls' }));
      await serverUrls.addChip('ldap://ldap.example.com');
      await testbed.fill({
        'Base DN': 'dc=example,dc=com',
        Schema: 'RFC2307',
        'Credential Type': 'LDAP Anonymous',
      });

      expect(await testbed.save()).toEqual({
        service_type: DirectoryServiceType.Ldap,
        enable: true,
        enable_account_cache: true,
        enable_dns_updates: false,
        timeout: 30,
        force: false,
        credential: { credential_type: DirectoryServiceCredentialType.LdapAnonymous },
        configuration: {
          server_urls: ['ldap://ldap.example.com'],
          basedn: 'dc=example,dc=com',
          starttls: false,
          validate_certificates: false,
          schema: LdapSchema.Rfc2307,
        },
      });
    });

    it('only checks the section of the picked type, so an unfinished one left behind does not block Save', async () => {
      await testbed.fill({ 'Configuration Type': 'Active Directory', 'TrueNAS Hostname': 'truenas' });
      expect(testbed.spectator.component.canSubmit()).toBe(false);

      await testbed.fill({ 'Configuration Type': 'LDAP' });
      const serverUrls = await testbed.loader.getHarness(TnChipInputHarness.with({ testId: 'chip-input-server-urls' }));
      await serverUrls.addChip('ldap://ldap.example.com');
      await testbed.fill({ 'Base DN': 'dc=example,dc=com', Schema: 'RFC2307', 'Credential Type': 'LDAP Anonymous' });

      expect(testbed.spectator.component.canSubmit()).toBe(true);
    });

    it('drops a credential type the new service does not offer', async () => {
      await testbed.fill({ 'Configuration Type': 'LDAP' });
      await testbed.fill({ 'Credential Type': 'LDAP Plain' });

      await testbed.fill({ 'Configuration Type': 'Active Directory' });
      expect(await (await testbed.control('Credential Type')).getValue()).toBe('Kerberos User');
    });

    it('keeps Kerberos credentials when switching to LDAP, which offers them too', async () => {
      await testbed.fill({ 'Configuration Type': 'Active Directory' });
      await testbed.fill({ Username: 'admin', Password: 'secret' });

      await testbed.fill({ 'Configuration Type': 'LDAP' });
      expect(await (await testbed.control('Credential Type')).getValue()).toBe('Kerberos User');
      expect(await (await testbed.control('Username')).getValue()).toBe('admin');
    });
  });

  describe('editing a stored configuration', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm(storedActiveDirectory);
    });

    it('shows what is stored', async () => {
      expect(await (await testbed.control('Configuration Type')).getValue()).toBe('Active Directory');
      expect(await (await testbed.control('Kerberos Realm')).getValue()).toBe('AD.EXAMPLE.COM');
      expect(await (await testbed.control('Username')).getValue()).toBe('admin');
      expect(await (await testbed.control('TrueNAS Hostname')).getValue()).toBe('truenas');
      expect(await (await testbed.control('Use TrueNAS Server IDMAP Defaults')).getValue()).toBe(true);
    });

    it('saves it back unchanged', async () => {
      expect(await testbed.save()).toEqual({
        service_type: DirectoryServiceType.ActiveDirectory,
        enable: true,
        enable_account_cache: true,
        enable_dns_updates: false,
        timeout: 30,
        force: false,
        kerberos_realm: 'AD.EXAMPLE.COM',
        credential: storedActiveDirectory.credential,
        configuration: {
          hostname: 'truenas',
          domain: 'ad.example.com',
          use_default_domain: false,
          enable_trusted_domains: false,
          computer_account_ou: null,
          trusted_domains: [],
        },
      });
    });

    it('refuses another configuration type while the service is enabled, and puts it back', async () => {
      await testbed.fill({ 'Enable Service': false, 'Configuration Type': 'LDAP' });

      expect(testbed.spectator.inject(DialogService).info).toHaveBeenCalledWith(
        'Directory Service Type Change Not Allowed',
        expect.stringContaining('configured as Active Directory. To change to LDAP'),
      );
      expect(await (await testbed.control('Configuration Type')).getValue()).toBe('Active Directory');
      expect(await (await testbed.control('Username')).getValue()).toBe('admin');
      expect(await (await testbed.control('Enable Service')).getValue()).toBe(false);
    });

    it('shows a refused join under Configuration Type, and any edit clears it', async () => {
      jest.mocked(testbed.spectator.inject(DialogService).jobDialog).mockReturnValueOnce({
        afterClosed: () => throwError(() => validationError(
          'directoryservices.update.configuration.domain',
          'Domain cannot be found',
        )),
      } as unknown as ReturnType<DialogService['jobDialog']>);
      testbed.spectator.component.submit();
      await testbed.spectator.fixture.whenStable();

      const serviceType = await testbed.loader.getHarness(TnFormFieldHarness.with({ label: 'Configuration Type' }));
      expect(await serviceType.getErrorMessage()).toContain('Domain cannot be found');
      expect(testbed.spectator.component.canSubmit()).toBe(false);

      await testbed.fill({ Password: 'another-secret' });
      expect(await serviceType.hasError()).toBe(false);
      expect(testbed.spectator.component.canSubmit()).toBe(true);
    });

    it('sends an error on a field the form does not map to the error modal', async () => {
      jest.mocked(testbed.spectator.inject(DialogService).jobDialog).mockReturnValueOnce({
        afterClosed: () => throwError(() => validationError(
          'directoryservices.update.credential.credential_type',
          'Not allowed',
        )),
      } as unknown as ReturnType<DialogService['jobDialog']>);

      testbed.spectator.component.submit();
      await testbed.spectator.fixture.whenStable();

      expect(testbed.spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    });
  });

  describe('Clear Config', () => {
    beforeEach(async () => {
      testbed = await setupDirectoryServicesForm(storedActiveDirectory);
    });

    it('asks, disables the service and closes the form', () => {
      const closed = jest.spyOn(testbed.spectator.component.closed, 'emit');
      testbed.spectator.component.footerActions[0].onClick();

      expect(testbed.spectator.inject(DialogService).confirm).toHaveBeenCalled();
      expect(testbed.spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'directoryservices.update',
        [{ enable: false, service_type: null }],
      );
      expect(closed).toHaveBeenCalledWith(true);
    });

    it('does nothing when the question is cancelled', () => {
      jest.mocked(testbed.spectator.inject(DialogService).confirm).mockReturnValueOnce(of(false));
      jest.mocked(testbed.spectator.inject(ApiService).job).mockClear();
      testbed.spectator.component.footerActions[0].onClick();

      expect(testbed.spectator.inject(ApiService).job).not.toHaveBeenCalled();
    });
  });
});
