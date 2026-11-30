/**
 * Stories: from the Usage card of a dataset nothing uses, an admin creates an SMB share and an NFS share on it; the
 * card then says the dataset is shared and its Manage link opens that protocol's share list. The form must open on
 * the dataset's path, and the share is read back from `sharing.smb.query` / `sharing.nfs.query` by that path. Both
 * services are stopped before and after, since what Save asks next depends on it.
 */
import { firstValueFrom, timeout } from 'rxjs';
import { ensureNfsServiceStopped, ensureNfsShareAbsent, findNfsShare } from '../fixtures/nfs';
import { ensureSmbServiceStopped } from '../fixtures/smb';
import { datasetMountPath, ensureDatasetAbsent, ensureDatasetPresent } from '../fixtures/storage';
import { selectDatasetNode } from '../flows/dataset-tree';
import { goToDatasets } from '../flows/navigation';
import { saveNfsShareForm } from '../flows/nfs';
import { saveShareForm } from '../flows/smb';
import { datasetUsageLocators } from '../locators/dataset-usage';
import { nfsLocators } from '../locators/nfs';
import { smbLocators } from '../locators/smb';
import type { E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

const smbLeaf = 'e2e_usage_smb';
const nfsLeaf = 'e2e_usage_nfs';

/** How long the panel may take to open the form, and the card to catch up with a save. */
const settleTimeoutMs = 30_000;

/** The SMB shares on `path`. By path, because the form names the share itself. */
async function smbSharesOn(api: E2eApiClient, path: string): Promise<{ id: number; name: string }[]> {
  const shares = await firstValueFrom(
    api.api.query('sharing.smb.query', [['path', '=', path]]).pipe(timeout(30_000)),
  );
  return shares.map((share) => ({ id: share.id, name: share.name }));
}

async function removeEverything(api: E2eApiClient, pool: string): Promise<void> {
  const smbPath = datasetMountPath(`${pool}/${smbLeaf}`);
  await runCleanupSteps([
    ['stop the SMB service', () => ensureSmbServiceStopped(api)],
    ['stop the NFS service', () => ensureNfsServiceStopped(api)],
    [`remove the SMB shares on ${smbPath}`, async () => {
      for (const share of await smbSharesOn(api, smbPath)) {
        await firstValueFrom(api.api.call('sharing.smb.delete', [share.id]).pipe(timeout(30_000)));
      }
    }],
    [`remove the NFS share on ${pool}/${nfsLeaf}`, () => ensureNfsShareAbsent(api, datasetMountPath(`${pool}/${nfsLeaf}`))],
    [`remove the dataset ${pool}/${smbLeaf}`, () => ensureDatasetAbsent(api, `${pool}/${smbLeaf}`)],
    [`remove the dataset ${pool}/${nfsLeaf}`, () => ensureDatasetAbsent(api, `${pool}/${nfsLeaf}`)],
  ]);
}

test.beforeEach(async ({ api, pool }) => {
  await removeEverything(api, pool);
});

test.afterEach(async ({ api, pool }) => {
  if (leavingTestData(`the datasets ${smbLeaf} and ${nfsLeaf} on ${pool}, and the shares on them`)) {
    return;
  }

  await removeEverything(api, pool);
});

test('Create SMB Share on the Usage card shares the dataset, and Manage SMB Shares opens the list', async ({
  page, api, pool,
}) => {
  const dataset = `${pool}/${smbLeaf}`;
  const path = datasetMountPath(dataset);
  await ensureDatasetPresent(api, dataset);

  await goToDatasets(page);
  await selectDatasetNode(page, dataset);
  await page.locator(datasetUsageLocators.createSmbShare).click();
  await expect(page.locator(smbLocators.form.path)).toHaveValue(path, { timeout: settleTimeoutMs });
  await saveShareForm(page);

  await expect.poll(() => smbSharesOn(api, path)).toHaveLength(1);

  const manage = page.locator(datasetUsageLocators.manageSmbShares);
  await expect(manage).toBeVisible({ timeout: settleTimeoutMs });
  await expect(page.locator(datasetUsageLocators.createSmbShare)).toBeHidden();
  await manage.click();
  await expect(page).toHaveURL(/\/sharing\/smb$/);
});

test('Create NFS Share on the Usage card shares the dataset, and Manage NFS Shares opens the list', async ({
  page, api, pool,
}) => {
  const dataset = `${pool}/${nfsLeaf}`;
  const path = datasetMountPath(dataset);
  await ensureDatasetPresent(api, dataset);

  await goToDatasets(page);
  await selectDatasetNode(page, dataset);
  await page.locator(datasetUsageLocators.createNfsShare).click();
  await expect(page.locator(nfsLocators.form.path)).toHaveValue(path, { timeout: settleTimeoutMs });
  await saveNfsShareForm(page);

  await expect.poll(async () => (await findNfsShare(api, path))?.path).toBe(path);

  const manage = page.locator(datasetUsageLocators.manageNfsShares);
  await expect(manage).toBeVisible({ timeout: settleTimeoutMs });
  await expect(page.locator(datasetUsageLocators.createNfsShare)).toBeHidden();
  await manage.click();
  await expect(page).toHaveURL(/\/sharing\/nfs$/);
});
