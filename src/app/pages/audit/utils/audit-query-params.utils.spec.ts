import { AuditService } from 'app/enums/audit.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { SearchQuery } from 'app/modules/forms/search-input/types/search-query.interface';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import {
  auditLink, auditQueryParams, defaultAuditSorting, legacyAuditQueryParams, readAuditQueryParams,
} from 'app/pages/audit/utils/audit-query-params.utils';

describe('auditQueryParams', () => {
  it('leaves out every value that is the default', () => {
    expect(auditQueryParams({
      service: AuditService.Middleware,
      sorting: defaultAuditSorting,
      pageNumber: 1,
      pageSize: 50,
      searchQuery: { isBasicQuery: true, query: '' },
    })).toEqual({});
  });

  it('writes the values that differ from the defaults', () => {
    expect(auditQueryParams({
      service: AuditService.Smb,
      sorting: { propertyName: 'username', direction: SortDirection.Asc },
      pageNumber: 2,
      pageSize: 100,
      searchQuery: { isBasicQuery: true, query: 'bob' },
    })).toEqual({
      service: 'SMB', sort: 'username', page: '2', size: '100', search: 'bob',
    });
  });

  it('writes a descending sort with a leading dash', () => {
    expect(auditQueryParams({ sorting: { propertyName: 'event', direction: SortDirection.Desc } }))
      .toEqual({ sort: '-event' });
  });

  it('writes an advanced query\'s filters as JSON', () => {
    expect(auditQueryParams({
      searchQuery: { isBasicQuery: false, filters: [['event_data.file.path', '=', '/mnt/tank/share']] },
    })).toEqual({ filters: '[["event_data.file.path","=","/mnt/tank/share"]]' });
  });

  it('leaves out an advanced query with no filters', () => {
    expect(auditQueryParams({ searchQuery: { isBasicQuery: false, filters: [] } })).toEqual({});
  });
});

describe('auditLink', () => {
  it('points to the Audit page with the query params', () => {
    expect(auditLink({ service: AuditService.Smb })).toEqual({
      commands: ['/system/audit'],
      queryParams: { service: 'SMB' },
    });
  });
});

describe('readAuditQueryParams', () => {
  it('reads no params as no options', () => {
    expect(readAuditQueryParams({})).toEqual({
      pageSize: null, pageNumber: null, sorting: null, searchQuery: null, service: null,
    });
  });

  it('reads every param', () => {
    expect(readAuditQueryParams({
      service: 'SMB', sort: '-username', page: '2', size: '100', search: 'bob',
    })).toEqual({
      service: AuditService.Smb,
      sorting: { propertyName: 'username', direction: SortDirection.Desc, active: 1 },
      pageNumber: 2,
      pageSize: 100,
      searchQuery: { isBasicQuery: true, query: 'bob' },
    });
  });

  it('reads the filters it wrote, including a value with characters a path cannot hold', () => {
    const searchQuery: SearchQuery<AuditEntry> = {
      isBasicQuery: false,
      filters: [['event_data.file.path', '=', '/mnt/tank/a;b?c#d (1)']],
    };

    expect(readAuditQueryParams(auditQueryParams({ searchQuery })).searchQuery).toEqual(searchQuery);
  });

  it.each([
    ['an unknown service', { service: 'BOGUS' }],
    ['an unsortable column', { sort: 'event_data' }],
    ['a page that is not a positive integer', { page: '0' }],
    ['a size that is not a number', { size: 'x' }],
    ['a fractional page', { page: '1.5' }],
    ['a repeated page', { page: ['2', '3'] }],
    ['filters that are not JSON', { filters: '[["username","=",' }],
    ['filters the search input cannot show', { filters: '[1]' }],
  ])('drops %s', (_, params) => {
    expect(Object.values(readAuditQueryParams(params)).every((value) => value === null)).toBe(true);
  });
});

describe('legacyAuditQueryParams', () => {
  it('converts a legacy JSON segment to query params, dropping defaults', () => {
    expect(legacyAuditQueryParams(JSON.stringify({
      sorting: { propertyName: 'message_timestamp', direction: 'desc', active: 2 },
      pagination: { pageSize: 100, pageNumber: 1 },
      service: 'SUDO',
      searchQuery: { isBasicQuery: false, filters: [['username', '=', 'bob']] },
    }))).toEqual({
      service: 'SUDO',
      size: '100',
      filters: '[["username","=","bob"]]',
    });
  });

  it('converts a segment it cannot read to no params', () => {
    expect(legacyAuditQueryParams('{"service":"SM')).toEqual({});
  });
});
