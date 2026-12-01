/**
 * The Usage card on a dataset's details panel (`ix-usage-card`, once titled Roles), for whichever dataset the tree
 * has selected. It renders only while the dataset has something to say: a consumer, or no share yet.
 *
 * Every link is an `<a>` with `tnTestIdType="link"`, so each id is `link-<testId>`.
 */
export const datasetUsageLocators = {
  /** On a dataset nothing uses. Opens the SMB share form with Path set to the dataset's mountpoint. */
  createSmbShare: '[data-test="link-create-smb-share"]',
  /** On a dataset nothing uses. Opens the NFS share form with Path set to the dataset's mountpoint. */
  createNfsShare: '[data-test="link-create-nfs-share"]',
  /** Beside "Dataset is shared via SMB as …". Opens `/sharing/smb`. */
  manageSmbShares: '[data-test="link-manage-smb-shares"]',
  /** Beside "Dataset is shared via NFS". Opens `/sharing/nfs`. */
  manageNfsShares: '[data-test="link-manage-nfs-shares"]',
} as const;
