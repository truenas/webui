import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, throwError } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebShareValidatorService } from './webshare-validator.service';

describe('WebShareValidatorService', () => {
  let spectator: SpectatorService<WebShareValidatorService>;
  let service: WebShareValidatorService;
  let api: ApiService;

  // A spectator factory, so the spec reads the global ICU-aware `TranslateService`.
  const createService = createServiceFactory({
    service: WebShareValidatorService,
    providers: [
      mockApi([
        mockCall('filesystem.stat', { id: 'test' } as never),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();
    service = spectator.service;
    api = spectator.inject(ApiService);
  });

  describe('nameError', () => {
    it('returns null for empty value', () => {
      const shares: WebShare[] = [];
      const result = service.nameError('', shares);
      expect(result).toBeNull();
    });

    it('returns error when name already exists', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nameError('documents', shares);
      expect(result).toEqual({
        kind: 'nameExists',
        message: 'A WebShare with this name already exists',
      });
    });

    it('allows name when editing the same share', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nameError('documents', shares, 1);
      expect(result).toBeNull();
    });

    it('allows unique name', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nameError('media', shares);
      expect(result).toBeNull();
    });
  });

  describe('pathError', () => {
    it('returns null for empty value', () => {
      const result = service.pathError('');

      expect(result).toBeNull();
    });

    it('rejects paths not under /mnt/', () => {
      const testCases = [
        '/etc/passwd',
        '/home/user',
        '/var/log',
        '/root',
      ];

      testCases.forEach((path) => {
        const result = service.pathError(path);

        expect(result).toEqual({
          kind: 'pathInvalid',
          message: 'Path must be under /mnt/<poolname>/',
        });
      });
    });

    it('rejects root dataset paths (/mnt/pool)', () => {
      const testCases = [
        '/mnt/pool',
        '/mnt/tank',
        '/mnt/mypool',
      ];

      testCases.forEach((path) => {
        const result = service.pathError(path);

        expect(result).toEqual({
          kind: 'rootDataset',
          message: 'Sharing root datasets is not recommended. Please select a subdirectory.',
        });
      });
    });

    it('rejects root dataset paths with trailing slash (/mnt/pool/)', () => {
      const testCases = [
        '/mnt/pool/',
        '/mnt/tank/',
        '/mnt/mypool/',
      ];

      testCases.forEach((path) => {
        const result = service.pathError(path);

        expect(result).toEqual({
          kind: 'rootDataset',
          message: 'Sharing root datasets is not recommended. Please select a subdirectory.',
        });
      });
    });

    it('accepts valid dataset paths', () => {
      const testCases = [
        '/mnt/tank/documents',
        '/mnt/pool/media',
        '/mnt/tank/backups/important',
      ];

      testCases.forEach((path) => {
        const result = service.pathError(path);

        expect(result).toBeNull();
      });
    });

    it('handles multiple consecutive slashes correctly', () => {
      // Multiple slashes should be normalized and still validate correctly
      const result = service.pathError('/mnt/pool//dataset');

      // Should accept as valid path (not root dataset)
      expect(result).toBeNull();
    });

    it('handles path traversal attempts with .. segments', () => {
      // Path traversal that escapes /mnt/ should be rejected
      const result = service.pathError('/mnt/../etc/passwd');

      // Should reject as it normalizes to /etc/passwd which is not under /mnt/
      expect(result).toEqual({
        kind: 'pathInvalid',
        message: 'Path must be under /mnt/<poolname>/',
      });
    });

    it('handles . (current directory) segments', () => {
      const result = service.pathError('/mnt/tank/./documents');

      // Should accept as it normalizes to /mnt/tank/documents
      expect(result).toBeNull();
    });

    it('rejects path that normalizes to root dataset', () => {
      // /mnt/tank/subdir/.. should normalize to /mnt/tank (root dataset)
      const result = service.pathError('/mnt/tank/subdir/..');

      expect(result).toEqual({
        kind: 'rootDataset',
        message: 'Sharing root datasets is not recommended. Please select a subdirectory.',
      });
    });
  });

  describe('nestingError', () => {
    it('returns null for empty value', () => {
      const shares: WebShare[] = [];
      const result = service.nestingError('', shares);
      expect(result).toBeNull();
    });

    it('rejects exact duplicate path', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/documents', shares);
      expect(result).toEqual({
        kind: 'pathNested',
        message: 'This path is already covered by the WebShare "documents" at /mnt/tank/documents',
      });
    });

    it('rejects path nested inside existing share', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/documents/private', shares);
      expect(result).toEqual({
        kind: 'pathNested',
        message: 'This path is already covered by the WebShare "documents" at /mnt/tank/documents',
      });
    });

    it('rejects path that contains existing share', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/data/documents' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/data', shares);
      expect(result).toEqual({
        kind: 'pathContainsExisting',
        message: 'This path would include the existing WebShare "documents" at /mnt/tank/data/documents',
      });
    });

    it('allows path when editing the same share', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/documents', shares, 1);
      expect(result).toBeNull();
    });

    it('does not match partial directory names', () => {
      const shares = [
        { id: 1, name: 'foo', path: '/mnt/tank/foo' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/foobar', shares);
      // Should be null because /mnt/tank/foobar is not nested in /mnt/tank/foo
      expect(result).toBeNull();
    });

    it('returns error when path does not exist', async () => {
      jest.spyOn(api, 'call').mockReturnValue(throwError(() => new Error('Path not found')));

      const result = await firstValueFrom(service.checkPathExists('/mnt/tank/nonexistent'));
      expect(result).toEqual({
        kind: 'pathNotFound',
        message: 'Path does not exist',
      });
    });

    it('returns null when path exists', async () => {
      const result = await firstValueFrom(service.checkPathExists('/mnt/tank/documents'));
      expect(result).toBeNull();
      expect(api.call).toHaveBeenCalledWith('filesystem.stat', ['/mnt/tank/documents']);
    });

    it('handles trailing slashes in existing paths', () => {
      const shares = [
        { id: 1, name: 'documents', path: '/mnt/tank/documents/' } as WebShare,
      ];
      const result = service.nestingError('/mnt/tank/documents/private', shares);
      expect(result).toEqual({
        kind: 'pathNested',
        message: 'This path is already covered by the WebShare "documents" at /mnt/tank/documents',
      });
    });
  });
});
