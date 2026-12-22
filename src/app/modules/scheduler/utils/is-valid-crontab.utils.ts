import { CronExpressionParser } from 'cron-parser';

// A Jenkins-style "H" (hash) at the start of a field or list item, e.g. "H", "H/5", "1,H(0-29)".
const hashedValue = /(?:^|[\s,])H(?=$|[\s,/(])/;

/**
 * Whether `crontab` is a standard five-field crontab: minute, hour, day of month, month, day of week.
 *
 * `CronExpressionParser.parse` alone is too lenient for that: it fills in missing fields, expands
 * macros such as `@daily` and accepts "H" hashes. The middleware and `crontabToSchedule` expect none of them.
 */
export function isValidCrontab(crontab: string): boolean {
  const fields = crontab.trim().split(/\s+/);
  if (fields.length !== 5 || crontab.includes('@') || hashedValue.test(crontab)) {
    return false;
  }

  try {
    CronExpressionParser.parse(crontab);
    return true;
  } catch {
    return false;
  }
}
