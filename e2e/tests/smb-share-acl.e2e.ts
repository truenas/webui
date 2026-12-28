/**
 * Stories: the two ACL actions in an SMB share's row menu. Edit Share ACL adds and removes an entry, checked via
 * `sharing.smb.getacl`, and won't save an incomplete one; Edit Filesystem ACL saves one entry on the share's path,
 * checked via `filesystem.getacl` (the editor itself is another story). The dataset uses the SMB preset so its NFSv4
 * ACL is non-trivial; a trivial one would open the editor on a preset picker instead of the entries.
 */
import { findUserAclEntries } from '../fixtures/permissions';
import {
  ensureSmbShareAbsent, ensureSmbSharePresent, everyoneSid, readSmbShareAcl, setSmbShareAclWithUser,
  type SmbShareAce,
} from '../fixtures/smb';
import {
  datasetMountPath, ensureDatasetAbsent, ensureSmbDatasetPresent, findMixedAclChildren,
} from '../fixtures/storage';
import { ensureSmbUserPresent, ensureUserAbsent, findUser } from '../fixtures/users';
import { addAclUserEntry, saveAcl } from '../flows/permissions';
import {
  addShareAclUserEntry, openShareAclForm, openShareActions, openShareFilesystemAcl, removeShareAclEntry, saveShareAcl,
} from '../flows/smb';
import { permissionsLocators } from '../locators/permissions';
import { smbLocators } from '../locators/smb';
import type { E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

/** The share every story acts on. */
const share = 'e2e_acl_share';

/** A share on the pool's root, where Edit Filesystem ACL is not offered. */
const rootShare = 'e2e_acl_root_share';

/** Under the shared pool, made with the SMB preset. */
const datasetLeaf = 'e2e_acl_smb_ds';

/** The user every entry names. The share ACL picker lists SMB users only. */
const smbUser = {
  username: 'e2e_acl_user',
  /** Meets the appliance's complexity rules; not a credential of any real account. */
  password: 'E2E-Acl-Passw0rd!',
};

/** The uid the appliance gave {@link smbUser}, which is what both kinds of ACL store. */
async function smbUserUid(api: E2eApiClient): Promise<number> {
  const uid = (await findUser(api, smbUser.username))?.uid;
  if (typeof uid !== 'number') {
    throw new Error(`User "${smbUser.username}" was created but cannot be found.`);
  }

  return uid;
}

/** Whether a share ACL entry names the user with `uid`. */
function namesUser(entry: SmbShareAce, uid: number): boolean {
  return entry.ae_who_id?.id_type === 'USER' && entry.ae_who_id.id === uid;
}

/** The share ACL entries that name the user with `uid`. */
function entriesFor(acl: SmbShareAce[], uid: number): SmbShareAce[] {
  return acl.filter((entry) => namesUser(entry, uid));
}

// The user is created once for the file: it only stands in for ACL entries
// here, and each one costs middleware about a second to create and another to
// delete. A failed test restarts the worker, which runs afterAll and then
// beforeAll again, so a retry still starts clean.
test.beforeAll(async ({ api }) => {
  await ensureSmbUserPresent(api, smbUser);
});

test.beforeEach(async ({ api, pool }) => {
  const dataset = `${pool}/${datasetLeaf}`;

  await ensureSmbShareAbsent(api, share);
  await ensureSmbShareAbsent(api, rootShare);
  // Absent first, so every story starts from the ACL the preset gives.
  await ensureDatasetAbsent(api, dataset);
  await ensureSmbDatasetPresent(api, dataset);
  await ensureSmbSharePresent(api, { name: share, path: datasetMountPath(dataset) });
});

test.afterEach(async ({ api, pool }) => {
  const dataset = `${pool}/${datasetLeaf}`;
  if (leavingTestData(`shares "${share}" and "${rootShare}" and dataset "${dataset}"`)) {
    return;
  }

  // Shares before the dataset they point at, and the user only after the file,
  // so no ACL is left naming an account that no longer exists.
  await runCleanupSteps([
    [`remove share ${share}`, () => ensureSmbShareAbsent(api, share)],
    [`remove share ${rootShare}`, () => ensureSmbShareAbsent(api, rootShare)],
    [`remove dataset ${dataset}`, () => ensureDatasetAbsent(api, dataset)],
  ]);
});

test.afterAll(async ({ api }) => {
  if (leavingTestData(`user "${smbUser.username}"`)) {
    return;
  }

  await runCleanupSteps([
    [`remove user ${smbUser.username}`, () => ensureUserAbsent(api, smbUser.username)],
  ]);
});

test('an entry added in Edit Share ACL is what the appliance stores', async ({ page, api }) => {
  const uid = await smbUserUid(api);

  // Without this the assertion below could pass on an entry that was already there.
  expect(entriesFor(await readSmbShareAcl(api, share), uid)).toEqual([]);

  await openShareAclForm(page, share);
  await addShareAclUserEntry(page, {
    username: smbUser.username,
    permission: 'FULL',
    type: 'ALLOWED',
  });
  await saveShareAcl(page);

  expect(entriesFor(await readSmbShareAcl(api, share), uid)).toEqual([
    expect.objectContaining({ ae_perm: 'FULL', ae_type: 'ALLOWED' }),
  ]);
});

test('an entry removed in Edit Share ACL is gone from what the appliance stores', async ({ page, api }) => {
  const uid = await smbUserUid(api);
  await setSmbShareAclWithUser(api, share, uid);

  // The form lists the entries in the order the appliance stores them, so this
  // is the row that holds the user.
  const before = await readSmbShareAcl(api, share);
  const index = before.findIndex((entry) => namesUser(entry, uid));
  expect(index).toBeGreaterThanOrEqual(0);

  await openShareAclForm(page, share);
  await expect(page.locator(smbLocators.shareAcl.who)).toHaveCount(before.length);
  await removeShareAclEntry(page, index);
  await saveShareAcl(page);

  const after = await readSmbShareAcl(api, share);
  expect(entriesFor(after, uid)).toEqual([]);
  // The other entry has to survive. Removing the wrong row, or saving an empty
  // list, would also leave the user out.
  expect(after.map((entry) => entry.ae_who_sid)).toContain(everyoneSid);
});

test('Edit Share ACL keeps Save disabled until a new entry is complete', async ({ page, api }) => {
  const before = await readSmbShareAcl(api, share);
  const form = smbLocators.shareAcl;

  await openShareAclForm(page, share);
  await expect(page.locator(form.who)).toHaveCount(before.length);
  await expect(page.locator(form.save)).toBeEnabled();

  // An empty entry used to save and fail with a raw "ACE entry requires a user/group identifier" error.
  await page.locator(form.add).click();
  await expect(page.locator(form.save)).toBeDisabled();

  // A User entry with Permission and Type but no user is still incomplete.
  await page.locator(form.who).last().click();
  await page.locator(form.whoOption('User')).click();
  await page.locator(form.permission).last().click();
  await page.locator(form.permissionOption('READ')).click();
  await page.locator(form.type).last().click();
  await page.locator(form.typeOption('ALLOWED')).click();
  await expect(page.locator(form.save)).toBeDisabled();

  await page.locator(form.user).last().fill(smbUser.username);
  await page.locator(form.userOption(smbUser.username)).click();
  await expect(page.locator(form.save)).toBeEnabled();

  // Nothing was saved along the way.
  expect(await readSmbShareAcl(api, share)).toEqual(before);
});

test('Edit Filesystem ACL opens the share path and saves an entry to it', async ({ page, api, pool }) => {
  const path = datasetMountPath(`${pool}/${datasetLeaf}`);
  const uid = await smbUserUid(api);

  expect(await findUserAclEntries(api, path, uid)).toEqual([]);

  await openShareFilesystemAcl(page, share);
  await expect(page.locator(permissionsLocators.aclEditor.path)).toHaveText(path);

  // Read rather than the new entry's default, Modify, so the stored value shows
  // the select was used.
  await addAclUserEntry(page, smbUser.username, 'Read');
  await saveAcl(page);

  expect(await findUserAclEntries(api, path, uid)).toEqual([
    expect.objectContaining({ type: 'ALLOW', perms: { BASIC: 'READ' } }),
  ]);
});

test('Edit Filesystem ACL is disabled for a share on a pool root', async ({ page, api, pool }) => {
  // Middleware refuses a share whose path holds a child dataset of another ACL
  // type, and the SMB preset dataset is NFSv4 under a POSIX pool root. So that
  // dataset, and the share on it, go before the root share can exist.
  await ensureSmbShareAbsent(api, share);
  await ensureDatasetAbsent(api, `${pool}/${datasetLeaf}`);
  const mixed = await findMixedAclChildren(api, pool);
  const mixedList = mixed.join(', ');
  // A developer's own pool can hold other such datasets, and those are not this
  // spec's to remove.
  test.skip(
    mixed.length > 0,
    `Pool "${pool}" holds datasets of another ACL type than its root (${mixedList}), so a root share is refused.`,
  );
  await ensureSmbSharePresent(api, { name: rootShare, path: datasetMountPath(pool) });

  await openShareActions(page, rootShare);
  await expect(page.locator(smbLocators.card.rowMenuFilesystemAcl(rootShare))).toBeDisabled();
  // The same menu still offers Edit Share ACL, so the rule is about the
  // filesystem action and not the whole menu. That it is about the root, and
  // not every share, is the story above: it clicks the action on a dataset.
  await expect(page.locator(smbLocators.card.rowMenuShareAcl(rootShare))).toBeEnabled();
});
