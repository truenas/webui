import { timeOptionTestId } from 'app/modules/forms/ix-forms/constants/time-option-test-id.constant';

describe('timeOptionTestId', () => {
  it('is the same whatever format the label is in', () => {
    expect(timeOptionTestId({ label: '01:00', value: '01:00' })).toBe('01:00:00');
    expect(timeOptionTestId({ label: '01:00 AM', value: '01:00' })).toBe('01:00:00');
  });
});
