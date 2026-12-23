import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom, of } from 'rxjs';
import { Device } from 'app/interfaces/device.interface';
import { GpuService } from 'app/services/gpu/gpu.service';
import { IsolatedGpuValidatorService } from 'app/services/gpu/isolated-gpu-validator.service';

describe('IsolatedGpuValidatorService', () => {
  let spectator: SpectatorService<IsolatedGpuValidatorService>;
  const createService = createServiceFactory({
    service: IsolatedGpuValidatorService,
    providers: [
      mockProvider(GpuService, {
        getAllGpus: () => of([
          {
            addr: {
              pci_slot: '0000:01:00.0',
            },
            description: 'GeForce',
          },
          {
            addr: {
              pci_slot: '0000:02:00.0',
            },
            description: 'Radeon',
          },
          {
            addr: {
              pci_slot: '0000:03:00.0',
            },
            description: 'Intel Arc',
          },
        ] as Device[]),
        getIsolatedGpus: () => of([
          {
            addr: {
              pci_slot: '0000:02:00.0',
            },
            description: 'Radeon',
          },
        ]),
        getIsolatedGpuPciIds: () => of(['0000:02:00.0']),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  describe('selectionError', () => {
    it('returns null when no GPUs are selected', async () => {
      expect(await firstValueFrom(spectator.service.selectionError([]))).toBeNull();
    });

    it('returns null when the selection leaves at least 1 GPU for the host', async () => {
      const result = await firstValueFrom(spectator.service.selectionError(['0000:02:00.0', '0000:01:00.0']));
      expect(result).toBeNull();
    });

    it('explains that the host needs a GPU when every GPU is selected', async () => {
      jest.spyOn(spectator.inject(GpuService), 'getIsolatedGpus').mockReturnValue(of([] as Device[]));

      const result = await firstValueFrom(
        spectator.service.selectionError(['0000:01:00.0', '0000:02:00.0', '0000:03:00.0']),
      );
      expect(result).toBe(
        'At least 1 GPU is required by the host for its functions. With your selection, no GPU is available for the host to consume.',
      );
    });

    it('lists the currently isolated GPUs when every GPU is selected', async () => {
      const message = await firstValueFrom(
        spectator.service.selectionError(['0000:01:00.0', '0000:03:00.0', '0000:02:00.0']),
      );
      expect(message).toBe(
        'At least 1 GPU is required by the host for its functions. Currently isolated GPU(s): Radeon. With your selection, no GPU is available for the host to consume.',
      );

      expect(await firstValueFrom(spectator.service.selectionError(['0000:01:00.0']))).toBeNull();
    });
  });
});
