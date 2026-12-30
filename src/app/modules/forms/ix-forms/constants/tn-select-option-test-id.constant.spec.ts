import { TnSelectOption } from '@truenas/ui-components';
import {
  optionTestIdByKebabLabel,
  optionTestIdByLabel,
  optionTestIdByValue,
  timeOptionTestId,
} from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';

describe('tn-select option test id keys', () => {
  const nfsv3 = { label: 'NFSv3', value: 'NFSV3' } as TnSelectOption;

  it('optionTestIdByLabel returns the label as is', () => {
    expect(optionTestIdByLabel(nfsv3)).toBe('NFSv3');
  });

  it('optionTestIdByKebabLabel kebab-cases the label with lodash', () => {
    expect(optionTestIdByKebabLabel(nfsv3)).toBe('nf-sv-3');
  });

  it('timeOptionTestId is the same whatever format the label is in', () => {
    expect(timeOptionTestId({ label: '01:00', value: '01:00' } as TnSelectOption)).toBe('01:00:00');
    expect(timeOptionTestId({ label: '01:00 AM', value: '01:00' } as TnSelectOption)).toBe('01:00:00');
  });

  describe('optionTestIdByValue', () => {
    it('returns a primitive value, so a mixed-case label does not split the id', () => {
      expect(optionTestIdByValue(nfsv3)).toBe('NFSV3');
      expect(optionTestIdByValue({ label: 'Two', value: 2 } as TnSelectOption)).toBe(2);
    });

    it('returns undefined for an object value', () => {
      expect(optionTestIdByValue({ label: 'Pool', value: { id: 1 } } as TnSelectOption)).toBeUndefined();
    });
  });
});
