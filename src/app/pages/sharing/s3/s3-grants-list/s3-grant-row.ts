import { hidden, required, SchemaPathTree } from '@angular/forms/signals';
import {
  S3Access, S3GrantAccessChoice, S3GrantAction, S3PrincipalType, s3GrantCustomAccess,
} from 'app/enums/s3.enum';
import { S3Grant, S3GrantEntry } from 'app/interfaces/s3.interface';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';

/**
 * A grant row in a signal form model. The signal forms counterpart of `S3GrantFormGroup`, which the
 * Reactive bucket form keeps until it is migrated.
 */
export interface S3GrantRow {
  principal_type: S3PrincipalType;
  /** uid or gid of the principal. Hidden, and so neither validated nor sent, for `EVERYONE`. */
  xid: number | null;
  /** Resolved principal name for display only. Never submitted. */
  name: string;
  /** A preset, or `CUSTOM` when the grant lists its own actions in `actions`. */
  access: S3GrantAccessChoice;
  /** The actions a `CUSTOM` grant allows. Hidden, and so not validated, for a preset. */
  actions: S3GrantAction[];
}

export function toS3GrantRow(grant?: S3GrantEntry): S3GrantRow {
  const access = grant?.access ?? S3Access.ReadOnly;
  const isCustom = Array.isArray(access);
  return {
    principal_type: grant?.principal_type ?? S3PrincipalType.User,
    xid: grant?.xid ?? null,
    name: grant?.name ?? '',
    access: isCustom ? s3GrantCustomAccess : access,
    actions: isCustom ? [...access] : [],
  };
}

/**
 * The rules for one grant row: `applyEach(path.grants, s3GrantRowRules)`. A row's validity never depends
 * on a field that is not shown.
 */
export function s3GrantRowRules(row: SchemaPathTree<S3GrantRow>): void {
  required(row.principal_type);
  hidden(row.xid, { when: ({ valueOf }) => valueOf(row.principal_type) === S3PrincipalType.Everyone });
  required(row.xid);
  required(row.access);
  hidden(row.actions, { when: ({ valueOf }) => valueOf(row.access) !== s3GrantCustomAccess });
  requiredList(row.actions);
}

export function s3GrantRowsToGrants(rows: S3GrantRow[]): S3Grant[] {
  return rows.map((row) => ({
    principal_type: row.principal_type,
    xid: row.principal_type === S3PrincipalType.Everyone ? null : row.xid,
    access: row.access === s3GrantCustomAccess ? row.actions : row.access,
  }));
}
