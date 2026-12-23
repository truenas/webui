import { DatasetSource } from 'app/enums/dataset.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { ScheduleMethod } from 'app/enums/schedule-method.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { newOption } from 'app/interfaces/option.interface';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';

export const defaultNamingSchema = 'auto-%Y-%m-%d_%H-%M';

/** What and Where: the source, the destination and how the task gets there. */
export interface WhatAndWhereModel {
  exist_replication: number | null;

  source_datasets_from: DatasetSource | null;
  ssh_credentials_source: number | typeof newOption | null;
  source_datasets: string[];
  recursive: boolean;
  custom_snapshots: boolean;
  schema_or_regex: SnapshotNamingOption;
  naming_schema: string;
  name_regex: string;

  target_dataset_from: DatasetSource | null;
  ssh_credentials_target: number | typeof newOption | null;
  target_dataset: string | null;
  encryption: boolean;
  encryption_inherit: boolean;
  encryption_key_format: EncryptionKeyFormat | null;
  encryption_key_generate: boolean;
  encryption_key_hex: string;
  encryption_key_passphrase: string;
  encryption_key_location_truenasdb: boolean;
  encryption_key_location: string;

  transport: TransportMode;
  sudo: boolean;
  name: string;
}

/** When: the schedule, and how long snapshots are kept. */
export interface WhenModel {
  schedule_method: ScheduleMethod;
  schedule_picker: string;
  readonly: boolean;
  source_lifetime_value: number | null;
  source_lifetime_unit: LifetimeUnit;
  retention_policy: RetentionPolicy;
  lifetime_value: number | null;
  lifetime_unit: LifetimeUnit;
}

/**
 * The wizard's one model. Each step renders one group of it, handed to it as a `FieldTree` input, and its
 * rules come from the schema function exported next to it (see `docs/devs/signal-forms.md`).
 */
export interface ReplicationWizardModel {
  whatAndWhere: WhatAndWhereModel;
  when: WhenModel;
}

export function newWhatAndWhereModel(): WhatAndWhereModel {
  return {
    exist_replication: null,

    source_datasets_from: null,
    ssh_credentials_source: null,
    source_datasets: [],
    recursive: false,
    custom_snapshots: false,
    schema_or_regex: SnapshotNamingOption.NamingSchema,
    naming_schema: defaultNamingSchema,
    name_regex: '',

    target_dataset_from: null,
    ssh_credentials_target: null,
    target_dataset: null,
    encryption: false,
    encryption_inherit: false,
    encryption_key_format: null,
    encryption_key_generate: true,
    encryption_key_hex: '',
    encryption_key_passphrase: '',
    encryption_key_location_truenasdb: true,
    encryption_key_location: '',

    transport: TransportMode.Ssh,
    sudo: false,
    name: '',
  };
}

export function newReplicationWizardModel(): ReplicationWizardModel {
  return {
    whatAndWhere: newWhatAndWhereModel(),
    when: {
      schedule_method: ScheduleMethod.Cron,
      schedule_picker: CronPresetValue.Daily,
      readonly: true,
      source_lifetime_value: 2,
      source_lifetime_unit: LifetimeUnit.Week,
      retention_policy: RetentionPolicy.Source,
      lifetime_value: 2,
      lifetime_unit: LifetimeUnit.Week,
    },
  };
}
