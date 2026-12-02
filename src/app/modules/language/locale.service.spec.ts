import { SpectatorService, createServiceFactory } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { TranslateService } from '@ngx-translate/core';
import { format } from 'date-fns-tz';
import { of } from 'rxjs';
import { formatMachineTimeWithZone, LocaleService, SupportedTimeFormat } from 'app/modules/language/locale.service';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { waitForPreferences } from 'app/store/preferences/preferences.selectors';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

describe('LocaleService', () => {
  let spectator: SpectatorService<LocaleService>;
  let service: LocaleService;

  const createService = createServiceFactory({
    service: LocaleService,
    mocks: [Store, TranslateService],
  });

  beforeEach(() => {
    spectator = createService();
    service = spectator.service;

    const store$ = spectator.inject(Store);
    store$.select.mockImplementation((selector: unknown) => {
      if (selector === selectTimezone) {
        return of('UTC');
      }

      if (selector === waitForPreferences) {
        return of({ dateFormat: 'yyyy-MM-dd', timeFormat: 'HH:mm:ss' });
      }

      return of(null);
    });

    const translateService = spectator.inject(TranslateService);
    translateService.instant.mockReturnValue('(24 Hours)' as TranslatedString);

    jest.useFakeTimers().setSystemTime(new Date('2024-08-14T14:14:27Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('getDateFormatOptions', () => {
    it('should return correct date format options for default timezone', () => {
      const options = service.getDateFormatOptions();
      expect(options).toEqual([
        { label: '2024-08-14', value: 'yyyy-MM-dd' },
        { label: 'August 14, 2024', value: 'MMMM d, yyyy' },
        { label: '14 August, 2024', value: 'd MMMM, yyyy' },
        { label: 'Aug 14, 2024', value: 'MMM d, yyyy' },
        { label: '14 Aug 2024', value: 'd MMM yyyy' },
        { label: '08/14/2024', value: 'MM/dd/yyyy' },
        { label: '14/08/2024', value: 'dd/MM/yyyy' },
        { label: '14.08.2024', value: 'dd.MM.yyyy' },
      ]);
    });
  });

  describe('getTimeFormatOptions', () => {
    it('should return correct time format options for default timezone', () => {
      const options = service.getTimeFormatOptions();
      expect(options).toEqual([
        { label: '17:14:27 (24 Hours)', value: 'HH:mm:ss' },
        { label: '05:14:27 pm', value: "hh:mm:ss aaaaa'm'" },
        { label: '05:14:27 PM', value: 'hh:mm:ss aa' },
      ]);
    });

    it('should return correct time format options for custom timezone', () => {
      const options = service.getTimeFormatOptions('Asia/Tokyo');
      expect(options).toEqual([
        { label: '23:14:27 (24 Hours)', value: 'HH:mm:ss' },
        { label: '11:14:27 pm', value: "hh:mm:ss aaaaa'm'" },
        { label: '11:14:27 PM', value: 'hh:mm:ss aa' },
      ]);
    });
  });

  describe('getDateFromString', () => {
    it('should correctly parse a valid date string with default timezone', () => {
      const date = service.getDateFromString('14/08/2024 02:00:00');
      expect(date.toISOString()).toBe('2024-08-13T23:00:00.000Z');
    });

    it('should throw an error for an invalid date string', () => {
      expect(() => service.getDateFromString('invalid date')).toThrow('Invalid date format: invalid date');
    });
  });

  describe('getPreferredDateFormat', () => {
    it('should return the preferred date format', () => {
      expect(service.getPreferredDateFormat()).toBe('yyyy-MM-dd');
    });
  });

  describe('getPreferredTimeFormat', () => {
    it('should return the preferred time format', () => {
      expect(service.getPreferredTimeFormat()).toBe('HH:mm:ss');
    });
  });

  describe('getDateAndTime', () => {
    it('should return the correct date and time for default timezone', () => {
      const [date, time] = service.getDateAndTime();
      expect(date).toBe('2024-08-14');
      expect(time).toBe('17:14:27');
    });

    it('should return the correct date and time when service has timezone set', () => {
      service.timezone = 'America/New_York';
      const [date, time] = service.getDateAndTime();
      expect(date).toBe('2024-08-14');
      expect(time).toBe('10:14:27');
    });
  });

  describe('toMachineTime', () => {
    it('returns an equivalent Date when the machine timezone matches the browser timezone', () => {
      service.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const input = new Date('2024-08-14T14:14:27');

      const machine = service.toMachineTime(input);

      expect(machine.getTime()).toBe(input.getTime());
    });

    it('projects a UTC instant onto the machine timezone wall-clock when it differs from the browser', () => {
      // Asia/Tokyo is +09:00 year-round, Europe/Kiev (browser, see jest.config.cjs) is +03:00 in August.
      // 14:14:27 UTC is 17:14:27 in Kiev and 23:14:27 in Tokyo — the returned Date,
      // when formatted in browser-local (as FormatDateTimePipe does), must show the Tokyo wall-clock.
      service.timezone = 'Asia/Tokyo';
      const input = new Date('2024-08-14T14:14:27Z');

      const machine = service.toMachineTime(input);

      expect(format(machine, 'yyyy-MM-dd HH:mm:ss')).toBe('2024-08-14 23:14:27');
    });
  });

  describe('formatMachineTime', () => {
    it('formats an instant as the machine timezone wall-clock, AM/PM included', () => {
      // 22:56:33 UTC is 01:56:33 in Kiev (browser, see jest.config.cjs) and 15:56:33 in Los Angeles.
      service.timezone = 'America/Los_Angeles';

      expect(service.formatMachineTime(new Date('2024-03-15T22:56:33Z').getTime(), 'hh:mm aa')).toBe('03:56 PM');
    });
  });

  describe('formatMachineTimeWithZone', () => {
    const instant = new Date('2024-03-15T22:56:33Z').getTime();

    it('follows the machine time with the machine timezone name', () => {
      expect(formatMachineTimeWithZone(instant, 'HH:mm', 'America/Los_Angeles')).toBe('15:56 (America/Los_Angeles)');
    });

    it('shows the browser time with no name when the machine timezone is unknown', () => {
      expect(formatMachineTimeWithZone(instant, 'HH:mm', undefined)).toBe('00:56');
    });
  });

  describe('formatDateTimeToDateFns', () => {
    it('should correctly format date-time string to date-fns format', () => {
      const formatted = service.formatDateTimeToDateFns('YYYY-MM-DD A');
      expect(formatted).toBe('yyyy-MM-dd aa');
    });

    it('should handle complex format strings', () => {
      expect(service.formatDateTimeToDateFns('YYYY-MM-DD HH:mm:ss A')).toBe('yyyy-MM-dd HH:mm:ss aa');
    });
  });

  describe('getShortTimeFormat', () => {
    it('should return HH:mm for 24-hour format', () => {
      service.timeFormat = 'HH:mm:ss';
      expect(service.getShortTimeFormat()).toBe('HH:mm');
    });

    it('should return hh:mm aa for 12-hour format with AA', () => {
      service.timeFormat = 'hh:mm:ss aa';
      expect(service.getShortTimeFormat()).toBe('hh:mm aa');
    });

    it('should return hh:mm aaaaa\'m\' for 12-hour format with lowercase a', () => {
      service.timeFormat = "hh:mm:ss aaaaa'm'";
      expect(service.getShortTimeFormat()).toBe('hh:mm aaaaa\'m\'');
    });

    it('should return default HH:mm for unknown format', () => {
      service.timeFormat = 'unknown' as SupportedTimeFormat;
      expect(service.getShortTimeFormat()).toBe('HH:mm');
    });
  });
});
