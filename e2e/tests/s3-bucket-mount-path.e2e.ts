/**
 * Story: an administrator types a parent dataset's mount path, `/mnt/<pool>/<dataset>/`, rather than picking it from
 * the tree, and the bucket is created under that dataset; `/mnt` alone is refused with a message saying what to enter.
 *
 * Only an appliance shows the dataset middleware actually creates from what was typed; the unit spec mocks the create.
 */
import { ensureS3BucketAbsent, ensureS3ServiceStopped, findS3Bucket } from '../fixtures/s3';
import { ensureDatasetAbsent, ensureDatasetPresent } from '../fixtures/storage';
import { ensureUserAbsent, ensureUserPresent } from '../fixtures/users';
import { createPlainS3Bucket, openBucketCreator, typeBucketParentDataset } from '../flows/s3';
import { s3BucketLocators } from '../locators/s3';
import type { E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

/** Distinct from the other S3 specs' names; see `s3-bucket-management.e2e.ts`. */
const owner = 'mountpathowner';
const parentDataset = 'e2e_s3_mount_path';
const bucket = 'e2e-s3-mount-path';

async function cleanUp(api: E2eApiClient, pool: string): Promise<void> {
  await runCleanupSteps([
    ['stop the S3 service', () => ensureS3ServiceStopped(api)],
    ['remove the bucket', () => ensureS3BucketAbsent(api, bucket)],
    ['delete the parent dataset', () => ensureDatasetAbsent(api, `${pool}/${parentDataset}`)],
    ['delete the owner', () => ensureUserAbsent(api, owner)],
  ]);
}

test.beforeEach(async ({ api, pool }) => {
  await cleanUp(api, pool);
  await ensureDatasetPresent(api, `${pool}/${parentDataset}`);
  await ensureUserPresent(api, owner);
});

test.afterEach(async ({ api, pool }) => {
  if (leavingTestData(`bucket "${bucket}", dataset "${parentDataset}" and user "${owner}"`)) {
    return;
  }
  await cleanUp(api, pool);
});

test('an admin types a mount path, with a trailing slash, as the parent dataset', async ({ page, api, pool }) => {
  await createPlainS3Bucket(page, { name: bucket, parentDataset: `/mnt/${pool}/${parentDataset}/`, owner });

  expect(await findS3Bucket(api, bucket)).toMatchObject({
    layout: 'BUCKET',
    dataset: `${pool}/${parentDataset}/${bucket}`,
  });
});

test('an admin is told /mnt itself is not a parent dataset', async ({ page }) => {
  const { form } = s3BucketLocators;
  await openBucketCreator(page);
  await page.locator(form.name).fill(bucket);
  await typeBucketParentDataset(page, '/mnt');

  await expect(page.locator(form.parentDatasetField))
    .toContainText('Enter a dataset such as tank/data, or pick one from the tree.');
  await expect(page.locator(form.save)).toBeDisabled();
});
