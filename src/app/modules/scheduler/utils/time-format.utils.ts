import { format, parse } from 'date-fns';

/**
 * Fixed reference date for time parsing to ensure consistent results
 * regardless of current date/timezone. The specific date is arbitrary -
 * only the time component matters for formatting.
 */
const timeReferenceDate = new Date(2000, 0, 1);

const defaultShortTimeFormat = 'HH:mm';

/**
 * Formats a 24-hour `HH:mm` time with a date-fns short time format,
 * normally `LocaleService.getShortTimeFormat()` (the user's Time Format preference).
 * An empty format falls back to the 24-hour `HH:mm`.
 */
export function formatScheduleTime(time24h: string, shortTimeFormat: string): string {
  try {
    const parsed = parse(time24h, 'HH:mm', timeReferenceDate);
    return format(parsed, shortTimeFormat || defaultShortTimeFormat);
  } catch {
    console.warn(`Invalid time format: ${time24h}`);
    return time24h;
  }
}

/**
 * Rewrites every 24-hour `HH:mm` time in a description (e.g. cronstrue output produced with
 * `use24HourTimeFormat: true`) into the given date-fns short time format.
 */
export function applyScheduleTimeFormat(description: string, shortTimeFormat: string): string {
  return description.replace(/\b(\d{2}):(\d{2})\b/g, (_, hours: string, minutes: string) => {
    return formatScheduleTime(`${hours}:${minutes}`, shortTimeFormat);
  });
}
