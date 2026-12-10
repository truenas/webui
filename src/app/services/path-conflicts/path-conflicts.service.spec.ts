import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import {
  firstValueFrom, lastValueFrom, of, toArray,
} from 'rxjs';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { PathConflicts, PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';

describe('PathConflictsService', () => {
  let spectator: SpectatorService<PathConflictsService>;
  const createService = createServiceFactory({
    service: PathConflictsService,
    providers: [
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
    ],
  });

  const conflicts: PathConflicts = {
    '/mnt/tank/data': [
      {
        service: 'container', id: 1, name: 'web', path: '/mnt/tank/data',
      },
      // The same container through a second device on the path is listed once.
      {
        service: 'container', id: 1, name: 'web', path: '/mnt/tank/data',
      },
      {
        service: 'app', id: 'plex', name: '<b>plex</b>', path: '/mnt/tank/data/media',
      },
    ],
    '/mnt/tank/other': [],
  };

  beforeEach(() => spectator = createService());

  describe('confirmConflicts', () => {
    it('does not ask, and does not force, when no path has a conflict', async () => {
      const options = await firstValueFrom(spectator.service.confirmConflicts(of({ '/mnt/tank/data': [] })));

      expect(options).toEqual({ force_path_conflicts: false });
      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
    });

    it('names every conflicting consumer and forces the write once the user accepts', async () => {
      const options = await firstValueFrom(spectator.service.confirmConflicts(of(conflicts)));

      expect(options).toEqual({ force_path_conflicts: true });
      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Path Used Elsewhere',
        confirmationCheckboxText: 'I understand the risks',
        buttonText: 'Continue Anyway',
        buttonColor: 'warn',
      }));

      const { message } = jest.mocked(spectator.inject(DialogService).confirm).mock.calls[0][0];
      expect(message).toContain('<li><b>/mnt/tank/data</b>: Container «web», App «&lt;b&gt;plex&lt;/b&gt;» (/mnt/tank/data/media)</li>');
      expect(message).not.toContain('/mnt/tank/other');
      expect(message).toContain('data corruption');
    });

    it('escapes the name of a consumer type it does not know', async () => {
      await firstValueFrom(spectator.service.confirmConflicts(of({
        '/mnt/tank/data': [{
          service: '<i>new.service</i>', id: 1, name: 'x', path: '/mnt/tank/data',
        }],
      })));

      const { message } = jest.mocked(spectator.inject(DialogService).confirm).mock.calls[0][0];
      expect(message).toContain('&lt;i&gt;new.service&lt;/i&gt; «x»');
    });

    it('completes without emitting when the user cancels', async () => {
      jest.mocked(spectator.inject(DialogService).confirm).mockReturnValueOnce(of(false));

      const emitted = await lastValueFrom(spectator.service.confirmConflicts(of(conflicts)).pipe(toArray()));

      expect(emitted).toEqual([]);
    });
  });

  describe('confirmConflictsWhen', () => {
    it('skips the check when the write uses no path', async () => {
      const check = jest.fn(() => of(conflicts));

      const options = await firstValueFrom(spectator.service.confirmConflictsWhen(false, check));

      expect(options).toEqual({ force_path_conflicts: false });
      expect(check).not.toHaveBeenCalled();
      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
    });

    it('runs the check when the write uses a path', async () => {
      const check = jest.fn(() => of(conflicts));

      const options = await firstValueFrom(spectator.service.confirmConflictsWhen(true, check));

      expect(options).toEqual({ force_path_conflicts: true });
      expect(check).toHaveBeenCalled();
    });
  });
});
