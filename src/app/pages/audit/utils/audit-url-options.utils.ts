import { AuditService } from 'app/enums/audit.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { QueryFilters } from 'app/interfaces/query-api.interface';
import { SearchQuery } from 'app/modules/forms/search-input/types/search-query.interface';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import { TablePagination } from 'app/modules/tn-table/interfaces/table-pagination.interface';
import { TableSort } from 'app/modules/tn-table/interfaces/table-sort.interface';
import { auditDisplayedColumns, sortableAuditColumns } from 'app/pages/audit/utils/audit-columns';

// The search properties `AuditSearchComponent` declares with `dateProperty()`.
const dateAuditColumns: (keyof AuditEntry)[] = ['message_timestamp'];

/**
 * The audit options as a link carried them before they moved to query parameters: one JSON path
 * segment, `/system/audit/{"service":"SMB",...}`. Nothing here is checked yet.
 */
export interface AuditUrlOptions {
  service?: AuditService;
  sorting?: Pick<TableSort<AuditEntry>, 'propertyName' | 'direction'>;
  pagination?: TablePagination;
  searchQuery?: SearchQuery<AuditEntry>;
}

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
 * the page uses its default for it. Advanced search filters are checked for what the search input
 * needs to display them: their shape, literal values, and Unix seconds on a date column. Middleware
 * rejects any other bad value and the table shows that error.
 */
export function checkAuditUrlOptions(options: AuditUrlOptions): CheckedAuditUrlOptions {
  return {
    pageSize: readPositiveInteger(options.pagination?.pageSize),
    pageNumber: readPositiveInteger(options.pagination?.pageNumber),
    sorting: readSorting(options.sorting),
    searchQuery: readSearchQuery(options.searchQuery),
    service: readService(options.service),
  };
}

/** Reads the JSON path segment of a legacy link. Anything that is not a JSON object reads as no options. */
export function parseLegacyAuditSegment(segment: string): CheckedAuditUrlOptions {
  let parsed: unknown;
  try {
    parsed = JSON.parse(segment);
  } catch {
    parsed = null;
  }

  const isObject = Boolean(parsed) && typeof parsed === 'object' && !Array.isArray(parsed);
  return checkAuditUrlOptions((isObject ? parsed : {}) as AuditUrlOptions);
}

function readService(value: unknown): AuditService | null {
  return Object.values(AuditService).includes(value as AuditService) ? value as AuditService : null;
}

function readPositiveInteger(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) > 0 ? value as number : null;
}

function readSorting(value: unknown): TableSort<AuditEntry> | null {
  const sorting = value as { propertyName?: unknown; direction?: unknown } | null | undefined;
  const propertyName = sorting?.propertyName as keyof AuditEntry;
  const direction = sorting?.direction as SortDirection;
  if (!sortableAuditColumns.includes(propertyName) || !Object.values(SortDirection).includes(direction)) {
    return null;
  }

  // A link names the column; its index is the table's own and is not read from the link.
  return { propertyName, direction, active: auditDisplayedColumns.indexOf(propertyName) };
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
 * group, or a nested list. A condition's value is a literal or a list of them, and on a date column
 * Unix seconds, since the search input formats those as dates.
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
    return typeof element[0] === 'string' && isConditionValue(element[0], element[2]);
  }
  return isFilterList(element);
}

function isConditionValue(property: string, value: unknown): boolean {
  const isValue = dateAuditColumns.includes(property as keyof AuditEntry) ? isUnixSeconds : isLiteral;
  return Array.isArray(value) ? value.every(isValue) : isValue(value);
}

function isLiteral(value: unknown): boolean {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

function isUnixSeconds(value: unknown): boolean {
  return typeof value === 'number' && !Number.isNaN(new Date(value * 1000).getTime());
}
