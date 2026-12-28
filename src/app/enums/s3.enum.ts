import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';

export enum S3Access {
  ReadOnly = 'READONLY',
  WriteOnly = 'WRITEONLY',
  ReadWrite = 'READWRITE',
  Deny = 'DENY',
}

export const s3AccessLabels = new Map<S3Access, string>([
  [S3Access.ReadOnly, T('Read Only')],
  [S3Access.WriteOnly, T('Write Only')],
  [S3Access.ReadWrite, T('Read / Write')],
  [S3Access.Deny, T('Deny')],
]);

/**
 * The actions a grant may list instead of a preset: exactly what `READWRITE` allows. The S3 service refuses its
 * whole config over any other name, so owner-only actions such as releasing a legal hold are not here.
 * Not in `@truenas/api-client` 13.0.0's generated types yet (NAS-145334).
 */
export enum S3GrantAction {
  GetObject = 'GetObject',
  PutObject = 'PutObject',
  DeleteObject = 'DeleteObject',
  GetObjectTagging = 'GetObjectTagging',
  PutObjectTagging = 'PutObjectTagging',
  DeleteObjectTagging = 'DeleteObjectTagging',
  ListBucket = 'ListBucket',
  GetBucketLocation = 'GetBucketLocation',
  ListBucketMultipartUploads = 'ListBucketMultipartUploads',
  ListMultipartUploadParts = 'ListMultipartUploadParts',
  AbortMultipartUpload = 'AbortMultipartUpload',
  PutObjectRetention = 'PutObjectRetention',
  PutObjectLegalHold = 'PutObjectLegalHold',
  ListAllMyBuckets = 'ListAllMyBuckets',
  GetObjectAcl = 'GetObjectAcl',
  PutObjectAcl = 'PutObjectAcl',
  GetBucketAcl = 'GetBucketAcl',
  PutBucketAcl = 'PutBucketAcl',
  GetBucketPolicy = 'GetBucketPolicy',
}

/**
 * What the grant editor's Access select offers: a preset, or `Custom` for a grant that lists its own actions.
 * `Custom` is the form's only; the wire carries the action list in its place.
 */
export const s3GrantCustomAccess = 'CUSTOM';

export type S3GrantAccessChoice = S3Access | typeof s3GrantCustomAccess;

export const s3GrantAccessChoiceLabels = new Map<S3GrantAccessChoice, string>([
  ...s3AccessLabels,
  [s3GrantCustomAccess, T('Custom')],
]);

export enum S3PrincipalType {
  User = 'USER',
  Group = 'GROUP',
  Everyone = 'EVERYONE',
}

export const s3PrincipalTypeLabels = new Map<S3PrincipalType, string>([
  [S3PrincipalType.User, T('User')],
  [S3PrincipalType.Group, T('Group')],
  [S3PrincipalType.Everyone, T('Everyone')],
]);

/**
 * How the S3 service treats the filesystem permissions on a bucket's tree.
 * Which account an operation runs as is `S3ObjectOwnership`'s answer, not this one's.
 */
export enum S3PermissionsModel {
  S3 = 'S3',
  Multiprotocol = 'MULTIPROTOCOL',
}

export const s3PermissionsModelLabels = new Map<S3PermissionsModel, string>([
  [S3PermissionsModel.S3, T('S3')],
  [S3PermissionsModel.Multiprotocol, T('Multiprotocol')],
]);

/**
 * Where a bucket's objects live, chosen when it is created and fixed after.
 * `Bucket`: the bucket gets a new dataset and keeps its objects in its `s3data` directory.
 * `Dataset`: an existing dataset is served as it is, read-only over S3. Typically one that SMB or NFS
 * shares read-write.
 */
export enum S3BucketLayout {
  Bucket = 'BUCKET',
  Dataset = 'DATASET',
}

export const s3BucketLayoutLabels = new Map<S3BucketLayout, string>([
  [S3BucketLayout.Bucket, T('New Dataset')],
  [S3BucketLayout.Dataset, T('Existing Dataset (Read-only)')],
]);

/**
 * S3 Object Ownership: who owns an uploaded object and whether the bucket supports S3 ACLs.
 * A Multiprotocol bucket is always `ObjectWriter`; middleware folds it so.
 */
