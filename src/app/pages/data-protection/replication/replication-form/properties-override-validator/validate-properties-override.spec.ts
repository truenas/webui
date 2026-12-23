import {
  arePropertyOverridesValid,
} from 'app/pages/data-protection/replication/replication-form/properties-override-validator/validate-properties-override';

describe('arePropertyOverridesValid', () => {
  it('rejects an entry that is not one <property>=<value> pair', () => {
    expect(arePropertyOverridesValid(['foo=bar', 'foo=bar=bar'])).toBe(false);
    expect(arePropertyOverridesValid(['foo='])).toBe(false);
    expect(arePropertyOverridesValid(['=bar'])).toBe(false);
    expect(arePropertyOverridesValid(['foo'])).toBe(false);
  });

  it('accepts property overrides in the right format, and an empty list', () => {
    expect(arePropertyOverridesValid(['foo=bar', 'override=bar'])).toBe(true);
    expect(arePropertyOverridesValid([])).toBe(true);
  });
});
