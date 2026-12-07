import { isUndefined, omitBy } from 'lodash-es';
import { truenasDbKeyLocation } from 'app/constants/truenas-db-key-location.constant';
import { CompressionType } from 'app/enums/compression-type.enum';
import { Direction } from 'app/enums/direction.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { LoggingLevel } from 'app/enums/logging-level.enum';
import { NetcatMode } from 'app/enums/netcat-mode.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { newOption } from 'app/interfaces/option.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';

/** General: name, direction, transport and how the task runs. */
export interface ReplicationGeneralModel {
  name: string;
  direction: Direction;
  transport: TransportMode;
  retries: number | null;
  logging_level: LoggingLevel;
  sudo: boolean;
  enabled: boolean;
}

/** Transport Options: the SSH connection, netcat and stream settings. */
export interface ReplicationTransportModel {
  ssh_credentials: number | typeof newOption | null;
  netcat_active_side: NetcatMode;
  netcat_active_side_listen_address: string | null;
  netcat_active_side_port_min: number | null;
  netcat_active_side_port_max: number | null;
  netcat_passive_side_connect_address: string | null;
  compression: CompressionType;
  speed_limit: number | null;
  large_block: boolean;
  compressed: boolean;
}

/** Source: what is replicated and which snapshots. */
export interface ReplicationSourceModel {
  source_datasets: string[];
  recursive: boolean;
  exclude: string[];
  properties: boolean;
  replicate: boolean;
  properties_override: string[];
  properties_exclude: string[];
  periodic_snapshot_tasks: number[];
  restrict_schedule: boolean;
  restrict_schedule_picker: string | null;
  restrict_schedule_begin: string;
  restrict_schedule_end: string;
  schema_or_regex: SnapshotNamingOption;
  naming_schema: string[];
  also_include_naming_schema: string[];
  name_regex: string | null;
  hold_pending_snapshots: boolean;
}

/** Destination: where it goes, its encryption and retention. */
export interface ReplicationTargetModel {
  target_dataset: string | null;
  readonly: ReadOnlyMode;
  encryption: boolean;
  encryption_inherit: boolean;
  encryption_key_format: EncryptionKeyFormat | null;
  encryption_key_generate: boolean;
  encryption_key_hex: string;
  encryption_key_passphrase: string;
  encryption_key_location_truenasdb: boolean;
  encryption_key_location: string;
  allow_from_scratch: boolean;
  retention_policy: RetentionPolicy;
  lifetime_value: number | null;
  lifetime_unit: LifetimeUnit | null;
}

/** Replication Schedule: when the task runs. */
export interface ReplicationScheduleModel {
  auto: boolean;
  schedule: boolean;
  schedule_picker: string | null;
  schedule_begin: string;
  schedule_end: string;
  only_matching_schedule: boolean;
}

/**
 * The replication form's one model. Each section renders one group of it, handed to it as a `FieldTree`
 * input, and exports the rules and the payload for that group (see `docs/devs/signal-forms.md`).
 */
export interface ReplicationFormModel {
  general: ReplicationGeneralModel;
  transport: ReplicationTransportModel;
  source: ReplicationSourceModel;
  target: ReplicationTargetModel;
  schedule: ReplicationScheduleModel;
}

