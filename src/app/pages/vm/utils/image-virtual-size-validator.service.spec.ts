import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, Observable, of } from 'rxjs';
import { GiB } from 'app/constants/bytes.constant';
import { DatasetType } from 'app/enums/dataset.enum';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ImageVirtualSizeValidatorService } from 'app/pages/vm/utils/image-virtual-size-validator.service';

type DatasetEntry = WebUiQueryEntity<'pool.dataset.query'>;

describe('ImageVirtualSizeValidatorService', () => {
  let spectator: SpectatorService<ImageVirtualSizeValidatorService>;
  let mockGetVirtualSize: jest.Mock<Observable<number | null>, [string]>;
  let mockQueryDataset: jest.Mock<Observable<DatasetEntry[]>, [string]>;

  const createService = createServiceFactory({
    service: ImageVirtualSizeValidatorService,
  });

  beforeEach(() => {
    spectator = createService();
    // Mock functions that would be provided by the component
    mockGetVirtualSize = jest.fn();
    mockQueryDataset = jest.fn();
  });

  describe('volsizeError', () => {
    describe('when image_source is empty', () => {
      it('returns null without validating', async () => {
        const result = await firstValueFrom(
          spectator.service.volsizeError('', 20 * GiB, mockGetVirtualSize),
        );
        expect(result).toBeNull();
        expect(mockGetVirtualSize).not.toHaveBeenCalled();
      });
    });

    describe('when volsize is null or empty', () => {
      it('returns null without validating', async () => {
        const result = await firstValueFrom(
          spectator.service.volsizeError('/mnt/pool/test.qcow2', null, mockGetVirtualSize),
        );
        expect(result).toBeNull();
        expect(mockGetVirtualSize).not.toHaveBeenCalled();
      });
    });

    it('validates successfully when volsize is equal to virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));

      const result = await firstValueFrom(
        spectator.service.volsizeError('/mnt/pool/test.qcow2', 20 * GiB, mockGetVirtualSize),
      );

      expect(result).toBeNull();
      expect(mockGetVirtualSize).toHaveBeenCalledWith('/mnt/pool/test.qcow2');
    });

    it('validates successfully when volsize is greater than virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(10 * GiB));

      const result = await firstValueFrom(
        spectator.service.volsizeError('/mnt/pool/test.qcow2', 20 * GiB, mockGetVirtualSize),
      );

      expect(result).toBeNull();
    });

    it('returns error when volsize is less than virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(30 * GiB));

      const result = await firstValueFrom(
        spectator.service.volsizeError('/mnt/pool/test.qcow2', 20 * GiB, mockGetVirtualSize),
      );

      expect(result).toContain('Disk size must be at least');
    });

    it('quotes a required size that is actually large enough, rounding the image size up', async () => {
      // An image a hair over 50 GiB renders as `50 GiB` when rounded to the nearest
      // hundredth of a unit — a size this very validator then rejects.
      mockGetVirtualSize.mockReturnValue(of(50 * GiB + 4096));

      const result = await firstValueFrom(
        spectator.service.volsizeError('/mnt/pool/test.qcow2', 50 * GiB, mockGetVirtualSize),
      );

      expect(result).toBe('Disk size must be at least 50.01 GiB to accommodate the imported image');
    });

    it('handles API error gracefully when getVirtualSize returns null', async () => {
      mockGetVirtualSize.mockReturnValue(of(null));

      const result = await firstValueFrom(
        spectator.service.volsizeError('/mnt/pool/test.qcow2', 20 * GiB, mockGetVirtualSize),
      );

      expect(result).toBeNull();
    });
  });

  describe('hddPathError', () => {
    describe('when image_source is empty', () => {
      it('returns null without validating', async () => {
        const result = await firstValueFrom(
          spectator.service.hddPathError('', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
        );
        expect(result).toBeNull();
        expect(mockGetVirtualSize).not.toHaveBeenCalled();
        expect(mockQueryDataset).not.toHaveBeenCalled();
      });
    });

    describe('when hdd_path is empty', () => {
      it('returns null without validating', async () => {
        const result = await firstValueFrom(
          spectator.service.hddPathError('/mnt/pool/test.qcow2', '', mockGetVirtualSize, mockQueryDataset),
        );
        expect(result).toBeNull();
        expect(mockGetVirtualSize).not.toHaveBeenCalled();
        expect(mockQueryDataset).not.toHaveBeenCalled();
      });
    });

    it('validates successfully when zvol size is equal to virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: { parsed: 20 * GiB },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(mockGetVirtualSize).toHaveBeenCalledWith('/mnt/pool/test.qcow2');
      expect(mockQueryDataset).toHaveBeenCalledWith('poolio/test-zvol');
    });

    it('validates successfully when zvol size is greater than virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(10 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: { parsed: 20 * GiB },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
    });

    it('returns error when zvol size is less than virtual size', async () => {
      mockGetVirtualSize.mockReturnValue(of(30 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: { parsed: 20 * GiB },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toContain('Selected zvol');
    });

    it('quotes a required zvol size that is actually large enough', async () => {
      mockGetVirtualSize.mockReturnValue(of(50 * GiB + 4096));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: { parsed: 50 * GiB },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBe('Selected zvol (50 GiB) is too small for the imported image (requires 50.01 GiB)');
    });

    it('handles dataset not found gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([] as DatasetEntry[]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Dataset not found for path:',
        'poolio/test-zvol',
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles dataset query error gracefully', async () => {
      // The component's queryDataset method handles errors and returns empty array
      // This test verifies that an empty dataset array is handled gracefully
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([] as DatasetEntry[]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Dataset not found for path:',
        'poolio/test-zvol',
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles non-zvol dataset type (filesystem) gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Filesystem,
          volsize: { parsed: 20 * GiB },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-dataset', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Selected dataset is not a zvol or has no volsize:',
        expect.objectContaining({ type: DatasetType.Filesystem }),
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles missing volsize property gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: undefined,
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Selected dataset is not a zvol or has no volsize:',
        expect.objectContaining({ type: DatasetType.Volume, volsize: undefined }),
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles missing volsize.parsed property gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));
      mockQueryDataset.mockReturnValue(of([
        {
          type: DatasetType.Volume,
          volsize: { parsed: undefined },
        } as DatasetEntry,
      ]));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Selected dataset is not a zvol or has no volsize:',
        expect.objectContaining({ type: DatasetType.Volume }),
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles virtual size API error gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(null));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/poolio/test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(mockQueryDataset).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('handles invalid zvol path format gracefully', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/invalid/path/format', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Invalid zvol path format, expected path to start with /dev/zvol/:',
        '/invalid/path/format',
      );
      expect(mockGetVirtualSize).toHaveBeenCalledWith('/mnt/pool/test.qcow2');
      // Should not call queryDataset for invalid paths
      expect(mockQueryDataset).not.toHaveBeenCalled();
      consoleErrorSpy.mockRestore();
    });

    it('handles empty dataset path after prefix removal', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Invalid zvol path format, dataset path is empty or contains double slashes:',
        '/dev/zvol/',
      );
      consoleErrorSpy.mockRestore();
    });

    it('handles dataset path with double slashes', async () => {
      const consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation();
      mockGetVirtualSize.mockReturnValue(of(20 * GiB));

      const result = await firstValueFrom(
        spectator.service.hddPathError('/mnt/pool/test.qcow2', '/dev/zvol/pool//test-zvol', mockGetVirtualSize, mockQueryDataset),
      );

      expect(result).toBeNull();
      expect(consoleErrorSpy).toHaveBeenCalledWith(
        'Invalid zvol path format, dataset path is empty or contains double slashes:',
        '/dev/zvol/pool//test-zvol',
      );
      consoleErrorSpy.mockRestore();
    });
  });
});
