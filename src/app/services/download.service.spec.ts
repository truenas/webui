import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { lastValueFrom, of, throwError } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { TaskState } from 'app/enums/task-state.enum';
import { ApiService } from 'app/modules/websocket/api.service';
import { DownloadService } from 'app/services/download.service';

describe('DownloadService', () => {
  let spectator: SpectatorService<DownloadService>;
  let anchorMock: HTMLAnchorElement;
  const createService = createServiceFactory({
    service: DownloadService,
    providers: [
      mockProvider(HttpClient),
      mockApi([
        mockCall('core.download', [123, 'http://localhost/download.file']),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();

    anchorMock = {
      download: '',
      href: '',
      click: () => {},
      remove: () => {},
    } as HTMLAnchorElement;
    jest.spyOn(anchorMock, 'click').mockImplementation();
    jest.spyOn(anchorMock, 'remove').mockImplementation();

    jest.spyOn(document, 'createElement').mockReturnValue(anchorMock);
    jest.spyOn(document.body, 'appendChild').mockImplementation();
  });

  describe('downloadBlob', () => {
    it('initiates download by creating an anchor element and clicking on it', () => {
      const blob = new Blob(['test'], { type: 'text/plain' });
      const filename = 'test.txt';

      spectator.service.downloadBlob(blob, filename);

      expect(document.createElement).toHaveBeenCalledWith('a');
      expect(document.body.appendChild).toHaveBeenCalledWith(anchorMock);
      expect(anchorMock.download).toBe(filename);
      expect(anchorMock.click).toHaveBeenCalled();
      expect(anchorMock.remove).toHaveBeenCalled();
    });
  });

  describe('streamDownloadFile', () => {
    it('rethrows a 422 response with its body read as text', async () => {
      const body = new Blob(['[EINVAL] report_name: invalid report name.']);
      // jsdom does not implement Blob.text().
      body.text = () => Promise.resolve('[EINVAL] report_name: invalid report name.');
      spectator.inject(HttpClient).post.mockReturnValue(throwError(() => new HttpErrorResponse({
        error: body,
        status: 422,
        url: '/_download/1',
      })));

      await expect(lastValueFrom(spectator.service.streamDownloadFile('/_download/1', 'report.csv', 'text/csv')))
        .rejects.toMatchObject({
          status: 422,
          url: '/_download/1',
          error: '[EINVAL] report_name: invalid report name.',
        });
    });

    it('rethrows other errors unchanged', async () => {
      const error = new HttpErrorResponse({ error: new Blob(['']), status: 404 });
      spectator.inject(HttpClient).post.mockReturnValue(throwError(() => error));

      await expect(lastValueFrom(spectator.service.streamDownloadFile('/_download/1', 'report.csv', 'text/csv')))
        .rejects.toBe(error);
    });
  });

  describe('downloadText', () => {
    it('download text content with a filename', () => {
      jest.spyOn(spectator.service, 'downloadBlob');

      const content = 'Lorem';
      const filename = 'test.txt';

      spectator.service.downloadText(content, filename);

      expect(spectator.service.downloadBlob)
        .toHaveBeenCalledWith(new Blob([content], { type: 'text/plain' }), filename);
    });
  });

  describe('coreDownload', () => {
    it('calls core.download, waits for job to complete and then downloads the file', async () => {
      jest.spyOn(spectator.inject(Store), 'select').mockReturnValue(of({
        id: 123,
        time_finished: {
          $date: (new Date()).getTime(),
        },
        state: TaskState.Finished,
      }));
      jest.spyOn(spectator.service, 'downloadUrl').mockReturnValue(of(new Blob()));

      await lastValueFrom(spectator.service.coreDownload({
        fileName: 'test.csr',
        method: 'filesystem.get',
        arguments: ['argument'],
        mimeType: 'application/x-x509-user-cert',
      }));

      expect(spectator.inject(ApiService).call)
        .toHaveBeenCalledWith('core.download', ['filesystem.get', ['argument'], 'test.csr']);
      const downloadService = spectator.inject(DownloadService);
      expect(downloadService.downloadUrl).toHaveBeenCalledTimes(1);
      expect(downloadService.downloadUrl)
        .toHaveBeenCalledWith('http://localhost/download.file', 'test.csr', 'application/x-x509-user-cert');
    });
  });
});
