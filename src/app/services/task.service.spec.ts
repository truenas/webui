import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { LocaleService } from 'app/modules/language/locale.service';
import { TaskService } from 'app/services/task.service';

describe('TaskService', () => {
  let spectator: SpectatorService<TaskService>;

  const createService = createServiceFactory({
    service: TaskService,
    providers: [
      mockProvider(LocaleService, {
        timezone: 'America/New_York',
        getShortTimeFormat: jest.fn(() => 'HH:mm'),
      }),
    ],
  });

  beforeEach(() => {
    // A Monday, 05:03 in New York.
    jest.useFakeTimers({ now: new Date('2026-12-28T10:03:00Z') });
    spectator = createService();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // 0,7 is Sunday twice. The middleware accepts lists that have the same value twice.
  it.each([
    ['0 2 * * *', '2026-12-29T07:00:00.000Z', 'in about 21 hours'],
    ['0-30,15 * * * *', '2026-12-28T10:04:00.000Z', 'in 1 min.'],
    ['0 9-17,12 * * *', '2026-12-28T14:00:00.000Z', 'in about 4 hours'],
    ['0 0 * * 0,7', '2027-01-03T05:00:00.000Z', 'in 6 days'],
  ])('finds the next run of "%s" in the system timezone', (crontab, nextTime, nextRun) => {
    expect(spectator.service.getTaskNextTime(crontab)).toEqual(new Date(nextTime));
    expect(spectator.service.getTaskNextRun(crontab)).toBe(nextRun);
  });

  it('says so when a schedule cannot be read', () => {
    expect(spectator.service.getTaskNextTime('0 24 * * *')).toBe('Invalid Date');
    expect(spectator.service.getTaskNextRun('0 24 * * *')).toBe('Invalid Date');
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
