import { isValidCrontab } from 'app/modules/scheduler/utils/is-valid-crontab.utils';

describe('isValidCrontab', () => {
  it.each([
    '0 * * * *',
    '*/5 1,2 * * mon-fri',
    '0 0 L * *',
    '0 0 * * 7',
    '0 0 * jan,feb sun',
    '0 0 * * THU',
    '0 0 * MAR *',
    '  0  * * * * ',
    '*/15,30 * * * *',
    '0 0 * * 0,7',
  ])('accepts "%s"', (crontab) => {
    expect(isValidCrontab(crontab)).toBe(true);
  });

  it.each([
    '',
    '*',
    '1 2 3',
    '0 0 * * * *',
    '1 2 3 4 5 6 7',
    '60 * * * *',
    '0 24 * * *',
    '0 0 31 2 *',
    '0 0 * 13 *',
    '0 0 * * 8',
    'abc',
    '1,,2 * * * *',
    '1,60 * * * *',
    '@daily',
    '0 0 H * *',
    'H/5 * * * *',
    '0 0 1,H * *',
  ])('rejects "%s"', (crontab) => {
    expect(isValidCrontab(crontab)).toBe(false);
  });
});
