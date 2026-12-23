import { Schedule } from 'app/interfaces/schedule.interface';

export function scheduleToCrontab(schedule: Schedule): string {
  if ('minute' in schedule) {
    return `${schedule.minute} ${schedule.hour} ${schedule.dom} ${schedule.month} ${schedule.dow}`;
  }

  return `0 ${schedule.hour} ${schedule.dom} ${schedule.month} ${schedule.dow}`;
}

export interface ScheduleActiveHours {
  start: string;
  end: string;
}

const defaultBegin = '00:00';
const defaultEnd = '23:59';

/**
 * The part of the day a schedule runs in.
 *
 * When the hour field is `*` (the Hourly preset), the task runs every hour, and only the
 * schedule's `begin`/`end` narrow it, so those are the window. Otherwise the window runs from
 * the first time of day the crontab fires to the last one: `0 8-18 * * *` is 08:00 to 18:00,
 * `15 3 * * *` is 03:15 to 03:15. A field this can't read falls back to the whole day.
 */
export function getScheduleActiveHours(schedule: Schedule): ScheduleActiveHours {
  const hourField = schedule.hour ?? '*';
  if (hourField === '*') {
    return {
      start: schedule.begin || defaultBegin,
      end: schedule.end || defaultEnd,
    };
  }

  const hours = parseCronField(hourField, 0, 23);
  const minutes = parseCronField(schedule.minute ?? '0', 0, 59);
  if (!hours?.length || !minutes?.length) {
    return { start: defaultBegin, end: defaultEnd };
  }

  return {
    start: formatTime(hours[0], minutes[0]),
    end: formatTime(hours[hours.length - 1], minutes[minutes.length - 1]),
  };
}

function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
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
