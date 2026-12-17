import {
  S3AuditMode,
  S3AuditOverflow,
  S3BucketLayout,
  S3MultipartEtag,
  S3ObjectLockMode,
  S3ObjectOwnership,
  S3PermissionsModel,
  S3Versioning,
  s3AuditAll,
} from 'app/enums/s3.enum';
import { S3AuditMask, S3Bucket } from 'app/interfaces/s3.interface';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { S3GrantRow, toS3GrantRow } from 'app/pages/sharing/s3/s3-grants-list/s3-grant-row';

export interface S3BucketFormModel {
  /** Create-time only: middleware refuses to change it later. */
  layout: S3BucketLayout;
  name: string;
  /** Where a new bucket's dataset is created. */
  parent_dataset: string;
  /** The existing dataset a new bucket serves, or the dataset an edited bucket is on. */
  dataset: string;
  owner: string;
  enabled: boolean;
  permissions_model: S3PermissionsModel;
  object_ownership: S3ObjectOwnership;
  grants: S3GrantRow[];
  versioning: S3Versioning;
  snapshot_versions: string[];
  snapshot_versions_max: number | null;
  object_lock: boolean;
  object_lock_default_mode: S3ObjectLockMode | null;
  object_lock_default_days: number | null;
  multipart_etag: S3MultipartEtag;
  audit_mode: S3AuditMode;
  audit_actions: string[];
  audit_overflow: S3AuditOverflow | null;
}

export const defaultSnapshotVersionsMax = 64;

export function newBucketModel(): S3BucketFormModel {
  return {
    layout: S3BucketLayout.Bucket,
    name: '',
    parent_dataset: '',
    dataset: '',
    owner: '',
    enabled: true,
    // The middleware defaults: S3 with Bucket Owner Enforced ownership, the pairing under which
    // the grants are the whole of the access control and a grantee needs no permissions on the dataset.
    // The right defaults for a form that hides both in basic mode.
    permissions_model: S3PermissionsModel.S3,
    object_ownership: S3ObjectOwnership.BucketOwnerEnforced,
    grants: [],
    versioning: S3Versioning.Off,
    snapshot_versions: [],
    snapshot_versions_max: defaultSnapshotVersionsMax,
    object_lock: false,
    object_lock_default_mode: null,
    object_lock_default_days: null,
    multipart_etag: S3MultipartEtag.Minted,
    audit_mode: S3AuditMode.Inherit,
    audit_actions: [],
    audit_overflow: null,
  };
}

export function editBucketModel(bucket: S3Bucket): S3BucketFormModel {
  const [auditMode, auditActions] = auditMaskToForm(bucket.audit);
  return patchModelValue(newBucketModel(), toFormModel({
    ...bucket,
    grants: bucket.grants.map((grant) => toS3GrantRow(grant)),
    audit_mode: auditMode,
    audit_actions: auditActions,
  }));
}

export function formToAuditMask(mode: S3AuditMode, actions: string[]): S3AuditMask | null {
  switch (mode) {
    case S3AuditMode.All:
      return s3AuditAll;
    case S3AuditMode.None:
      return [];
    case S3AuditMode.Selected:
      return actions;
    default:
      return null;
  }
}

function auditMaskToForm(mask: S3AuditMask | null): [S3AuditMode, string[]] {
  if (mask === null) {
    return [S3AuditMode.Inherit, []];
  }
  if (mask === s3AuditAll) {
    return [S3AuditMode.All, []];
  }
  if (!mask.length) {
    return [S3AuditMode.None, []];
  }
  return [S3AuditMode.Selected, mask];
}
