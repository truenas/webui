import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';

export const helptextSharingS3 = {
  nameTooltip: T('Bucket name following the S3 rules: 3 to 63 characters of lowercase letters, digits, dots and \
 hyphens, starting and ending with a letter or digit.'),
  parentDatasetTooltip: T('The bucket gets a new dataset of its own under this dataset, named after the bucket. \
 Objects live in the <i>s3data</i> directory under it.'),
  layoutTooltip: T('<b>New Dataset</b>: the bucket gets a new dataset of its own and is read-write over S3.<br>\
 <b>Existing Dataset (Read-only)</b>: an existing dataset is served as it is, read-only over S3, while SMB or NFS\
 can keep sharing it read-write. Versioning, object lock and snapshot versions are not available.'),
  existingDatasetTooltip: T('The dataset to serve. Its whole contents are listed as objects, and S3 clients can\
 only read them.'),
  existingDatasetHint: T('Served read-only over S3.'),
  ownerTooltip: T('Account that owns the bucket. The owner bypasses the grants and owns the <i>s3data</i> \
 directory when the S3 service creates it.'),
  enabledTooltip: T('Whether the bucket is served. Toggling restarts the S3 service.'),
  permissionsModelTooltip: T('<b>S3</b>: the S3 service is the only door to the dataset. Its filesystem \
 permissions are ignored, and the grants decide access.<br>\
 <b>Multiprotocol</b>: SMB or NFS share the tree, so its filesystem ACL is enforced for S3 callers as well as the \
 grants. S3 ACLs are not supported on such a bucket.'),
  objectOwnershipTooltip: T('Who owns an uploaded object, and whether the bucket supports S3 ACLs.<br>\
 <b>Bucket Owner Enforced</b>: the owner owns every object and ACLs are disabled, so the grants are the whole of \
 the bucket\'s access control and a grantee needs no permissions on the dataset.<br>\
 <b>Bucket Owner Preferred</b>: the owner owns objects uploaded with the bucket-owner-full-control ACL; any other \
 upload is owned by the account that wrote it.<br>\
 <b>Object Writer</b>: the account that uploads an object owns it and may grant access to it through ACLs.'),
  objectOwnershipMultiprotocolHint: T('A Multiprotocol bucket always runs as the object writer, with S3 ACLs off: \
 the other protocols\' users own the filesystem permissions.'),
  grantsTooltip: T('Who may access the bucket and how, beyond its owner. A <b>Deny</b> grant refuses every \
 operation for the principal and outranks the owner.'),
  grantActionsTooltip: T('The grant allows exactly these actions and nothing more. Owner-only actions, such as\
 releasing a legal hold or bypassing governance retention, cannot be granted.'),
  globalGrantsTooltip: T('Grants that apply to every bucket. A <b>Deny</b> here suspends the principal everywhere.'),
  versioningTooltip: T('Keep previous versions of objects. Object lock keeps versioning enabled.'),
  versioningLockedHint: T('Kept enabled while object lock is on.'),
  versioningOneWayLockedHint: T('Object lock keeps versioning on for as long as this bucket exists. Object\
 lock cannot be turned off either, so this cannot be changed.'),
  versioningOneWayHint: T('Versioning cannot be turned off once it has been on: the versions the bucket\
 already holds would go unreachable. Suspend it to stop new versions while keeping those, or force it off below,\
 which destroys them.'),
  snapshotVersionsTooltip: T('Patterns over the names of the bucket dataset\'s ZFS snapshots, with <i>*</i> and \
 <i>?</i> as the only wildcards. Every matching snapshot serves each object\'s state as a read-only version. \
 Independent of versioning: works whether it is on or off. Leave empty to serve no snapshots.'),
  snapshotVersionsMaxTooltip: T('How many of the newest matching snapshots one version listing consults.'),
  multipartEtagTooltip: T('<b>Minted</b>, the default, gives the object an opaque token and skips the MD5 pass \
 over every part that the standard construction costs. Choose <b>Composite</b> where a client writing the bucket \
 reads multipart ETags and expects the S3 standard construction.'),
  objectLockTooltip: T('Protect objects from being overwritten or deleted for a retention period, as backup \
 targets expect. Turns on versioning, which object lock requires.'),
  objectLockVersioningHint: T('Object lock is built on versioning, which this system is not licensed for.'),
  objectLockLatchedHint: T('Object lock cannot be turned off once it has been enabled.'),
  objectLockPermanentWarning: T('Object lock is permanent once saved: it cannot be turned off, and the bucket\
 keeps versioning and its version history for as long as it exists.'),
  objectLockMultiprotocolHint: T('Not available with the Multiprotocol permissions model: another protocol could \
 rewrite a locked object.'),
  objectLockDefaultModeTooltip: T('Retention mode applied to new objects. <b>Compliance</b> cannot be shortened or \
 removed by anyone for the retention period. <b>Governance</b> can be overridden by users with the special \
 permission. Leave empty for no default rule.'),
  objectLockDefaultDaysTooltip: T('Retention period of the default object lock rule in days.'),
  auditTooltip: T('Which S3 actions on this bucket are recorded in the audit log.'),
  auditOverflowTooltip: T('What an audited request gets when no audit record slot is free.'),
  auditLicenseHint: T('Auditing the S3 service requires an Enterprise license.'),

  requireTlsTooltip: T('Serve every listen address over TLS, with the certificate below. Plaintext addresses cannot\
 be saved while this is on. Changing it restarts the service when no listen addresses are set.'),
  tlsMinVersionTooltip: T('Lowest TLS version the TLS listen addresses accept. <b>TLS 1.3</b> refuses TLS 1.2\
 clients.'),
  listenersTooltip: T('Where the S3 service listens. Leave empty to listen on every address on port 9000, over TLS\
 while <b>Require TLS</b> is on and in plaintext otherwise. Changing it restarts the service.'),
  listenerTlsTooltip: T('Serve this address over TLS with the certificate below. Always on while <b>Require TLS</b>\
 is on.'),
  certificateTooltip: T('Certificate served by the TLS listeners. Leave empty to use the UI certificate, so a \
 renewal or a change there reaches the S3 service too.'),
  serversTooltip: T('Number of servers handling the listen addresses, at most twelve and no more than the system \
 has CPUs. Each server carries its own connection pool and buffering, so more of them cost memory.'),
  regionTooltip: T('Region name echoed to clients. Leave empty to accept whatever a client signs for.'),
  logLevelTooltip: T('Least serious log record the S3 service keeps. <b>Info</b> adds one record per request.'),
  defaultAuditTooltip: T('Actions audited on every bucket that does not set its own audit mask.'),
  managedRootDatasetTooltip: T('Dataset under which a bucket created by an S3 client (CreateBucket) gets a\
 dataset of its own, named after the bucket. The dataset must already exist. Leave empty to refuse\
 CreateBucket requests. Buckets added here choose their own parent dataset.'),

  accessKeyNameTooltip: T('Human-readable name for the access key.'),
  accessKeyUsernameTooltip: T('Account the access key belongs to. The S3 service runs requests signed with this \
 key as that account.'),
  accessKeyEnabledTooltip: T('A disabled key is refused by the S3 service.'),
  accessKeyManageBucketsTooltip: T('Let clients signing with this key create and delete buckets through the S3\
 protocol. The account must hold the SHARING_S3_WRITE role. Creating needs a managed root dataset on the S3\
 service. Other keys of the same account are not affected.'),

  deleteBucketMessage: T('The bucket\'s dataset and every object in it are left in place.\
 The S3 service simply stops serving them. Use Recover to register the bucket again later.'),

  recoverWarning: T('A recovered bucket comes back exactly as it was configured, grants included. Stored\
 object ACLs also take effect again, and the users and groups they name may since have been reused.'),
  recoverNameTooltip: T('The name the bucket is registered under. Change it when another bucket has since\
 taken the original name.'),
  recoverOwnerTooltip: T('The account that owns the bucket. Change it when the original owner no longer\
 exists on this system or now belongs to someone else.'),
  recoverEmpty: T('No recoverable buckets were found. Only mounted datasets that held a bucket and are not\
 used by another bucket are listed.'),
  deletedBucketNameError: T('A deleted bucket is on this dataset.'),
  deletedBucketMessage: T('Its objects and configuration are still on the dataset. Recover the bucket to register\
 it again, or choose another name.'),

  forceDisableVersioningMessage: T('Every earlier version of every object in this bucket, and every delete\
 marker, is destroyed. Version history stops being served at once, and the S3 service reclaims the space in the\
 background. This cannot be undone: turning versioning back on later starts a new history rather than restoring\
 this one. The snapshot version patterns are cleared as well, so snapshots stop being served as versions until\
 they are set again. The S3 service restarts to apply the change, so requests are interrupted briefly.'),
  forceDisableVersioningConfirm: T('I understand that the version history of this bucket will be destroyed.'),
  forceDisableVersioningObjectLock: T('A bucket with object lock keeps its version history for as long\
 as the bucket exists.'),
  forceDisableVersioningSuccess: T('Versioning is off and the version history is being reclaimed.'),
};
