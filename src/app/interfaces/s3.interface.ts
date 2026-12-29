import {
  S3Access,
  S3AccessKeyStatus,
  S3AuditOverflow,
  S3BucketLayout,
  S3GrantAction,
  S3LogLevel,
  S3MultipartEtag,
  S3ObjectLockMode,
  S3ObjectOwnership,
  S3PermissionsModel,
  S3PrincipalType,
  S3TlsVersion,
  S3Versioning,
} from 'app/enums/s3.enum';
import { ApiTimestamp } from 'app/interfaces/api-date.interface';
import { SharingTierInfo } from 'app/interfaces/zfs-tier.interface';

/**
 * A list of audit action names, or the literal `ALL`.
 */
export type S3AuditMask = string[] | 'ALL';

export interface S3Grant {
  principal_type: S3PrincipalType;
  /**
   * uid of the user or gid of the group. `null` for `EVERYONE`.
   */
  xid: number | null;
  /**
   * A preset, or the exact actions the grant allows (at least one, none repeated).
   */
  access: S3Access | S3GrantAction[];
}

export interface S3GrantEntry extends S3Grant {
  /**
   * Resolved user or group name. Empty for `EVERYONE`.
   */
  name: string;
}

export interface S3Listener {
  address: string;
  port: number;
  tls: boolean;
}

export interface S3Config {
  id: number;
  /**
   * Refuses plaintext listeners. With no listeners, the default one on port 9000 is served over TLS too.
   */
  require_tls: boolean;
  /**
   * Lowest TLS version the TLS listeners accept.
   */
  tls_min_version: S3TlsVersion;
  listeners: S3Listener[];
  servers: number;
  certificate: number | null;
  region: string;
  log_level: S3LogLevel;
  default_audit: S3AuditMask;
  default_audit_overflow: S3AuditOverflow;
  global_grants: S3GrantEntry[];
  /**
   * Dataset name (not a mount point) under which buckets created through the S3 protocol get their
   * datasets. Must already exist. Empty means such CreateBucket requests are refused.
   */
  managed_root_dataset: string;
}

export interface S3ConfigUpdate extends Partial<Omit<S3Config, 'id' | 'global_grants'>> {
  global_grants?: S3Grant[];
}

export interface S3Bucket {
  id: number;
  name: string;
  /**
   * ZFS dataset name, e.g. `tank/buckets/photos`.
   */
  dataset: string;
  /**
   * Set at creation and fixed after.
   */
  layout: S3BucketLayout;
  enabled: boolean;
  owner: string;
  owner_uid: number;
  grants: S3GrantEntry[];
  permissions_model: S3PermissionsModel;
  object_ownership: S3ObjectOwnership;
  versioning: S3Versioning;
  snapshot_versions: string[];
  snapshot_versions_max: number;
  multipart_etag: S3MultipartEtag;
  object_lock: boolean;
  object_lock_default_mode: S3ObjectLockMode | null;
  object_lock_default_days: number | null;
  audit: S3AuditMask | null;
  audit_overflow: S3AuditOverflow | null;
  locked: boolean | null;
  /**
   * `null` when TrueNAS is unlicensed, tiering is disabled, or the pool has no SPECIAL vdev. Read only.
   */
  tier?: SharingTierInfo | null;
}

export interface S3BucketCreate extends Partial<Omit<S3Bucket, 'id' | 'owner_uid' | 'grants' | 'locked' | 'tier'>> {
  name: string;
  /**
   * With the `BUCKET` layout, a dataset that must not exist yet; omitted, it is created under the service's
   * `managed_root_dataset` and named after the bucket. With the `DATASET` layout, a required existing dataset.
   */
  dataset?: string;
  owner: string;
  grants?: S3Grant[];
}

export type S3BucketUpdate = Partial<Omit<S3BucketCreate, 'dataset' | 'layout'>>;

/**
 * A bucket no longer registered whose dataset still holds it, as `sharing.s3.recoverable_buckets` reads it from
 * the config backup on that dataset. Only the fields the recover form shows.
 */
export interface S3RecoverableBucket {
  name: string;
  dataset: string;
  owner: string;
  owner_uid: number;
}

/** One dataset to hand `sharing.s3.recover`, with the name and owner it should come back under if not its own. */
export interface S3RecoverBucket {
  dataset: string;
  name_override?: string | null;
  owner_override?: string | null;
}

/** `sharing.s3.recover`'s answer for one dataset: the bucket on success, the reason otherwise. */
export interface S3RecoveredBucket {
  dataset: string;
  bucket: S3Bucket | null;
  error: string | null;
}

export interface S3AccessKey {
  id: number;
  name: string;
  username: string | null;
  user_identifier: number | string;
  local: boolean;
  access_key: string;
  /**
   * Readable with `SHARING_S3_WRITE`, redacted otherwise. `null` when lost to a config restore.
   */
  secret: string | null;
  enabled: boolean;
  expires_at: ApiTimestamp | null;
  created_at: ApiTimestamp;
  /**
   * When the S3 service last accepted a request signed with this key. Reported at intervals, so a
   * recent request may be missing for a short time. `null` if never used. Read-only.
   */
  last_used_at: ApiTimestamp | null;
  /**
   * Whether the key may create and delete buckets through the S3 protocol. Requires the owning
   * account to hold `SHARING_S3_WRITE`, checked when turned on.
   */
  manage_buckets: boolean;
  status: S3AccessKeyStatus;
}

export interface S3AccessKeyCreate {
  name: string;
  username: string;
  enabled?: boolean;
  expires_at?: ApiTimestamp | null;
  access_key?: string | null;
  secret?: string | null;
  manage_buckets?: boolean;
}

export interface S3AccessKeyUpdate {
  name?: string;
  enabled?: boolean;
  expires_at?: ApiTimestamp | null;
  manage_buckets?: boolean;
  rotate?: boolean;
}
