import { AuditService } from 'app/enums/audit.enum';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import {
  AuditUrlOptions, checkAuditUrlOptions, CheckedAuditUrlOptions, parseLegacyAuditSegment,
} from 'app/pages/audit/utils/audit-url-options.utils';

function checkFilters(filters: unknown): ReturnType<typeof checkAuditUrlOptions>['searchQuery'] {
  return checkAuditUrlOptions({
    searchQuery: { isBasicQuery: false, filters },
  } as AuditUrlOptions).searchQuery;
}

const noOptions: CheckedAuditUrlOptions = {
  pageSize: null, pageNumber: null, sorting: null, searchQuery: null, service: null,
};

describe('parseLegacyAuditSegment', () => {
  it('reads every field of a well-formed segment', () => {
    const segment = JSON.stringify({
      service: 'SMB',
      sorting: { propertyName: 'username', direction: 'asc', active: 4 },
      pagination: { pageNumber: 3, pageSize: 20 },
      searchQuery: { isBasicQuery: true, query: 'bob' },
    });

    expect(parseLegacyAuditSegment(segment)).toEqual({
      service: AuditService.Smb,
      // The index comes from the table's columns, not from the link.
      sorting: { propertyName: 'username', direction: SortDirection.Asc, active: 1 },
      pageNumber: 3,
      pageSize: 20,
      searchQuery: { isBasicQuery: true, query: 'bob' },
    });
  });

  it('reads a truncated segment as no options', () => {
    expect(parseLegacyAuditSegment('{"pagination":{"pageNumber":3,"pageSi')).toEqual(noOptions);
  });

  it.each(['null', '[]', '"x"', '1'])('reads a segment that is not an object as no options: %s', (segment) => {
    expect(parseLegacyAuditSegment(segment)).toEqual(noOptions);
  });
});

describe('checkAuditUrlOptions', () => {
  describe('advanced search filters', () => {
    it('keeps conditions, OR and AND groups and nested lists', () => {
      const filters = [
        ['username', '=', 'bob'],
        ['OR', [[['event', '=', 'AUTHENTICATION']], [['service', 'in', ['SMB', 'SUDO']]]]],
        ['AND', [['username', '~', 'a'], ['event', '!=', 'LOGOUT']]],
        [['username', '^', 'r']],
        ['message_timestamp', '>', 1733011200],
        ['message_timestamp', 'in', [1733011200, 1733097600]],
        ['username', '=', null],
      ];

      expect(checkFilters(filters)).toEqual({ isBasicQuery: false, filters });
    });

    it('keeps an empty list', () => {
      expect(checkFilters([])).toEqual({ isBasicQuery: false, filters: [] });
    });

    it.each([
      ['a non-array element', [1]],
      ['a string element', ['username']],
      ['a condition with no comparator', [['username']]],
      ['a condition with a non-string comparator', [['username', 1, 'bob']]],
      ['a condition with a non-string property', [[1, '=', 'bob']]],
      ['an OR group without a list', [['OR', 'x']]],
      ['an OR group with a malformed member', [['OR', [[['username', '=', 'a']], [2]]]]],
      ['a malformed element after a good one', [['username', '=', 'bob'], null]],
      ['a non-numeric date value', [['message_timestamp', '>', 'x']]],
      ['a date value out of range', [['message_timestamp', '>', 1e20]]],
      ['a non-numeric date in a list', [['message_timestamp', 'in', [1733011200, 'x']]]],
      ['an object value', [['username', '=', { toString: 1 }]]],
      ['an object in a value list', [['username', 'in', ['bob', {}]]]],
    ])('drops the search query with %s', (_, filters) => {
      expect(checkFilters(filters)).toBeNull();
    });

    it('drops the search query when filters is not a list', () => {
      expect(checkFilters({ 0: ['username', '=', 'bob'] })).toBeNull();
    });
  });
});
