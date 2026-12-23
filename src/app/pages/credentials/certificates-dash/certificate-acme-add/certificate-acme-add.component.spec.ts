import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { JobState } from 'app/enums/job-state.enum';
import { Certificate } from 'app/interfaces/certificate.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  CertificateAcmeAddComponent,
} from 'app/pages/credentials/certificates-dash/certificate-acme-add/certificate-acme-add.component';

describe('CertificateAcmeAddComponent', () => {
  let spectator: Spectator<CertificateAcmeAddComponent>;
  let loader: HarnessLoader;

  const labels: Record<string, string> = {
    name: 'Identifier',
    tos: 'Terms of Service',
    custom_acme_directory_uri: 'Custom ACME Server Directory URI',
    acme_directory_uri: 'ACME Server Directory URI',
  };
  const getField = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] ?? name }),
  );

  // Each domain's authenticator select is labelled with the domain itself.
  const selectDomainAuthenticators = async (authenticators: Record<string, string>): Promise<void> => {
    for (const [domain, authenticator] of Object.entries(authenticators)) {
      await (await getField(domain)).setValue(authenticator);
    }
  };

  const createComponent = createComponentFactory({
    component: CertificateAcmeAddComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('certificate.acme_server_choices', {
          'https://acme-staging-v02.api.letsencrypt.org/directory': "Let's Encrypt Staging Directory",
          'https://acme-v02.api.letsencrypt.org/directory': "Let's Encrypt Production Directory",
        }),
        mockQuery('acme.dns.authenticator.query', [
          {
            id: 1,
            name: 'cloudflare',
          },
          {
            id: 2,
            name: 'route53',
          },
        ] as unknown as WebUiQueryEntity<'acme.dns.authenticator.query'>[]),
        mockJob('certificate.create', { state: JobState.Success }),
        mockCall('webui.crypto.get_certificate_domain_names', ['DNS:truenas.com', 'DNS:truenas.io']),
      ]),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of(null),
        })),
      }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: { csr: { id: 2 } as Certificate },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('loads and shows domain names associated with the certificate', async () => {
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(spectator.fixture.nativeElement.textContent).toContain('DNS:truenas.com');
    expect(spectator.fixture.nativeElement.textContent).toContain('DNS:truenas.io');
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('webui.crypto.get_certificate_domain_names', [2]);
  });

  it('creates an ACME certificate when form is submitted', async () => {
    await (await getField('name')).setValue('new');
    await (await getField('tos')).setValue(true);
    await (await getField('acme_directory_uri')).setValue("Let's Encrypt Staging Directory");
    await selectDomainAuthenticators({ 'DNS:truenas.com': 'cloudflare', 'DNS:truenas.io': 'route53' });

    const closeSpy = jest.fn();
    spectator.component.closed.subscribe(closeSpy);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
      'certificate.create',
      [{
        acme_directory_uri: 'https://acme-staging-v02.api.letsencrypt.org/directory',
        create_type: CertificateCreateType.CreateAcme,
        csr_id: 2,
        dns_mapping: {
          'DNS:truenas.com': 1,
          'DNS:truenas.io': 2,
        },
        name: 'new',
        renew_days: 10,
        tos: true,
      }],
    );
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('allows custom ACME Server Directory URI', async () => {
    await (await getField('name')).setValue('new');
    await (await getField('tos')).setValue(true);
    await (await getField('custom_acme_directory_uri')).setValue(true);
    await (await getField('acme_directory_uri'))
      .setValue('https://acme-staging-v02.api.letsencrypt.org/directory-custom');
    await selectDomainAuthenticators({ 'DNS:truenas.com': 'cloudflare', 'DNS:truenas.io': 'route53' });

    const closeSpy = jest.fn();
    spectator.component.closed.subscribe(closeSpy);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
      'certificate.create',
      [{
        acme_directory_uri: 'https://acme-staging-v02.api.letsencrypt.org/directory-custom',
        create_type: CertificateCreateType.CreateAcme,
        csr_id: 2,
        dns_mapping: {
          'DNS:truenas.com': 1,
          'DNS:truenas.io': 2,
        },
        name: 'new',
        renew_days: 10,
        tos: true,
      }],
    );
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('does not save until every domain has an authenticator', async () => {
    await (await getField('name')).setValue('new');
    await (await getField('tos')).setValue(true);
    await (await getField('acme_directory_uri')).setValue("Let's Encrypt Staging Directory");
    await selectDomainAuthenticators({ 'DNS:truenas.com': 'cloudflare' });

    expect(spectator.component.canSubmit()).toBe(false);

    await selectDomainAuthenticators({ 'DNS:truenas.io': 'route53' });

    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('does not save until Terms of Service are accepted', async () => {
    await (await getField('name')).setValue('new');
    await (await getField('acme_directory_uri')).setValue("Let's Encrypt Staging Directory");
    await selectDomainAuthenticators({ 'DNS:truenas.com': 'cloudflare', 'DNS:truenas.io': 'route53' });

    expect(spectator.component.canSubmit()).toBe(false);
  });
});
