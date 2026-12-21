/**
 * S3 preconditions and cleanup, over the API.
 *
 * Buckets and access keys go through the UI, since that is what the journeys test. This provides the rest: a
 * pool, the bucket's dataset, the owning account, and a stopped S3 service so the "Start S3 Service" prompt is
 * deterministic. Entry shapes are named off the directory, as `fixtures/storage.ts` does, to follow the types.
 */
import type { CallParams, CallResponse, QueryEntity } from '@truenas/api-client';
import { firstValueFrom, timeout } from 'rxjs';
import { ensureServiceRunning, ensureServiceStopped, queryService, type ServiceState } from './services';
import type { E2eApiClient, E2eApiDirectory } from '../support/api/client';
import { readTimeoutMs, slowCallTimeoutMs } from '../support/timeouts';

export type S3BucketEntry = QueryEntity<E2eApiDirectory['call'], 'sharing.s3.query'>;
export type S3AccessKeyEntry = QueryEntity<E2eApiDirectory['call'], 's3.accesskey.query'>;
/** What `s3.accesskey.create` answers: the entry plus its secret, which queries no longer return. */
export type S3AccessKeyWithSecret = CallResponse<E2eApiDirectory, 's3.accesskey.create'>;
/**
 * The service's TLS requirement. `@truenas/api-client` 16.0.3 predates both fields (truenas/middleware#20505), so
 * they are added here until a release declares them, as `src/app/interfaces/s3.interface.ts` does.
 */
interface S3TlsSettings {
  require_tls?: boolean;
  tls_min_version?: 'TLSv1.2' | 'TLSv1.3';
}
export type S3ConfigEntry = CallResponse<E2eApiDirectory, 's3.config'> & S3TlsSettings;
type S3ConfigUpdate = CallParams<E2eApiDirectory, 's3.update'>[0] & S3TlsSettings;

/**
 * Middleware's name for the service; the UI calls it "S3". Renamed from
 * `truenas_s3` in middleware #19674 (2026-09-10), so an appliance older than
 * that has no `s3` row and the journeys cannot run against it.
 */
export const s3ServiceName = 's3';

export async function findS3Bucket(client: E2eApiClient, name: string): Promise<S3BucketEntry | undefined> {
  // `query`, not `queryOne` — absence is an ordinary answer here.
  const [bucket] = await firstValueFrom(
    client.api.query('sharing.s3.query', [['name', '=', name]]).pipe(timeout(readTimeoutMs)),
  );

  return bucket;
}

export interface S3BucketSpec {
  name: string;
  /** Dataset the bucket's own dataset is created under. */
  parentDataset: string;
  owner: string;
  /**
   * Applied with `sharing.s3.update` once the bucket exists, whether it was just
   * created or already there. Turning versioning on needs `S3_VERSIONING`, and
   * middleware never lets it return to OFF through an update.
   */
  versioning?: 'ENABLED' | 'SUSPENDED';
  /** Snapshot name patterns, applied with {@link versioning}. */
  snapshotVersions?: string[];
}

/**
 * Creates a bucket over the API if absent, for journeys that start from one —
 * editing, toggling, deleting. Middleware creates `<parent>/<name>` with it.
 */
export async function ensureS3BucketPresent(client: E2eApiClient, bucket: S3BucketSpec): Promise<void> {
  if (!await findS3Bucket(client, bucket.name)) {
    await firstValueFrom(
      client.api.call('sharing.s3.create', [{
        name: bucket.name,
        dataset: `${bucket.parentDataset}/${bucket.name}`,
        owner: bucket.owner,
      }]).pipe(timeout(slowCallTimeoutMs)),
    );
  }

  if (!bucket.versioning) {
    return;
  }

  const created = await findS3Bucket(client, bucket.name);
  if (!created) {
    throw new Error(`bucket "${bucket.name}" is absent straight after it was created`);
  }
  await firstValueFrom(
    client.api.call('sharing.s3.update', [created.id, {
      versioning: bucket.versioning,
      snapshot_versions: bucket.snapshotVersions ?? [],
    }]).pipe(timeout(slowCallTimeoutMs)),
  );
}

/** Removes a bucket by name, if present. Its dataset stays; see `ensureDatasetAbsent`. */
export async function ensureS3BucketAbsent(client: E2eApiClient, name: string): Promise<void> {
  const bucket = await findS3Bucket(client, name);
  if (!bucket) {
    return;
  }

  await firstValueFrom(
    client.api.call('sharing.s3.delete', [bucket.id]).pipe(timeout(slowCallTimeoutMs)),
  );
}

/**
 * Leaves a bucket's dataset behind with no bucket on it — the state the Recover panel starts from.
 *
 * Created and then deleted over the API: `sharing.s3.delete` keeps the dataset, its objects and the config backup
 * middleware wrote to `.truenas_s3/config_backup.json` when the bucket was saved, which is what a recovery reads.
 * A bucket of that name still registered is deleted too, so this also turns a leftover from a failed run back
 * into an orphan.
 */
export async function ensureS3BucketOrphaned(client: E2eApiClient, bucket: S3BucketSpec): Promise<void> {
  await ensureS3BucketPresent(client, bucket);
  await ensureS3BucketAbsent(client, bucket.name);
}

export async function findS3AccessKeys(client: E2eApiClient, username: string): Promise<S3AccessKeyEntry[]> {
  return firstValueFrom(
    client.api.query('s3.accesskey.query', [['username', '=', username]]).pipe(timeout(readTimeoutMs)),
  );
}

