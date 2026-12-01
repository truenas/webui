import { AuditService } from 'app/enums/audit.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { QueryFilters } from 'app/interfaces/query-api.interface';
import { SearchQuery } from 'app/modules/forms/search-input/types/search-query.interface';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import { TableSort } from 'app/modules/tn-table/interfaces/table-sort.interface';
import { AuditUrlOptions } from 'app/services/url-options.service';

const sortableAuditColumns: (keyof AuditEntry)[] = ['service', 'username', 'message_timestamp', 'event'];

export interface CheckedAuditUrlOptions {
  pageSize: number | null;
  pageNumber: number | null;
  sorting: TableSort<AuditEntry> | null;
  searchQuery: SearchQuery<AuditEntry> | null;
  service: AuditService | null;
}

/**
 * The audit options a link carries, each kept only when it has the shape the page expects and
 * `null` otherwise. A link may be cut off or edited by hand, so a field that fails is dropped and
 * the page uses its default for it. Advanced search filters are checked for shape only, since the
 * search input cannot display a malformed one; middleware rejects bad values and the table shows that error.
 */
export function checkAuditUrlOptions(options: AuditUrlOptions<AuditEntry>): CheckedAuditUrlOptions {
  return {
    pageSize: readPositiveInteger(options.pagination?.pageSize),
    pageNumber: readPositiveInteger(options.pagination?.pageNumber),
    sorting: readSorting(options.sorting),
    searchQuery: readSearchQuery(options.searchQuery),
    service: readService(options.service),
  };
}

function readService(value: unknown): AuditService | null {
  return Object.values(AuditService).includes(value as AuditService) ? value as AuditService : null;
}

function readPositiveInteger(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : null;
}

function readSorting(value: unknown): TableSort<AuditEntry> | null {
  const sorting = value as { propertyName?: unknown; direction?: unknown; active?: unknown } | null | undefined;
  const propertyName = sorting?.propertyName as keyof AuditEntry;
  const direction = sorting?.direction as SortDirection;
  if (!sortableAuditColumns.includes(propertyName) || !Object.values(SortDirection).includes(direction)) {
    return null;
  }

  // Nothing on the audit page reads `active`; it is kept so a valid link round-trips unchanged.
  const active = Number.isInteger(sorting?.active) ? sorting?.active as number : null;
  return { propertyName, direction, active };
}

function readSearchQuery(value: unknown): SearchQuery<AuditEntry> | null {
  const query = value as { isBasicQuery?: unknown; query?: unknown; filters?: unknown } | null | undefined;
  if (query?.isBasicQuery === true && typeof query.query === 'string') {
    return { isBasicQuery: true, query: query.query };
  }
  if (query?.isBasicQuery === false && isFilterList(query.filters)) {
    return { isBasicQuery: false, filters: query.filters as QueryFilters<AuditEntry> };
  }
  return null;
}

/**
 * Follows the shapes `QueryParserService.formatFiltersToQuery()` walks, which throws on anything else:
 * a list whose every element is a condition `[property, comparator, value]`, an `['OR' | 'AND', list]`
 * group, or a nested list.
 */
function isFilterList(value: unknown): boolean {
  return Array.isArray(value) && value.every(isFilterElement);
}

function isFilterElement(element: unknown): boolean {
  if (!Array.isArray(element)) {
    return false;
  }
  if (typeof element[0] === 'string' && ['OR', 'AND'].includes(element[0].toUpperCase())) {
    return isFilterList(element[1]);
  }
  if (element.length === 3 && typeof element[1] === 'string') {
    return typeof element[0] === 'string';
  }
  return isFilterList(element);
}
