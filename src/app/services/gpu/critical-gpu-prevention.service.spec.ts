import { DestroyRef } from '@angular/core';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { GpuPciChoices } from 'app/interfaces/gpu-pci-choice.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { CriticalGpuPreventionService } from 'app/services/gpu/critical-gpu-prevention.service';
import { GpuService } from 'app/services/gpu/gpu.service';

describe('CriticalGpuPreventionService', () => {
  let spectator: SpectatorService<CriticalGpuPreventionService>;
  const mockGpuChoices: GpuPciChoices = {
    'Safe GPU [0000:01:00.0]': {
      pci_slot: '0000:01:00.0',
      uses_system_critical_devices: false,
      critical_reason: '',
    },
    'Critical GPU [0000:02:00.0]': {
      pci_slot: '0000:02:00.0',
      uses_system_critical_devices: true,
      critical_reason: 'Uses system critical devices',
    },
  };

  const createService = createServiceFactory({
    service: CriticalGpuPreventionService,
    mocks: [DialogService, TranslateService],
    providers: [
      {
        provide: GpuService,
        useValue: {
          getRawGpuPciChoices: jest.fn(() => of(mockGpuChoices)),
        },
      },
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  describe('loadCriticalGpus', () => {
    let destroyRef: DestroyRef;

    beforeEach(() => {
      destroyRef = spectator.inject(DestroyRef);
    });

    it('uses the provided choices when given', () => {
      const customChoices$ = of({
        'Custom GPU': {
          pci_slot: '0000:03:00.0',
          uses_system_critical_devices: false,
          critical_reason: '',
        },
      });

      const criticalGpus = spectator.service.loadCriticalGpus(destroyRef, customChoices$);

      expect(spectator.inject(GpuService).getRawGpuPciChoices).not.toHaveBeenCalled();
      expect(criticalGpus.size).toBe(0);
    });

    it('falls back to GpuService and maps critical GPUs to their reasons', () => {
      const criticalGpus = spectator.service.loadCriticalGpus(destroyRef);

      expect(spectator.inject(GpuService).getRawGpuPciChoices).toHaveBeenCalled();
      expect(criticalGpus.size).toBe(1);
      expect(criticalGpus.get('0000:02:00.0')).toBe('Uses system critical devices');
    });
  });

  describe('rejectCriticalGpus', () => {
    const criticalGpus = new Map([['0000:02:00.0', 'Uses system critical devices']]);

    it('returns the selection without critical GPUs and explains why', () => {
      jest.spyOn(spectator.inject(TranslateService), 'instant').mockImplementation((key: string) => key as TranslatedString);

      const allowed = spectator.service.rejectCriticalGpus(
        ['0000:01:00.0', '0000:02:00.0'],
        criticalGpus,
        'Cannot Select GPU',
        'System critical GPUs cannot be used',
      );

      expect(allowed).toEqual(['0000:01:00.0']);
      expect(spectator.inject(DialogService).error).toHaveBeenCalledWith({
        title: 'Cannot Select GPU',
        message: expect.stringContaining('Uses system critical devices'),
      });
    });

    it('falls back to the default message when the GPU has no critical reason', () => {
      jest.spyOn(spectator.inject(TranslateService), 'instant').mockImplementation((key: string) => key as TranslatedString);

      spectator.service.rejectCriticalGpus(
        ['0000:03:00.0'],
        new Map([['0000:03:00.0', '']]),
        'Cannot Select GPU',
        'Default message for critical GPU',
      );

      expect(spectator.inject(DialogService).error).toHaveBeenCalledWith({
        title: 'Cannot Select GPU',
        message: expect.stringContaining('Default message for critical GPU'),
      });
    });

    it('returns null and stays quiet when nothing critical is selected', () => {
      const allowed = spectator.service.rejectCriticalGpus(
        ['0000:01:00.0'],
        criticalGpus,
        'Cannot Select GPU',
        'System critical GPUs cannot be used',
      );

      expect(allowed).toBeNull();
      expect(spectator.inject(DialogService).error).not.toHaveBeenCalled();
    });
  });
});
