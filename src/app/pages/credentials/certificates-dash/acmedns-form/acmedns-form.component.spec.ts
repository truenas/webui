import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import {
  createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnBannerHarness, TnInputHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DnsAuthenticatorType } from 'app/enums/dns-authenticator-type.enum';
import { SchemaType } from 'app/enums/schema.enum';
import { DnsAuthenticator } from 'app/interfaces/dns-authenticator.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AcmednsFormComponent } from 'app/pages/credentials/certificates-dash/acmedns-form/acmedns-form.component';

describe('AcmednsFormComponent', () => {
  let spectator: Spectator<AcmednsFormComponent>;
  let loader: HarnessLoader;

  const selectAuthenticator = async (label: string): Promise<void> => {
    const select = await loader.getHarness(TnSelectHarness);
    await select.selectOption(label);
  };

  const existingAcmedns = {
    id: 123,
    name: 'name_test',
    attributes: {
      authenticator: DnsAuthenticatorType.Route53,
      access_key_id: 'access_key_id',
      secret_access_key: 'secret_access_key',
    },
  } as DnsAuthenticator;

  const createComponent = createComponentFactory({
    component: AcmednsFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockProvider(DialogService),
      mockApi([
        mockCall('acme.dns.authenticator.create', null),
        mockCall('acme.dns.authenticator.update', null),
        mockCall('acme.dns.authenticator.authenticator_schemas', [{
          key: DnsAuthenticatorType.Cloudflare,
          schema: {
            properties: {
              cloudflare_email: {
                _name_: 'cloudflare_email', _required_: false, title: 'Cloudflare Email', type: SchemaType.String,
              },
              api_key: {
                _name_: 'api_key', _required_: false, title: 'API Key', type: SchemaType.String,
              },
              api_token: {
                _name_: 'api_token', _required_: false, title: 'API Token', type: SchemaType.String,
              },
            },
          } as unknown as CallResponse<WebUiApiDirectory, 'acme.dns.authenticator.authenticator_schemas'>[number]['schema'],
        }, {
          key: DnsAuthenticatorType.Route53,
          schema: {
            properties: {
              access_key_id: {
                _name_: 'access_key_id', _required_: true, title: 'Access Key ID', type: SchemaType.String,
              },
              secret_access_key: {
                _name_: 'secret_access_key', _required_: true, title: 'Secret Access Key', type: SchemaType.String,
              },
            },
          } as unknown as CallResponse<WebUiApiDirectory, 'acme.dns.authenticator.authenticator_schemas'>[number]['schema'],
        }]),
      ]),
      mockAuth(),
    ],
  });

  describe('Edit DNS', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: { editingAuthenticator: existingAcmedns },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing DNS Authenticator when form is opened for edit', async () => {
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('acme.dns.authenticator.authenticator_schemas');

      const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
      expect(await nameInput.getValue()).toBe('name_test');

      const authenticatorSelect = await loader.getHarness(TnSelectHarness);
      expect(await authenticatorSelect.getOptions()).toEqual(['cloudflare', 'route53']);
      expect(await authenticatorSelect.getDisplayText()).toBe('route53');

      const accessKeyId = await loader.getHarness(TnInputHarness.with({ name: 'access_key_id' }));
      const secretAccessKey = await loader.getHarness(TnInputHarness.with({ name: 'secret_access_key' }));
      expect(await accessKeyId.getValue()).toBe('access_key_id');
      expect(await secretAccessKey.getValue()).toBe('secret_access_key');
    });

    it('edits existing DNS Authenticator when form opened for edit is submitted', async () => {
      // First change the authenticator type
      await selectAuthenticator('cloudflare');

      spectator.detectChanges();

      // Now fill the cloudflare-specific fields
      const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
      await nameInput.setValue('name_edit');
      const apiToken = await loader.getHarness(TnInputHarness.with({ name: 'api_token' }));
      await apiToken.setValue('new_api_token');

      const closeSpy = jest.fn();
      spectator.component.closed.subscribe(closeSpy);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith(
        'acme.dns.authenticator.update',
        [
          123,
          {
            name: 'name_edit',
            attributes: {
              authenticator: 'cloudflare',
              api_token: 'new_api_token',
            },
          },
        ],
      );
      expect(closeSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('Add new DNS', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('add new DNS Authenticator when form is submitted', async () => {
      await selectAuthenticator('cloudflare');
      const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
      await nameInput.setValue('name_new');
      const cloudflareEmail = await loader.getHarness(TnInputHarness.with({ name: 'cloudflare_email' }));
      const apiKey = await loader.getHarness(TnInputHarness.with({ name: 'api_key' }));
      await cloudflareEmail.setValue('aaa@aaa.com');
      await apiKey.setValue('new_api_key');

      const closeSpy = jest.fn();
      spectator.component.closed.subscribe(closeSpy);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('acme.dns.authenticator.create', [{
        name: 'name_new',
        attributes: {
          authenticator: 'cloudflare',
          api_key: 'new_api_key',
          cloudflare_email: 'aaa@aaa.com',
        },
      }]);
      expect(closeSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('Cloudflare validation', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows error when Cloudflare Email is invalid', async () => {
      await selectAuthenticator('cloudflare');
      const cloudflareEmail = await loader.getHarness(TnInputHarness.with({ name: 'cloudflare_email' }));
      await cloudflareEmail.setValue('invalid-email');

      spectator.detectChanges();

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Cloudflare Email must be a valid email address');
    });

    it('shows error when both API Token and API Key are provided', async () => {
      await selectAuthenticator('cloudflare');
      const apiToken = await loader.getHarness(TnInputHarness.with({ name: 'api_token' }));
      const apiKey = await loader.getHarness(TnInputHarness.with({ name: 'api_key' }));
      await apiToken.setValue('test_token');
      await apiKey.setValue('test_key');

      spectator.detectChanges();

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('You can use either an API Token or the combination of Cloudflare Email + API Key, but not both');
    });

    it('shows error when Cloudflare Email is provided without API Key', async () => {
      await selectAuthenticator('cloudflare');
      const cloudflareEmail = await loader.getHarness(TnInputHarness.with({ name: 'cloudflare_email' }));
      await cloudflareEmail.setValue('test@example.com');
      // API Key left empty

      spectator.detectChanges();

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Cloudflare Email requires Global API Key');
    });

    it('shows error when API Key is provided without Cloudflare Email', async () => {
      await selectAuthenticator('cloudflare');
      const apiKey = await loader.getHarness(TnInputHarness.with({ name: 'api_key' }));
      await apiKey.setValue('test_key');

      spectator.detectChanges();

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('API Key requires Cloudflare Email');
    });

    it('shows hint when neither API Token nor API Key is provided', async () => {
      await selectAuthenticator('cloudflare');

      spectator.detectChanges();

      // When cloudflareAuth is the only error, it shows as a warning banner (not an error banner)
      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Either API Token or Cloudflare Email + API Key must be provided');
    });

    it('shows cloudflareAuth as hint always (never as red error)', async () => {
      await selectAuthenticator('cloudflare');
      const cloudflareEmail = await loader.getHarness(TnInputHarness.with({ name: 'cloudflare_email' }));
      await cloudflareEmail.setValue('invalid-email');

      spectator.detectChanges();

      // Invalid email creates cloudflareEmailInvalid error (red)
      // Only the first problem is shown
      const banner = await loader.getHarness(TnBannerHarness);
      const bannerText = await banner.getText();
      expect(bannerText).toContain('Cloudflare Email must be a valid email address');

      // cloudflareAuth should never appear as an error banner (only as a warning)
      expect(bannerText).not.toContain('Either API Token or Cloudflare Email + API Key must be provided');
    });

    it('validates successfully with API Token only', async () => {
      await selectAuthenticator('cloudflare');
      const apiToken = await loader.getHarness(TnInputHarness.with({ name: 'api_token' }));
      await apiToken.setValue('test_token');

      spectator.detectChanges();

      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });

    it('validates successfully with Email and API Key', async () => {
      await selectAuthenticator('cloudflare');
      const cloudflareEmail = await loader.getHarness(TnInputHarness.with({ name: 'cloudflare_email' }));
      const apiKey = await loader.getHarness(TnInputHarness.with({ name: 'api_key' }));
      await cloudflareEmail.setValue('test@example.com');
      await apiKey.setValue('test_key');

      spectator.detectChanges();

      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });

    it('does not validate for non-Cloudflare authenticators', async () => {
      // First change to route53
      await selectAuthenticator('route53');

      spectator.detectChanges();

      // Now fill route53-specific fields
      const accessKeyId = await loader.getHarness(TnInputHarness.with({ name: 'access_key_id' }));
      const secretAccessKey = await loader.getHarness(TnInputHarness.with({ name: 'secret_access_key' }));
      await accessKeyId.setValue('test_key');
      await secretAccessKey.setValue('test_secret');

      spectator.detectChanges();

      // Cloudflare validator shouldn't run for route53
      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });
  });
});