export interface S3AccessKeySpec {
  name: string;
  username: string;
}

/**
 * Creates an access key over the API, for journeys that start from one.
 *
 * Always creates, never adopts: the entry `create` returns is the only one
 * that carries the secret, and a test comparing secrets after a rotation needs
 * it. A key of that name still present means the caller's cleanup did not
 * run, which is worth failing on rather than papering over.
 */
export async function provisionS3AccessKey(
  client: E2eApiClient,
  key: S3AccessKeySpec,
): Promise<S3AccessKeyWithSecret> {
  const [existing] = await firstValueFrom(
    client.api
      .query('s3.accesskey.query', [['name', '=', key.name], ['username', '=', key.username]])
      .pipe(timeout(readTimeoutMs)),
  );
  if (existing) {
    throw new Error(
      `Access key "${key.name}" for ${key.username} already exists; the spec's cleanup should have removed it.`,
    );
  }

  return firstValueFrom(
    client.api.call('s3.accesskey.create', [{ name: key.name, username: key.username }])
      .pipe(timeout(slowCallTimeoutMs)),
  );
}

/**
 * Removes every access key belonging to a user.
 *
 * Runs before the user is deleted: a key outlives its account (middleware nulls
 * `username` instead), which would leave an orphan behind and a "no longer
 * exists" row in the list for the next run to trip over.
 */
export async function ensureS3AccessKeysAbsent(client: E2eApiClient, username: string): Promise<void> {
  const keys = await findS3AccessKeys(client, username);

  for (const key of keys) {
    await firstValueFrom(
      client.api.call('s3.accesskey.delete', [key.id]).pipe(timeout(slowCallTimeoutMs)),
    );
  }
}

/** The S3 service row, or undefined when the query returns nothing. */
export async function queryS3Service(client: E2eApiClient): Promise<ServiceState | undefined> {
  return queryService(client, s3ServiceName);
}

/**
 * Brings the S3 service to running, for the journeys about that state: the
 * card's header toggle, and a bucket saved without the start prompt.
 *
 * Only ever called with a bucket already present: the service serves buckets
 * and is not started by the fixtures on an appliance that has none.
 */
export async function ensureS3ServiceRunning(client: E2eApiClient): Promise<void> {
  await ensureServiceRunning(
    client,
    s3ServiceName,
    'S3 service did not start; the journey cannot begin from a running service.',
  );
}

/**
 * Returns the S3 service to stopped and not-auto-starting.
 *
 * Load-bearing, as for SMB: saving the first bucket raises "Start S3 Service"
 * only while the service is stopped, and the dialog's auto-start toggle
 * defaults to on. Left running, the next run silently exercises a different
 * path — no prompt at all — while still reporting green. The protocol itself
 * lives in `fixtures/services.ts`.
 */
export async function ensureS3ServiceStopped(client: E2eApiClient): Promise<void> {
  await ensureServiceStopped(
    client,
    s3ServiceName,
    'S3 service did not stop; the next run will not see the start-service prompt.',
  );
}

/**
 * Resets the service configuration a journey leaves alone: no listeners, and the UI certificate.
 *
 * The form saves back whatever is stored, so a leftover listener or developer's certificate would make the
 * assertion about the appliance, not the journey. `s3.update` replaces listeners outright but the form appends
 * to the stored ones, so "exactly one listener" only means something from none.
 */
export async function resetS3ListenersAndCertificate(client: E2eApiClient): Promise<void> {
  await firstValueFrom(
    client.api.call('s3.update', [{ listeners: [], certificate: null }]).pipe(timeout(slowCallTimeoutMs)),
  );
}

/**
 * Lets the service serve plaintext, so that with no listeners it serves plain HTTP on port 9000. Middleware turns
 * the requirement on for a new install.
 */
export async function allowS3Plaintext(client: E2eApiClient): Promise<void> {
  const update: S3ConfigUpdate = { require_tls: false };
  await firstValueFrom(client.api.call('s3.update', [update]).pipe(timeout(slowCallTimeoutMs)));
}

/** The service configuration as middleware holds it. */
export async function readS3Config(client: E2eApiClient): Promise<S3ConfigEntry> {
  return firstValueFrom(client.api.call('s3.config').pipe(timeout(readTimeoutMs)));
}

/**
 * Sets the service's managed root dataset over the API, or clears it with an
 * empty string.
 */
export async function setS3ManagedRootDataset(client: E2eApiClient, dataset: string): Promise<void> {
  await firstValueFrom(
    client.api.call('s3.update', [{ managed_root_dataset: dataset }]).pipe(timeout(slowCallTimeoutMs)),
  );
}

/**
 * Puts the service configuration back the way `readS3Config` found it.
 *
 * Only the settings the service form edits. `global_grants` is an entry shape
 * on the way out (with a resolved `name`) and a plain grant on the way in, so
 * it is trimmed; audit settings are licence-gated and left alone.
 */
export async function restoreS3Config(client: E2eApiClient, config: S3ConfigEntry): Promise<void> {
  const update: S3ConfigUpdate = {
    require_tls: config.require_tls,
    tls_min_version: config.tls_min_version,
    listeners: config.listeners ?? [],
    servers: config.servers,
    certificate: config.certificate ?? null,
    region: config.region,
    log_level: config.log_level,
    global_grants: (config.global_grants ?? []).map((grant) => ({
      principal_type: grant.principal_type,
      xid: grant.xid,
      access: grant.access,
    })),
  };
  await firstValueFrom(client.api.call('s3.update', [update]).pipe(timeout(slowCallTimeoutMs)));
}
