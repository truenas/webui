import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { EMPTY, of, throwError } from 'rxjs';
import { mockApi, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { RequestTooLargeError } from 'app/services/errors/error.classes';
import { ImportCertificateComponent } from './import-certificate.component';

describe('ImportCertificateComponent', () => {
  let spectator: Spectator<ImportCertificateComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;

  const createComponent = createComponentFactory({
    component: ImportCertificateComponent,
    providers: [
      mockAuth(),
      mockProvider(SlideInRef, {
        requireConfirmationWhen: () => of(false),
        close: jest.fn(),
      }),
      mockApi([
        mockJob('certificate.create'),
      ]),
      mockProvider(SnackbarService),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    form = await loader.getHarness(IxFormHarness);
  });

  it('imports certificate with password', async () => {
    await form.fillForm({
      Name: 'test-cert-with-password',
      'Add To Trusted Store': true,
      Certificate: '--BEING CERTIFICATE--',
      'Private Key': '--BEING PRIVATE KEY--',
      Passphrase: 'secret123',
      'Confirm Passphrase': 'secret123',
    });

    const importButton = await loader.getHarness(MatButtonHarness.with({ text: 'Import' }));
    await importButton.click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-with-password',
      add_to_trusted_store: true,
      certificate: '--BEING CERTIFICATE--',
      privatekey: '--BEING PRIVATE KEY--',
      passphrase: 'secret123',
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(spectator.inject(SlideInRef).close).toHaveBeenCalledWith({ response: true });
  });

  it('imports certificate without password', async () => {
    await form.fillForm({
      Name: 'test-cert-no-password',
      'Add To Trusted Store': false,
      Certificate: '--BEING CERTIFICATE--',
      'Private Key': '--BEING PRIVATE KEY--',
    });

    const importButton = await loader.getHarness(MatButtonHarness.with({ text: 'Import' }));
    await importButton.click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-no-password',
      add_to_trusted_store: false,
      certificate: '--BEING CERTIFICATE--',
      privatekey: '--BEING PRIVATE KEY--',
      passphrase: null,
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(spectator.inject(SlideInRef).close).toHaveBeenCalledWith({ response: true });
  });

  it('imports certificate with empty private key', async () => {
    await form.fillForm({
      Name: 'test-cert-no-private-key',
      'Add To Trusted Store': false,
      Certificate: '--BEING CERTIFICATE--',
      'Private Key': '',
    });

    const importButton = await loader.getHarness(MatButtonHarness.with({ text: 'Import' }));
    await importButton.click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'test-cert-no-private-key',
      add_to_trusted_store: false,
      certificate: '--BEING CERTIFICATE--',
      privatekey: null,
      passphrase: null,
      create_type: CertificateCreateType.Import,
    }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    expect(spectator.inject(SlideInRef).close).toHaveBeenCalledWith({ response: true });
  });

  it('shows the error and stays open, without reporting success, when the certificate is too large to send', async () => {
    const error = new RequestTooLargeError('certificate.create', 228_393, 65_536);
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(throwError(() => error));
    const showError = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal').mockReturnValue(EMPTY);
    await form.fillForm({ Name: 'test-ca-bundle', Certificate: '--BEING CERTIFICATE--' });

    const importButton = await loader.getHarness(MatButtonHarness.with({ text: 'Import' }));
    await importButton.click();

    expect(showError).toHaveBeenCalledWith(error);
    expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalled();
    expect(spectator.inject(SlideInRef).close).not.toHaveBeenCalled();
    expect(await importButton.isDisabled()).toBe(false);
  });

  it('stays open without reporting success when the connection drops before the job finishes', async () => {
    jest.spyOn(spectator.inject(ApiService), 'job').mockReturnValue(EMPTY);
    await form.fillForm({ Name: 'test-cert', Certificate: '--BEING CERTIFICATE--' });

    const importButton = await loader.getHarness(MatButtonHarness.with({ text: 'Import' }));
    await importButton.click();

    expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalled();
    expect(spectator.inject(SlideInRef).close).not.toHaveBeenCalled();
    expect(await importButton.isDisabled()).toBe(false);
  });
});
