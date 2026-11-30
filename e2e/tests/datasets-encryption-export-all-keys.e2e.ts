/**
 * Stories: an admin downloads every key under an encrypted pool from its root's Encryption card. The pool is this
 * spec's own one-disk stripe, key-encrypted over the API, since the shared pool is not encrypted. Checked against
 * `pool.dataset.export_key`. Keys are compared as booleans with a message, never `toBe(key)`, so a failure never
 * prints a key into the report.
 */
import { readFile } from 'node:fs/promises';
import { ensureKeyEncryptedDatasetPresent, exportDatasetKey } from '../fixtures/encryption';
import { ensureKeyEncryptedPoolPresent } from '../fixtures/pool';
import { ensurePoolAbsent, requireUnusedDisks } from '../fixtures/storage';
import { selectDataset } from '../flows/encryption';
import { encryptionCardLocators, exportAllKeysDialogLocators } from '../locators/encryption';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

const encryptedPool = 'e2e_export_all_keys';

/** A child that is its own key root, so the file has to hold a key other than the pool's. */
const childRoot = `${encryptedPool}/e2e_child_root`;

/** 64 hex characters, as middleware wants a raw key. Not one another spec seeds. */
const childKey = '0123456789abcdef'.repeat(4);

/** The download runs as a job behind the loader. */
const downloadTimeoutMs = 60_000;

test.beforeEach(async ({ api }) => {
  await ensurePoolAbsent(api, encryptedPool);
  await requireUnusedDisks(api, 1);
});

test.afterEach(async ({ api }) => {
  if (leavingTestData(`the pool ${encryptedPool}`)) {
    return;
  }

  await runCleanupSteps([
    [`remove the pool "${encryptedPool}"`, () => ensurePoolAbsent(api, encryptedPool)],
  ]);
});

test('Export All Keys on an encrypted pool\'s root downloads the root\'s key and every key root below it', async ({
  page, api,
}) => {
  await ensureKeyEncryptedPoolPresent(api, encryptedPool);
  await ensureKeyEncryptedDatasetPresent(api, childRoot, childKey);
  const dialog = exportAllKeysDialogLocators;

  await selectDataset(page, encryptedPool);
  await expect(page.locator(encryptionCardLocators.state)).toHaveText('Unlocked');
  await page.locator(encryptionCardLocators.exportAllKeys).click();
  await expect(page.locator(dialog.title)).toHaveText(`Keys for '${encryptedPool}' datasets`);

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: downloadTimeoutMs }),
    page.locator(dialog.download).click(),
  ]);
  await expect(page.locator(dialog.title)).toBeHidden();
  expect(download.suggestedFilename()).toBe(`dataset_${encryptedPool}_keys.json`);

  // Read from where Playwright put it rather than saved into the test output: the run's artifacts are published.
  const contents = JSON.parse(await readFile(await download.path(), 'utf8')) as Record<string, unknown>;
  const names = Object.keys(contents);
  expect(names).toHaveLength(2);
  expect(names).toEqual(expect.arrayContaining([encryptedPool, childRoot]));

  const poolKey = await exportDatasetKey(api, encryptedPool);
  expect(contents[encryptedPool] === poolKey, 'the file holds a key for the pool other than its own').toBe(true);
  expect(contents[childRoot] === childKey, 'the file holds a key for the child other than its own').toBe(true);
});
