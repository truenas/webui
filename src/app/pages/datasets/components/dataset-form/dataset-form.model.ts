import { minimumPbkdf2Iterations } from 'app/constants/dataset.constants';
import { AclMode } from 'app/enums/acl-type.enum';
import {
  DatasetAclType,
  DatasetCaseSensitivity,
  DatasetChecksum,
  DatasetEncryptionType,
  DatasetPreset,
  DatasetSnapdev,
  DatasetSnapdir,
  DatasetSync,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting } from 'app/enums/deduplication-setting.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { inherit, WithInherit } from 'app/enums/with-inherit.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { Dataset } from 'app/interfaces/dataset.interface';
import { getFieldValue } from 'app/pages/datasets/components/dataset-form/utils/zfs-property.utils';
import { getUserProperty } from 'app/pages/datasets/utils/dataset.utils';
import { zfsResourceErrorFields } from 'app/services/dataset/zfs-resource.utils';

/** Name and Options: the new dataset's name and its preset. */
export interface NameAndOptionsModel {
  name: string;
  share_type: DatasetPreset;
}

/** The shares a SMB or multiprotocol preset can create along with the dataset. */
export interface DatasetPresetModel {
  create_smb: boolean;
  create_nfs: boolean;
  smb_name: string;
}

/** Quotas: create only, advanced mode only. */
export interface QuotasModel {
  refquota: number | null;
  refquota_warning: number;
  refquota_warning_inherit: boolean;
  refquota_critical: number;
  refquota_critical_inherit: boolean;
  refreservation: number | null;
  quota: number | null;
  quota_warning: number;
  quota_warning_inherit: boolean;
  quota_critical: number;
  quota_critical_inherit: boolean;
  reservation: number | null;
}

/** Encryption Options: create only. */
export interface EncryptionModel {
  inherit_encryption: boolean;
  encryption: boolean;
  encryption_type: DatasetEncryptionType;
  generate_key: boolean;
  key: string;
  passphrase: string;
  confirm_passphrase: string;
  pbkdf2iters: number;
}

/** Other Options: the ZFS properties. */
export interface OtherOptionsModel {
  comments: string;
  sync: WithInherit<DatasetSync>;
  compression: WithInherit<string>;
  atime: WithInherit<OnOff>;
  deduplication: WithInherit<DeduplicationSetting>;
  checksum: WithInherit<DatasetChecksum>;
  readonly: WithInherit<OnOff>;
  exec: WithInherit<OnOff>;
  snapdir: WithInherit<DatasetSnapdir>;
  snapdev: WithInherit<DatasetSnapdev>;
  copies: WithInherit<number>;
  recordsize: string;
  acltype: DatasetAclType;
  aclmode: AclMode;
  casesensitivity: DatasetCaseSensitivity;
  special_small_block_size: WithInherit<OnOff>;
  special_small_block_size_custom: number | null;
}

/**
 * The dataset form's one model. Each section renders one group of it, handed to it as a `FieldTree` input,
 * with its rules in the schema function exported next to it (see `docs/devs/signal-forms.md`). The group keys
 * keep each field's last path segment, and so its `data-test` id, as it was under `formControlName`.
 */
export interface DatasetFormModel {
  nameAndOptions: NameAndOptionsModel;
  preset: DatasetPresetModel;
  quotas: QuotasModel;
  encryption: EncryptionModel;
  otherOptions: OtherOptionsModel;
}

const quotaWarning = 80;
const quotaCritical = 95;

export function newQuotasModel(): QuotasModel {
  return {
    refquota: null,
    refquota_warning: quotaWarning,
    refquota_warning_inherit: true,
    refquota_critical: quotaCritical,
    refquota_critical_inherit: true,
    refreservation: null,
    quota: null,
    quota_warning: quotaWarning,
    quota_warning_inherit: true,
    quota_critical: quotaCritical,
    quota_critical_inherit: true,
    reservation: null,
  };
}

export function newDatasetFormModel(): DatasetFormModel {
  return {
    nameAndOptions: {
      name: '',
      share_type: DatasetPreset.Generic,
    },
    preset: {
      create_smb: true,
      create_nfs: true,
      smb_name: '',
    },
    quotas: newQuotasModel(),
    encryption: {
      inherit_encryption: true,
      encryption: true,
      encryption_type: DatasetEncryptionType.Default,
      generate_key: true,
      key: '',
      passphrase: '',
      confirm_passphrase: '',
      pbkdf2iters: minimumPbkdf2Iterations,
    },
    otherOptions: {
      comments: '',
      sync: inherit,
      compression: inherit,
      atime: inherit,
      deduplication: inherit,
      checksum: inherit,
      readonly: inherit,
      exec: inherit,
      snapdir: inherit,
      snapdev: inherit,
      copies: inherit,
      recordsize: inherit,
      acltype: DatasetAclType.Inherit,
      aclmode: AclMode.Inherit,
      casesensitivity: DatasetCaseSensitivity.Sensitive,
      special_small_block_size: inherit,
      special_small_block_size_custom: null,
    },
  };
}

