import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { TaskService } from 'app/services/task.service';

describe('TaskService', () => {
  let spectator: SpectatorService<TaskService>;
  const createService = createServiceFactory({
    service: TaskService,
    providers: [
      mockProvider(LanguageService),
      mockProvider(LocaleService, { getShortTimeFormat: jest.fn(() => 'HH:mm') }),
    ],
  });

  beforeEach(() => {
    spectator = createService();
  });

  it('offers every quarter of an hour and the last minute of the day', () => {
    const options = spectator.service.getTimeOptions();

    expect(options).toHaveLength(97);
    expect(options.slice(0, 2)).toEqual([{ label: '00:00', value: '00:00' }, { label: '00:15', value: '00:15' }]);
    expect(options.slice(-2)).toEqual([{ label: '23:45', value: '23:45' }, { label: '23:59', value: '23:59' }]);
  });

  it('labels times in the 12-hour format when it is preferred, keeping 24-hour values', () => {
    jest.spyOn(spectator.inject(LocaleService), 'getShortTimeFormat').mockReturnValue('hh:mm aa');

    const options = spectator.service.getTimeOptions();

    expect(options[0]).toEqual({ label: '12:00 AM', value: '00:00' });
    expect(options).toContainEqual({ label: '05:30 PM', value: '17:30' });
  });
});
