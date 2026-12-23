import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { mockApi, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { JobState } from 'app/enums/job-state.enum';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ImportCertificateComponent } from './import-certificate.component';

describe('ImportCertificateComponent', () => {
  let spectator: Spectator<ImportCertificateComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: ImportCertificateComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockAuth(),
      mockApi([
        mockJob('certificate.create', { state: JobState.Success }),
      ]),
      mockProvider(SnackbarService),
    ],
  });

  const labels: Record<string, string> = {
    name: 'Name',
    add_to_trusted_store: 'Add To Trusted Store',
    certificate: 'Certificate',
    privatekey: 'Private Key',
    passphrase: 'Passphrase',
    passphrase2: 'Confirm Passphrase',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('imports certificate with password', async () => {
    await (await getInput('name')).setValue('test-cert-with-password');
    await (await getInput('add_to_trusted_store')).setValue(true);
    await (await getInput('certificate')).setValue('--BEING CERTIFICATE--');
    await (await getInput('privatekey')).setValue('--BEING PRIVATE KEY--');
    await (await getInput('passphrase')).setValue('secret123');
    await (await getInput('passphrase2')).setValue('secret123');

    const closeSpy = jest.fn();
    spectator.component.closed.subscribe(closeSpy);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-with-password',
      add_to_trusted_store: true,
      certificate: '--BEING CERTIFICATE--',
      privatekey: '--BEING PRIVATE KEY--',
      passphrase: 'secret123',
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('imports certificate without password', async () => {
    await (await getInput('name')).setValue('test-cert-no-password');
    await (await getInput('certificate')).setValue('--BEING CERTIFICATE--');
    await (await getInput('privatekey')).setValue('--BEING PRIVATE KEY--');

    const closeSpy = jest.fn();
    spectator.component.closed.subscribe(closeSpy);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-no-password',
      add_to_trusted_store: false,
      certificate: '--BEING CERTIFICATE--',
      privatekey: '--BEING PRIVATE KEY--',
      passphrase: null,
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('imports certificate with empty private key', async () => {
    await (await getInput('name')).setValue('test-cert-no-private-key');
    await (await getInput('certificate')).setValue('--BEING CERTIFICATE--');

    const closeSpy = jest.fn();
    spectator.component.closed.subscribe(closeSpy);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-no-private-key',
      add_to_trusted_store: false,
      certificate: '--BEING CERTIFICATE--',
      privatekey: null,
      passphrase: null,
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(closeSpy).toHaveBeenCalledWith(true);
  });

  it('does not save while the passphrases differ', async () => {
    await (await getInput('name')).setValue('mismatch');
    await (await getInput('certificate')).setValue('--BEING CERTIFICATE--');
    await (await getInput('passphrase')).setValue('secret123');
    await (await getInput('passphrase2')).setValue('secret456');

    expect(spectator.component.canSubmit()).toBe(false);
  });

  it('does not save a name with characters other than letters, digits, - and _', async () => {
    await (await getInput('name')).setValue('has spaces');
    await (await getInput('certificate')).setValue('--BEING CERTIFICATE--');

    expect(spectator.component.canSubmit()).toBe(false);
  });
});