/** Copies: a number, or Inherit under a parent when the value isn't set locally. */
function copiesValue(dataset: Dataset, parent: Dataset | undefined): WithInherit<number> {
  if (!parent) {
    return Number(dataset.copies.value);
  }

  if ([ZfsPropertySource.Default, ZfsPropertySource.Inherited].includes(dataset.copies.source)) {
    return inherit;
  }

  return dataset.copies.parsed;
}

/** Use Metadata (Special) VDEVs: Inherit, Off (0) or On with the threshold in bytes. */
function specialSmallBlockSize(
  dataset: Dataset,
  toBytes: (size: string) => number | null,
): Pick<OtherOptionsModel, 'special_small_block_size' | 'special_small_block_size_custom'> {
  const property = dataset.special_small_block_size;
  const isInherited = !property
    || property.source === ZfsPropertySource.Inherited
    || property.source === ZfsPropertySource.Default;

  if (isInherited) {
    return { special_small_block_size: inherit, special_small_block_size_custom: null };
  }

  const sizeInBytes = toBytes(property.value);
  if (sizeInBytes === 0) {
    return { special_small_block_size: OnOff.Off, special_small_block_size_custom: null };
  }
  if (sizeInBytes && sizeInBytes > 0) {
    return { special_small_block_size: OnOff.On, special_small_block_size_custom: sizeInBytes };
  }
  return { special_small_block_size: inherit, special_small_block_size_custom: null };
}

/**
 * The model for editing `dataset` under `parent` (none for a pool's root dataset): its name and its ZFS
 * properties, with Inherit for those it doesn't set itself. Built in one place, when the record loads.
 * `toBytes` parses a size like `16K` (`IxFormatterService.convertHumanStringToNum`).
 */
export function editDatasetFormModel(
  model: DatasetFormModel,
  dataset: Dataset,
  parent: Dataset | undefined,
  toBytes: (size: string) => number | null,
): DatasetFormModel {
  const comments = getUserProperty<string>(dataset, 'comments');

  return {
    ...model,
    nameAndOptions: {
      ...model.nameAndOptions,
      name: dataset.name,
    },
    otherOptions: {
      ...model.otherOptions,
      comments: comments?.source === ZfsPropertySource.Local ? comments.value : '',
      sync: getFieldValue(dataset.sync, parent),
      compression: getFieldValue(dataset.compression, parent),
      atime: getFieldValue(dataset.atime, parent),
      deduplication: getFieldValue(dataset.deduplication, parent),
      checksum: getFieldValue(dataset.checksum, parent),
      readonly: getFieldValue(dataset.readonly, parent),
      exec: getFieldValue(dataset.exec, parent),
      recordsize: getFieldValue(dataset.recordsize, parent),
      snapdir: getFieldValue(dataset.snapdir, parent),
      snapdev: getFieldValue(dataset.snapdev, parent),
      copies: copiesValue(dataset, parent),
      acltype: getFieldValue(dataset.acltype, parent) as DatasetAclType,
      aclmode: getFieldValue(dataset.aclmode, parent) as AclMode,
      casesensitivity: dataset.casesensitivity?.value,
      ...specialSmallBlockSize(dataset, toBytes),
    },
  };
}

/**
 * Where a backend field lands in the model. `SignalFormErrors` resolves a bare leaf name only at the top
 * level, and every field here sits in a group, so each leaf is mapped to its full path. The renames
 * `zfs.resource.*` needs (`dedup` → `deduplication`) are mapped through to the same paths.
 */
export const datasetFormFieldsMap: Record<string, string> = (() => {
  const model = newDatasetFormModel();
  const paths: Record<string, string> = {};
  for (const [group, fields] of Object.entries(model)) {
    for (const field of Object.keys(fields as object)) {
      paths[field] = `${group}.${field}`;
    }
  }
  for (const [apiField, field] of Object.entries(zfsResourceErrorFields)) {
    if (paths[field]) {
      paths[apiField] = paths[field];
    }
  }
  return paths;
})();
