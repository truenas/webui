import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { Subject, throwError } from 'rxjs';
import { mockApi, mockQuery, settleApi } from 'app/core/testing/utils/mock-api.utils';
import { Certificate } from 'app/interfaces/certificate.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { CertificatesStore } from 'app/pages/credentials/certificates-dash/certificates.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

describe('CertificatesStore', () => {
  let spectator: SpectatorService<CertificatesStore>;

  const certificates = [
    {
      id: 1, name: 'cert1', certificate: '---CERT---', CSR: null, cert_type_CSR: false,
    },
    {
      id: 2, name: 'cert2', certificate: '---CERT---', CSR: null, cert_type_CSR: false,
    },
    {
      id: 4, name: 'acme-cert', certificate: '---CERT---', CSR: '---CSR---', cert_type_CSR: false,
    },
  ] as Certificate[];

  const csrs = [
    {
      id: 3, name: 'csr1', certificate: null, CSR: '---CSR---', cert_type_CSR: true,
    },
  ] as Certificate[];

  const allCertificates = [...certificates, ...csrs];

  const createService = createServiceFactory({
    service: CertificatesStore,
    providers: [
      mockApi([
        mockQuery('certificate.query', allCertificates as unknown as WebUiQueryEntity<'certificate.query'>[]),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  it('should have default empty state', () => {
    expect(spectator.service.isLoading()).toBe(false);
    expect(spectator.service.certificates()).toEqual([]);
    expect(spectator.service.csrs()).toEqual([]);
  });

  it('should call certificate.query when loadCertificates is called', () => {
    spectator.service.loadCertificates();

    expect(spectator.inject(ApiService).query).toHaveBeenCalledWith('certificate.query');
  });

  it('should filter certificates where certificate !== null', async () => {
    spectator.service.loadCertificates();
    await settleApi();

    expect(spectator.service.certificates()).toEqual(certificates);
  });

  it('lists only real CSRs, not certificates issued from a CSR', async () => {
    spectator.service.loadCertificates();
    await settleApi();

    expect(spectator.service.csrs()).toEqual(csrs);
  });

  describe('loading state', () => {
    it('should set isLoading to true while fetching', () => {
      const delayedResponse$ = new Subject<WebUiQueryEntity<'certificate.query'>[]>();
      jest.spyOn(spectator.inject(ApiService), 'query').mockReturnValue(delayedResponse$);

      spectator.service.loadCertificates();

      expect(spectator.service.isLoading()).toBe(true);

      delayedResponse$.next(allCertificates as unknown as WebUiQueryEntity<'certificate.query'>[]);
      delayedResponse$.complete();

      expect(spectator.service.isLoading()).toBe(false);
    });

    it('should set isLoading to false after fetch completes', async () => {
      spectator.service.loadCertificates();
      await settleApi();

      expect(spectator.service.isLoading()).toBe(false);
      expect(spectator.service.certificates()).toEqual(certificates);
    });
  });

  describe('error handling', () => {
    it('should show error modal when API fails', () => {
      const error = new Error('Failed to load certificates');
      jest.spyOn(spectator.inject(ApiService), 'query').mockReturnValue(
        throwError(() => error),
      );
      const errorHandler = spectator.inject(ErrorHandlerService);
      jest.spyOn(errorHandler, 'showErrorModal');

      spectator.service.loadCertificates();

      expect(errorHandler.showErrorModal).toHaveBeenCalledWith(error);
      expect(spectator.service.isLoading()).toBe(false);
    });
  });
});
