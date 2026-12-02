import { Params } from '@angular/router';
import { AuditService } from 'app/enums/audit.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { SearchQuery } from 'app/modules/forms/search-input/types/search-query.interface';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import { TableSort } from 'app/modules/tn-table/interfaces/table-sort.interface';
import { auditDisplayedColumns } from 'app/pages/audit/utils/audit-columns';
import {
  AuditUrlOptions, checkAuditUrlOptions, CheckedAuditUrlOptions, parseLegacyAuditSegment,
} from 'app/pages/audit/utils/audit-url-options.utils';

export const auditPagePath = '/system/audit';

export const defaultAuditService = AuditService.Middleware;
// Mirrors tn-table-pager's own default page size.
export const defaultAuditPageSize = 50;
export const defaultAuditPageNumber = 1;
export const defaultAuditSorting: TableSort<AuditEntry> = {
  propertyName: 'message_timestamp',
  direction: SortDirection.Desc,
  active: auditDisplayedColumns.indexOf('message_timestamp'),
};

/** What the Audit page shows. A field left out or `null` is the page's default. */
export interface AuditPageState {
  service?: AuditService | null;
  sorting?: Pick<TableSort<AuditEntry>, 'propertyName' | 'direction'> | null;
  pageNumber?: number | null;
  pageSize?: number | null;
  searchQuery?: SearchQuery<AuditEntry> | null;
}

export interface AuditLink {
  commands: string[];
  queryParams: Params;
}

/** A link to the Audit page showing `state`, for `[routerLink]` + `[queryParams]` or `router.navigate()`. */
export function auditLink(state: AuditPageState): AuditLink {
  return { commands: [auditPagePath], queryParams: auditQueryParams(state) };
}

/**
 * The query parameters for `state`, leaving out every value that is the page's default:
 * `service`, `sort` (the column, with a leading `-` when descending, as in middleware's `order_by`),
 * `page` and `size`, `search` (the basic search text) and `filters` (the advanced query's filters as
 * JSON). The filters are stored rather than the advanced query's text, whose property labels are
 * translated.
 */
export function auditQueryParams(state: AuditPageState): Params {
  const params: Params = {};
  if (state.service && state.service !== defaultAuditService) {
    params.service = state.service;
  }

  const sort = formatSort(state.sorting);
  if (sort && sort !== formatSort(defaultAuditSorting)) {
    params.sort = sort;
  }
  if (state.pageNumber && state.pageNumber !== defaultAuditPageNumber) {
    params.page = String(state.pageNumber);
  }
  if (state.pageSize && state.pageSize !== defaultAuditPageSize) {
    params.size = String(state.pageSize);
  }

  const query = state.searchQuery;
  if (query?.isBasicQuery && query.query) {
    params.search = query.query;
  }
  if (query?.isBasicQuery === false && query.filters?.length) {
    params.filters = JSON.stringify(query.filters);
  }
  return params;
}

/** Reads the parameters {@link auditQueryParams} writes, with the same per-field checks as a legacy link. */
export function readAuditQueryParams(params: Params): CheckedAuditUrlOptions {
  return checkAuditUrlOptions({
    service: params.service,
    sorting: parseSort(params.sort),
    pagination: { pageNumber: parseInteger(params.page), pageSize: parseInteger(params.size) },
    searchQuery: parseSearchQuery(params),
  } as AuditUrlOptions);
}

/** The query parameters equivalent to a legacy link's JSON segment. */
export function legacyAuditQueryParams(segment: string): Params {
  return auditQueryParams(parseLegacyAuditSegment(segment));
}

function formatSort(sorting: AuditPageState['sorting']): string | null {
  if (!sorting?.propertyName || !sorting.direction) {
    return null;
  }
  return (sorting.direction === SortDirection.Desc ? '-' : '') + String(sorting.propertyName);
}

function parseSort(value: unknown): AuditUrlOptions['sorting'] | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }
  const isDescending = value.startsWith('-');
  return {
    propertyName: (isDescending ? value.slice(1) : value) as keyof AuditEntry,
    direction: isDescending ? SortDirection.Desc : SortDirection.Asc,
  };
}

function parseInteger(value: unknown): number | undefined {
  return typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : undefined;
}

function parseSearchQuery({ search, filters }: Params): unknown {
  if (typeof filters === 'string') {
    try {
      return { isBasicQuery: false, filters: JSON.parse(filters) as unknown };
    } catch {
      return undefined;
    }
  }
  if (typeof search === 'string') {
    return { isBasicQuery: true, query: search };
  }
  return undefined;
}
