import { parseCrontab } from 'app/modules/scheduler/utils/parse-crontab.utils';

describe('parseCrontab', () => {
  const options = { currentDate: '2026-12-28T10:03:00Z', tz: 'UTC' };

  function getNextRun(crontab: string): string {
    return parseCrontab(crontab, options).next().toDate().toISOString();
  }

  it('finds the next run in the timezone passed', () => {
    const nextRun = parseCrontab('0 2 * * mon', { ...options, tz: 'America/New_York' }).next().toDate();

    expect(nextRun.toISOString()).toBe('2027-01-04T07:00:00.000Z');
  });

  it.each([
    ['*/15,30 * * * *', '2026-12-28T10:15:00.000Z'],
    ['0 9-17,12 * * *', '2026-12-28T11:00:00.000Z'],
    ['0 0 1,1-7 * *', '2027-01-01T00:00:00.000Z'],
    ['0 0 * 1-6,6 *', '2027-01-01T00:00:00.000Z'],
    ['0 0 * * 0,7', '2027-01-03T00:00:00.000Z'],
    ['0 0 * * sun,7', '2027-01-03T00:00:00.000Z'],
    ['0 0 * * 5-7,0', '2027-01-01T00:00:00.000Z'],
  ])('parses "%s", which has a list with the same value twice', (crontab, nextRun) => {
    expect(getNextRun(crontab)).toBe(nextRun);
  });

  it('keeps "L" in a list', () => {
    expect(getNextRun('0 0 30,L * *')).toBe('2026-12-30T00:00:00.000Z');
    expect(parseCrontab('0 0 30,L * *').fields.dayOfMonth.values).toEqual([30, 'L']);
  });

  it('refuses a crontab that is far too long, without expanding it', () => {
    expect(() => parseCrontab(`${'*,'.repeat(800_000)}* * * * *`)).toThrow('Crontab is too long.');
  });
});
