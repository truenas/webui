import { CronExpression, CronExpressionOptions, CronExpressionParser } from 'cron-parser';

const cronFields = ['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek'] as const;

// A list with no empty items. "#" can't be used in a list, so cron-parser is left to reject it.
const listPattern = /^[^,#]+(?:,[^,#]+)+$/;

// Far longer than any real schedule. Each list item is expanded below, so an endless list must not get that far.
const maxCrontabLength = 1000;

/**
 * Parses a crontab of five fields: minute, hour, day of month, month, day of week.
 *
 * `CronExpressionParser.parse` alone rejects a list that has the same value twice, such as "0-30,15", or "0,7"
 * for Sunday. The middleware accepts and runs those, so repeated values are dropped before parsing.
 */
export function parseCrontab(crontab: string, options?: CronExpressionOptions): CronExpression {
  if (crontab.length > maxCrontabLength) {
    throw new Error('Crontab is too long.');
  }

  const fields = crontab.trim().split(/\s+/);
  return CronExpressionParser.parse(fields.map(dropRepeatedValues).join(' '), options);
}

function dropRepeatedValues(field: string, fieldIndex: number): string {
  if (!listPattern.test(field)) {
    return field;
  }

  const fieldName = cronFields[fieldIndex];
  const values = field.split(',').flatMap((item): (number | string)[] => {
    const itemCrontab = cronFields.map((name) => (name === fieldName ? item : '*')).join(' ');
    return [...CronExpressionParser.parse(itemCrontab).fields[fieldName].values];
  });

  // Sunday is both 0 and 7.
  return [...new Set(values.map((value) => (fieldName === 'dayOfWeek' && value === 7 ? 0 : value)))].join(',');
}