export enum S3ObjectOwnership {
  BucketOwnerEnforced = 'BUCKET_OWNER_ENFORCED',
  BucketOwnerPreferred = 'BUCKET_OWNER_PREFERRED',
  ObjectWriter = 'OBJECT_WRITER',
}

export const s3ObjectOwnershipLabels = new Map<S3ObjectOwnership, string>([
  [S3ObjectOwnership.BucketOwnerEnforced, T('Bucket Owner Enforced')],
  [S3ObjectOwnership.BucketOwnerPreferred, T('Bucket Owner Preferred')],
  [S3ObjectOwnership.ObjectWriter, T('Object Writer')],
]);

export enum S3Versioning {
  Off = 'OFF',
  Enabled = 'ENABLED',
  Suspended = 'SUSPENDED',
}

export const s3VersioningLabels = new Map<S3Versioning, string>([
  [S3Versioning.Off, T('Off')],
  [S3Versioning.Enabled, T('Enabled')],
  [S3Versioning.Suspended, T('Suspended')],
]);

export enum S3MultipartEtag {
  Composite = 'COMPOSITE',
  Minted = 'MINTED',
}

export const s3MultipartEtagLabels = new Map<S3MultipartEtag, string>([
  [S3MultipartEtag.Composite, T('Composite (S3 standard)')],
  [S3MultipartEtag.Minted, T('Minted (opaque token)')],
]);

export enum S3ObjectLockMode {
  Governance = 'GOVERNANCE',
  Compliance = 'COMPLIANCE',
}

export const s3ObjectLockModeLabels = new Map<S3ObjectLockMode, string>([
  [S3ObjectLockMode.Governance, T('Governance')],
  [S3ObjectLockMode.Compliance, T('Compliance')],
]);

export enum S3AuditOverflow {
  Drop = 'DROP',
  Backpressure = 'BACKPRESSURE',
}

export const s3AuditOverflowLabels = new Map<S3AuditOverflow, string>([
  [S3AuditOverflow.Drop, T('Drop the record')],
  [S3AuditOverflow.Backpressure, T('Answer the client with a retryable 503')],
]);

export enum S3LogLevel {
  Error = 'ERROR',
  Warning = 'WARNING',
  Notice = 'NOTICE',
  Info = 'INFO',
  Debug = 'DEBUG',
}

export const s3LogLevelLabels = new Map<S3LogLevel, string>([
  [S3LogLevel.Error, T('Error')],
  [S3LogLevel.Warning, T('Warning')],
  [S3LogLevel.Notice, T('Notice')],
  [S3LogLevel.Info, T('Info')],
  [S3LogLevel.Debug, T('Debug')],
]);

export enum S3TlsVersion {
  Tls12 = 'TLSv1.2',
  Tls13 = 'TLSv1.3',
}

export const s3TlsVersionLabels = new Map<S3TlsVersion, string>([
  [S3TlsVersion.Tls12, T('TLS 1.2')],
  [S3TlsVersion.Tls13, T('TLS 1.3')],
]);

export enum S3AccessKeyStatus {
  Enabled = 'ENABLED',
  Disabled = 'DISABLED',
  Expired = 'EXPIRED',
  UserMissing = 'USER_MISSING',
  SecretLost = 'SECRET_LOST',
}

export const s3AccessKeyStatusLabels = new Map<S3AccessKeyStatus, string>([
  [S3AccessKeyStatus.Enabled, T('Enabled')],
  [S3AccessKeyStatus.Disabled, T('Disabled')],
  [S3AccessKeyStatus.Expired, T('Expired')],
  [S3AccessKeyStatus.UserMissing, T('User Missing')],
  [S3AccessKeyStatus.SecretLost, T('Secret Lost')],
]);

/**
 * Sent as `audit` / `default_audit`: the literal `ALL`, or a list of audit action names.
 */
export const s3AuditAll = 'ALL';

/**
 * How the UI presents the audit mask choice. Not a middleware value.
 */
export enum S3AuditMode {
  Inherit = 'INHERIT',
  All = 'ALL',
  None = 'NONE',
  Selected = 'SELECTED',
}

export const s3AuditModeLabels = new Map<S3AuditMode, string>([
  [S3AuditMode.Inherit, T('Use service default')],
  [S3AuditMode.All, T('Audit all actions')],
  [S3AuditMode.None, T('Audit nothing')],
  [S3AuditMode.Selected, T('Audit selected actions')],
]);
