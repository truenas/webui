import { Schedule } from 'app/interfaces/schedule.interface';
import { getScheduleActiveHours, getScheduleSortKey, scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';

describe('scheduleToCrontab', () => {
  it('converts schedule with minutes to crontab', () => {
    const schedule: Schedule = {
      minute: '15',
      hour: '10',
      dom: '*',
      dow: '6',
      month: '2-5',
    };

    expect(scheduleToCrontab(schedule)).toBe('15 10 * 2-5 6');
  });

  it('converts scheduler without minutes to crontab', () => {
    const schedule: Schedule = {
      hour: '10',
      dom: '*',
      dow: '6',
      month: '2-5',
    };

    expect(scheduleToCrontab(schedule)).toBe('0 10 * 2-5 6');
  });
});

describe('getScheduleActiveHours', () => {
  it('uses begin and end for a schedule that runs every hour', () => {
    expect(getScheduleActiveHours({
      minute: '0', hour: '*', begin: '10:00', end: '08:00',
    })).toEqual({ start: '10:00', end: '08:00' });
  });

  it('covers the whole day for an hourly schedule without begin and end', () => {
    expect(getScheduleActiveHours({ minute: '0', hour: '*' })).toEqual({ start: '00:00', end: '23:59' });
  });

  it('spans the first to the last run for an hour range or list', () => {
    expect(getScheduleActiveHours({ minute: '0', hour: '08-18' })).toEqual({ start: '08:00', end: '18:00' });
    expect(getScheduleActiveHours({ minute: '0', hour: '08,10' })).toEqual({ start: '08:00', end: '10:00' });
    expect(getScheduleActiveHours({ minute: '15,25,35', hour: '10' })).toEqual({ start: '10:15', end: '10:35' });
    expect(getScheduleActiveHours({ minute: '*/15', hour: '*/6' })).toEqual({ start: '00:00', end: '18:45' });
  });

  it('starts and ends at the run time of a schedule that runs once a day', () => {
    expect(getScheduleActiveHours({ minute: '15', hour: '3' })).toEqual({ start: '03:15', end: '03:15' });
    expect(getScheduleActiveHours({ minute: '0', hour: '0' })).toEqual({ start: '00:00', end: '00:00' });
    expect(getScheduleActiveHours({ hour: '22' })).toEqual({ start: '22:00', end: '22:00' });
  });

  it('keeps only the run times inside begin and end', () => {
    expect(getScheduleActiveHours({
      minute: '0', hour: '*/2', begin: '09:00', end: '17:00',
    })).toEqual({ start: '10:00', end: '16:00' });
  });

  it('starts at begin for a begin and end that wrap past midnight', () => {
    expect(getScheduleActiveHours({
      minute: '0', hour: '*/2', begin: '22:00', end: '03:00',
    })).toEqual({ start: '22:00', end: '02:00' });
  });

  it('falls back to begin and end when no run time falls inside them', () => {
    expect(getScheduleActiveHours({
      minute: '0', hour: '3', begin: '09:00', end: '17:00',
    })).toEqual({ start: '09:00', end: '17:00' });
  });

  it('falls back to the whole day for a field it cannot read', () => {
    expect(getScheduleActiveHours({ minute: '0', hour: 'H' })).toEqual({ start: '00:00', end: '23:59' });
  });
});

describe('getScheduleSortKey', () => {
  it('orders schedules with the same pattern by their 24-hour time', () => {
    const at0200 = getScheduleSortKey({
      minute: '0', hour: '2', dom: '*', month: '*', dow: '*',
    });
    const at1315 = getScheduleSortKey({
      minute: '15', hour: '13', dom: '*', month: '*', dow: '*',
    });

    expect(at0200).toBe('*|*|*|02:00');
    expect(at0200 < at1315).toBe(true);
  });

  it('returns an empty key for a missing schedule', () => {
    expect(getScheduleSortKey(undefined)).toBe('');
  });
});