export function newReplicationFormModel(): ReplicationFormModel {
  return {
    general: {
      name: '',
      direction: Direction.Push,
      transport: TransportMode.Ssh,
      retries: 5,
      logging_level: LoggingLevel.Default,
      sudo: false,
      enabled: true,
    },
    transport: {
      ssh_credentials: null,
      netcat_active_side: NetcatMode.Local,
      netcat_active_side_listen_address: null,
      netcat_active_side_port_min: null,
      netcat_active_side_port_max: null,
      netcat_passive_side_connect_address: null,
      compression: CompressionType.Disabled,
      speed_limit: null,
      large_block: true,
      compressed: true,
    },
    source: {
      source_datasets: [],
      recursive: false,
      exclude: [],
      properties: true,
      replicate: false,
      properties_override: [],
      properties_exclude: [],
      periodic_snapshot_tasks: [],
      restrict_schedule: false,
      restrict_schedule_picker: CronPresetValue.Daily,
      restrict_schedule_begin: '00:00',
      restrict_schedule_end: '23:59',
      schema_or_regex: SnapshotNamingOption.NamingSchema,
      naming_schema: [],
      also_include_naming_schema: [],
      name_regex: '',
      hold_pending_snapshots: false,
    },
    target: {
      target_dataset: null,
      readonly: ReadOnlyMode.Require,
      encryption: false,
      encryption_inherit: false,
      encryption_key_format: EncryptionKeyFormat.Hex,
      encryption_key_generate: true,
      encryption_key_hex: '',
      encryption_key_passphrase: '',
      encryption_key_location_truenasdb: true,
      encryption_key_location: '',
      allow_from_scratch: false,
      retention_policy: RetentionPolicy.None,
      lifetime_value: null,
      lifetime_unit: LifetimeUnit.Week,
    },
    schedule: {
      auto: true,
      schedule: false,
      schedule_picker: CronPresetValue.Daily,
      schedule_begin: '00:00',
      schedule_end: '23:59',
      only_matching_schedule: false,
    },
  };
}

/**
 * The model for a task being edited, built in one place. Each Reactive section used to patch its own group
 * from `ngOnChanges`, which ran again on every input change: switching Transport re-applied the stored SSH
 * connection (and asked about sudo again) and threw away edits made to the source.
 */
export function editReplicationFormModel(task: ReplicationTask): ReplicationFormModel {
  const record = omitBy(toFormModel(task), isUndefined) as unknown as Record<string, unknown>;
  const defaults = newReplicationFormModel();
  const usesTruenasKeyDb = task.encryption_key_location === truenasDbKeyLocation;
  const isHex = task.encryption_key_format === EncryptionKeyFormat.Hex;

  return {
    general: patchModelValue(defaults.general, {
      ...record,
      logging_level: task.logging_level || LoggingLevel.Default,
    }),
    transport: patchModelValue(defaults.transport, {
      ...record,
      ssh_credentials: task.ssh_credentials?.id || null,
      compression: task.compression || CompressionType.Disabled,
    }),
    source: patchModelValue(defaults.source, {
      ...record,
      periodic_snapshot_tasks: task.periodic_snapshot_tasks?.map((snapshotTask) => snapshotTask.id) || [],
      restrict_schedule: Boolean(task.restrict_schedule),
      properties_override: Object.entries(task.properties_override || {})
        .map(([key, value]) => `${key}=${String(value)}`),
      schema_or_regex: task.name_regex ? SnapshotNamingOption.NameRegex : SnapshotNamingOption.NamingSchema,
      ...(task.restrict_schedule
        ? {
            restrict_schedule_picker: scheduleToCrontab(task.restrict_schedule),
            restrict_schedule_begin: task.restrict_schedule.begin || '00:00',
            restrict_schedule_end: task.restrict_schedule.end || '23:59',
          }
        : {}),
    }),
    target: patchModelValue(defaults.target, {
      ...record,
      encryption_key_location_truenasdb: usesTruenasKeyDb || !task.encryption,
      encryption_key_location: usesTruenasKeyDb ? '' : (task.encryption_key_location || ''),
      ...(isHex
        ? { encryption_key_passphrase: '', encryption_key_hex: task.encryption_key || '', encryption_key_generate: false }
        : { encryption_key_passphrase: task.encryption_key || '', encryption_key_hex: '' }),
    }),
    schedule: patchModelValue(defaults.schedule, {
      ...record,
      schedule: Boolean(task.schedule),
      ...(task.schedule
        ? {
            schedule_picker: scheduleToCrontab(task.schedule),
            schedule_begin: task.schedule.begin || '00:00',
            schedule_end: task.schedule.end || '23:59',
          }
        : {}),
    }),
  };
}

/**
 * Where a middleware validation error lands. The API names fields flat (`replication_create.name`) and the
 * model groups them, so every field is mapped to its group, as the Reactive form handed each section's
 * group to `FormErrorHandlerService`. A name the form has no field for still goes to the error modal.
 */
export const replicationFormFieldsMap: Record<string, string> = Object.fromEntries(
  Object.entries(newReplicationFormModel()).flatMap(([group, fields]) => {
    return Object.keys(fields as object).map((field) => [field, `${group}.${field}`]);
  }),
);
