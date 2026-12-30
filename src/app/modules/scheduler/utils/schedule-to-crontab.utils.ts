import { Schedule } from 'app/interfaces/schedule.interface';

export function scheduleToCrontab(schedule: Schedule): string {
  if ('minute' in schedule) {
    return `${schedule.minute} ${schedule.hour} ${schedule.dom} ${schedule.month} ${schedule.dow}`;
  }

  return `0 ${schedule.hour} ${schedule.dom} ${schedule.month} ${schedule.dow}`;
}

/**
 * A sort key that orders schedules by their pattern (day of month, month, day of week), then by
 * time of day. It does not depend on the user's Time Format, unlike the description shown in a
 * Frequency column, which sorts wrongly as text in a 12-hour format.
 */
export function getScheduleSortKey(schedule: Schedule | null | undefined): string {
  if (!schedule) {
    return '';
  }

  const hour = String(schedule.hour || '0');
  const minute = String(schedule.minute || '0');
  const dom = String(schedule.dom || '*');
  const month = String(schedule.month || '*');
  const dow = String(schedule.dow || '*');

  return `${dom}|${month}|${dow}|${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`;
}

export interface ScheduleActiveHours {
  start: string;
  end: string;
}

const defaultBegin = '00:00';
const defaultEnd = '23:59';

/**
 * The part of the day a schedule runs in. A `*` hour field (the Hourly preset) runs all day, so
 * `begin`/`end` are the window. Otherwise it is the first to the last run time inside
 * `begin`/`end`, ordered from `begin` when they wrap past midnight: `0 8-18 * * *` is 08:00 to
 * 18:00. An unreadable field, or no run time inside the window, falls back to `begin`/`end`.
 */
export function getScheduleActiveHours(schedule: Schedule): ScheduleActiveHours {
  const window = {
    start: schedule.begin || defaultBegin,
    end: schedule.end || defaultEnd,
  };

  const hourField = schedule.hour ?? '*';
  if (hourField === '*') {
    return window;
  }

  const hours = parseCronField(hourField, 0, 23);
  const minutes = parseCronField(schedule.minute ?? '0', 0, 59);
  const begin = parseTime(window.start);
  const end = parseTime(window.end);
  if (!hours || !minutes || begin === null || end === null) {
    return window;
  }

  const minutesPerDay = 24 * 60;
  const isInWindow = (time: number): boolean => (begin <= end
    ? time >= begin && time <= end
    : time >= begin || time <= end);
  const runTimes = hours
    .flatMap((hour) => minutes.map((minute) => hour * 60 + minute))
    .filter(isInWindow)
    .sort((a, b) => ((a - begin + minutesPerDay) % minutesPerDay) - ((b - begin + minutesPerDay) % minutesPerDay));
  if (!runTimes.length) {
    return window;
  }

  return {
    start: formatTime(runTimes[0]),
    end: formatTime(runTimes[runTimes.length - 1]),
  };
}

function formatTime(minutesOfDay: number): string {
  const hour = Math.floor(minutesOfDay / 60);
  const minute = minutesOfDay % 60;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Minutes since midnight for an `HH:MM` time, or null when it is not one. */
function parseTime(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
}

/**
 * Every value a numeric crontab field (`*`, `5`, `1-5`, `*\/15`, `10-20/5`, `1,3,5`) matches,
 * sorted. Null when the field is not in that form.
 */
function parseCronField(field: string, min: number, max: number): number[] | null {
  const values = new Set<number>();

  for (const part of field.split(',')) {
    const match = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part.trim());
    if (!match) {
      return null;
    }

    const [, range, from, to, step] = match;
    const first = range === '*' ? min : Number(from);
    let last = first;
    if (range === '*' || step) {
      last = max;
    }
    if (to) {
      last = Number(to);
    }
    const increment = step ? Number(step) : 1;

    if (first < min || last > max || first > last || increment < 1) {
      return null;
    }

    for (let value = first; value <= last; value += increment) {
      values.add(value);
    }
  }

  return [...values].sort((a, b) => a - b);
}
