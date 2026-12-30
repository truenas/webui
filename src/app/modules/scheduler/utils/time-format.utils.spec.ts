import { applyScheduleTimeFormat, formatScheduleTime } from 'app/modules/scheduler/utils/time-format.utils';

describe('formatScheduleTime', () => {
  it('keeps 24-hour times when the 24-hour format is preferred', () => {
    expect(formatScheduleTime('00:00', 'HH:mm')).toBe('00:00');
    expect(formatScheduleTime('13:12', 'HH:mm')).toBe('13:12');
    expect(formatScheduleTime('1:30', 'HH:mm')).toBe('01:30');
  });

  it('converts to 12-hour times when a 12-hour format is preferred', () => {
    expect(formatScheduleTime('00:00', 'hh:mm aa')).toBe('12:00 AM');
    expect(formatScheduleTime('12:00', 'hh:mm aa')).toBe('12:00 PM');
    expect(formatScheduleTime('23:59', 'hh:mm aa')).toBe('11:59 PM');
    expect(formatScheduleTime('13:12', 'hh:mm aaaaa\'m\'')).toBe('01:12 pm');
  });

  it('returns invalid input unchanged and logs a warning', () => {
    jest.spyOn(console, 'warn').mockImplementation();
    expect(formatScheduleTime('invalid', 'hh:mm aa')).toBe('invalid');
    expect(formatScheduleTime('25:00', 'hh:mm aa')).toBe('25:00');
    expect(formatScheduleTime('12:99', 'hh:mm aa')).toBe('12:99');
    expect(console.warn).toHaveBeenCalledWith('Invalid time format: invalid');
    expect(console.warn).toHaveBeenCalledTimes(3);
    jest.restoreAllMocks();
  });
});

describe('applyScheduleTimeFormat', () => {
  it('leaves a description untouched with the 24-hour format', () => {
    expect(applyScheduleTimeFormat('At 02:00, every day', 'HH:mm')).toBe('At 02:00, every day');
  });

  it('rewrites every time in a description with a 12-hour format', () => {
    expect(applyScheduleTimeFormat('From 09:00 to 17:30', 'hh:mm aa'))
      .toBe('From 09:00 AM to 05:30 PM');
  });
});
