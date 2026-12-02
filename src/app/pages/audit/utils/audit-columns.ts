import { AuditEntry } from 'app/interfaces/audit/audit.interface';

// Frozen so an index taken from it at module scope stays valid — the declared `string[]` type is
// kept for tn-table's `displayedColumns` input.
export const auditDisplayedColumns: string[] = Object.freeze([
  'service', 'username', 'message_timestamp', 'event', 'event_data',
]) as string[];

/** The columns `audit-list.component.html` marks `[sortable]`. */
export const sortableAuditColumns: (keyof AuditEntry)[] = ['service', 'username', 'message_timestamp', 'event'];
