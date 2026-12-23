/**
 * S3 bucket and access key creation, driven through the UI.
 */
import { expect, type Page } from '@playwright/test';
import { goToS3AccessKeys, goToShares } from './navigation';
import { confirmServiceStop } from './services';
import { confirmDestructiveAction, selectOption } from './storage';
import { confirmDialogLocators } from '../locators/dialogs';
import { permissionsLocators } from '../locators/permissions';
import { s3AccessKeyLocators, s3BucketLocators, s3ServiceLocators } from '../locators/s3';

/** Saving a bucket creates its dataset and reconfigures the service; not instant. */
const saveTimeoutMs = 90_000;

/**
 * Picks an account in an `ix-user-combobox`.
 *
 * The field is an autocomplete over a middleware query, so the row is not in
 * the DOM until the typed text has been sent and answered. Typing the whole
 * username narrows the list to it (plus the field's own "Add New" row), and
 * clicking the row is what commits the value — the text alone does not.
 */
async function pickUser(page: Page, input: string, option: string, username: string): Promise<void> {
  await page.locator(input).fill(username);
  await page.locator(option).click();
}

export interface NewS3Bucket {
  name: string;
  /** Dataset name, `pool/parent`; the bucket gets `pool/parent/<name>`. */
  parentDataset: string;
  owner: string;
  /** Default retention period of the object lock rule, in days. */
  retentionDays: number;
}

export interface CreateBucketOptions {
  /**
   * The service is already running, so the app has nothing to offer after the
   * save and the panel closes straight to the list. The prompt's absence is
   * asserted, since a prompt over a running service would be the bug.
   */
  serviceRunning?: boolean;
  /**
   * Whether to turn object lock on. Defaults to true — it is the option the form leads with, and
   * the thing the callers are mostly here for.
   *
   * Set false on an appliance without `S3_VERSIONING`, where the UI renders that section dimmed
   * and inert. The rest of the journey — creating a bucket from the Shares dashboard, and the
   * offer to start the service — does not depend on the entitlement, and is covered nowhere else
   * in the suite, so it still runs there. The caller drops the object-lock assertions to match.
   */
  objectLock?: boolean;
}

/**
 * Creates a bucket from the Shares dashboard, with object lock unless `objectLock` says otherwise, and
 * starts the S3 service when the app offers to.
 *
 * Object lock turns versioning on behind the basic-mode form (the test's API check confirms it) and offers a
 * retention rule starting at none; this picks Compliance and a period. Starting the service matters as for
 * SMB: a bucket on a stopped service serves nothing.
 */
export async function createS3Bucket(
  page: Page,
  bucket: NewS3Bucket,
  options: CreateBucketOptions = {},
): Promise<void> {
  await openBucketCreator(page);

  const form = s3BucketLocators.form;
  await page.locator(form.name).fill(bucket.name);
  await typeBucketParentDataset(page, bucket.parentDataset);

  await pickUser(page, form.owner, form.ownerOption(bucket.owner), bucket.owner);

  if (options.objectLock ?? true) {
    // The retention controls only render once object lock is on, so their
    // appearance confirms the box went the intended way rather than blindly
    // toggling whatever state it was in.
    await page.locator(form.objectLock).click();
    await expect(page.locator(form.defaultRetentionMode)).toBeVisible();
    await expect(page.locator(form.defaultRetentionDays)).toBeHidden();
    await selectOption(page, form.defaultRetentionMode, form.defaultRetentionModeOption('Compliance'));
    await expect(page.locator(form.defaultRetentionDays)).toBeVisible();
    await page.locator(form.defaultRetentionDays).fill(String(bucket.retentionDays));
  }

  await page.locator(form.save).click();

  const startService = page.locator(s3BucketLocators.startService);
  if (options.serviceRunning) {
    await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });
    await expect(startService).toBeHidden();
  } else {
    // Asserted rather than probed: the fixture stops the service beforehand, so
    // the prompt is part of the journey and its absence is a flow change worth
    // failing on.
    await expect(startService).toBeVisible({ timeout: saveTimeoutMs });
    await startService.click();
    await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });
  }

  await expect(page.locator(s3BucketLocators.dashboardRowName(bucket.name))).toBeVisible({
    timeout: saveTimeoutMs,
  });
}

/**
 * Opens the bucket creator from the Shares dashboard card. The Name input
 * appearing is the signal the side panel has rendered the form.
 */
export async function openBucketCreator(page: Page): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.addFromDashboard).click();
  await expect(page.locator(s3BucketLocators.form.name)).toBeVisible();
}

/**
 * Types into the open creator's Parent Dataset. The picker commits typed text on `change`, which fires on blur —
 * so blur explicitly rather than relying on the next fill to steal focus.
 */
export async function typeBucketParentDataset(page: Page, value: string): Promise<void> {
  const { form } = s3BucketLocators;
  await page.locator(form.parentDataset).fill(value);
  await page.locator(form.parentDataset).blur();
}

/**
 * Creates a bucket with only the basic fields filled, declining the "Start S3 Service" prompt as
 * {@link saveExistingDatasetBucket} does: what the bucket was saved as is the journey here.
 */
export async function createPlainS3Bucket(page: Page, bucket: Omit<NewS3Bucket, 'retentionDays'>): Promise<void> {
  const { form } = s3BucketLocators;
  await openBucketCreator(page);
  await page.locator(form.name).fill(bucket.name);
  await typeBucketParentDataset(page, bucket.parentDataset);
  await pickUser(page, form.owner, form.ownerOption(bucket.owner), bucket.owner);

  await page.locator(form.save).click();
  const doNotStart = page.locator(s3BucketLocators.doNotStartService);
  await expect(doNotStart).toBeVisible({ timeout: saveTimeoutMs });
  await doNotStart.click();
  await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });

  await expect(page.locator(s3BucketLocators.dashboardRowName(bucket.name))).toBeVisible({
    timeout: saveTimeoutMs,
  });
}

/** The Type radios' labels, as `s3BucketLayoutLabels` in `app/enums/s3.enum.ts` shows them. */
const bucketLayoutLabels = { BUCKET: 'New Dataset', DATASET: 'Existing Dataset (Read-only)' } as const;

export interface NewExistingDatasetBucket {
  name: string;
  /** An existing dataset, `pool/name`, served as it is. */
  dataset: string;
  owner: string;
}

/**
 * Opens the bucket creator from the Shares dashboard and picks "Existing Dataset (Read-only)".
 *
 * The Parent Dataset picker giving way to a Dataset picker is the readback that the choice took, rather than
 * clicking blind. Left open for the test to look at the form before {@link saveExistingDatasetBucket}.
 */
export async function openExistingDatasetBucketCreator(page: Page): Promise<void> {
  const { form } = s3BucketLocators;
  await openBucketCreator(page);
  await page.locator(form.layoutOption(bucketLayoutLabels.DATASET)).click();
  await expect(page.locator(form.existingDataset)).toBeVisible();
  await expect(page.locator(form.parentDataset)).toBeHidden();
}

/**
 * Fills and saves the creator {@link openExistingDatasetBucketCreator} left open.
 *
 * Declines the "Start S3 Service" prompt the save raises on a stopped service: what the bucket was saved as is
 * the journey, and serving it is middleware's. The "No" is asserted, as in {@link saveBucketEditor}, so a flow
 * change fails here rather than leaving a dialog over the next step.
 */
export async function saveExistingDatasetBucket(page: Page, bucket: NewExistingDatasetBucket): Promise<void> {
  const { form } = s3BucketLocators;
  await page.locator(form.name).fill(bucket.name);
  // Committed on `change`, which fires on blur, as for the parent dataset in `createS3Bucket`.
  await page.locator(form.existingDataset).fill(bucket.dataset);
  await page.locator(form.existingDataset).blur();
  await pickUser(page, form.owner, form.ownerOption(bucket.owner), bucket.owner);

  await page.locator(form.save).click();
  const doNotStart = page.locator(s3BucketLocators.doNotStartService);
  await expect(doNotStart).toBeVisible({ timeout: saveTimeoutMs });
  await doNotStart.click();
  await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });

  await expect(page.locator(s3BucketLocators.dashboardRowName(bucket.name))).toBeVisible({
    timeout: saveTimeoutMs,
  });
}

/** Closes the open bucket editor without saving. Nothing was changed, so no unsaved-changes prompt is expected. */
export async function closeBucketEditor(page: Page): Promise<void> {
  await page.locator(s3BucketLocators.form.closePanel).click();
  await expect(page.locator(s3BucketLocators.form.name)).toBeHidden();
}

/**
 * Opens the ACL editor from Edit Filesystem ACL in a bucket's row menu on the dashboard card.
 *
 * Waits for the editor to show a path, without checking which one. The test checks that.
 */
export async function openBucketFilesystemAcl(page: Page, bucket: string): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.dashboardRow.menu(bucket)).click();
  await page.locator(s3BucketLocators.dashboardRow.filesystemAcl(bucket)).click();
  await expect(page.locator(permissionsLocators.aclEditor.path)).toBeVisible({ timeout: saveTimeoutMs });
}


export interface NewS3AccessKey {
  name: string;
  username: string;
  /**
   * Let clients signing with the key create and delete buckets. Middleware
   * accepts it only for an account holding SHARING_S3_WRITE.
   */
  manageBuckets?: boolean;
  /** When the key stops working. Omitted, the key is made non-expiring. */
  expiresOn?: Date;
}

/**
 * Types a date into `tn-date-input`, which is three segment inputs — month,
 * day, year — rather than one text field. Each segment is filled and read
 * back, so a segment that swallowed its digits would fail here rather than
 * leave the field required and the save refused for a reason unrelated to
 * the journey.
 *
 * Exported for the API key form, which has the same control.
 */
export async function fillDateInput(
  page: Page,
  segments: { month: string; day: string; year: string },
  date: Date,
): Promise<void> {
  const parts = {
    month: String(date.getMonth() + 1).padStart(2, '0'),
    day: String(date.getDate()).padStart(2, '0'),
    year: String(date.getFullYear()),
  };
  for (const segment of ['month', 'day', 'year'] as const) {
    await page.locator(segments[segment]).fill(parts[segment]);
    await expect(page.locator(segments[segment])).toHaveValue(parts[segment]);
  }
  await page.locator(segments.year).blur();
}

/** What the credentials dialog showed, read back for the API cross-check. */
export interface ShownS3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

/**
 * Creates a non-expiring access key under Credentials and reads the credential pair off the one-time dialog.
 *
 * Non-expiring is opt-in; ticking it is checked by the date input disappearing, so a flipped default fails
 * here. The secret is shown exactly once, which is why it is read here.
 */
export async function createS3AccessKey(page: Page, key: NewS3AccessKey): Promise<ShownS3Credentials> {
  await fillAccessKeyForm(page, key);
  await page.locator(s3AccessKeyLocators.form.save).click();

  const shown = await readCredentialsDialog(page);
  await expect(page.locator(s3AccessKeyLocators.rowName(key.name))).toBeVisible({ timeout: saveTimeoutMs });

  return shown;
}

/**
 * Tries to create a key middleware is expected to refuse, and returns once
 * the form shows the refusal: a field error, with the panel still open.
 *
 * The one case today is Manage Buckets on a key whose account lacks
 * SHARING_S3_WRITE. What the mocked unit spec cannot check is that the error
 * comes back and lands in the form rather than in a dialog over it.
 */
export async function attemptRefusedS3AccessKey(page: Page, key: NewS3AccessKey): Promise<void> {
  await fillAccessKeyForm(page, key);
  const form = s3AccessKeyLocators.form;
  await page.locator(form.save).click();

  // The library renders a field error as a `role="alert"` under the control,
  // with no test id of its own; the role is the contract. The role name is
  // what the assertion is about, so a refusal that came back as a dialog over
  // the form, or under a different field, would fail here.
  await expect(page.getByRole('alert').filter({ hasText: /SHARING_S3_WRITE/ })).toBeVisible({ timeout: saveTimeoutMs });
  await expect(page.locator(form.save)).toBeVisible();

  // Leave nothing over the next test's screen. The form is dirty, so the
  // unsaved-changes question is asserted rather than looked for.
  await page.locator(form.closePanel).click();
  const discard = page.locator(confirmDialogLocators.confirm);
  await expect(discard).toBeVisible();
  await discard.click();
  await expect(page.locator(form.name)).toBeHidden();
}

/**
 * Opens the access key form under Credentials and fills it in, up to Save.
 *
 * Non-expiring is opt-in: the form asks for a date by default. Ticking the box
 * is checked by the date input disappearing, so a default that flips would
 * fail here rather than quietly producing a key with a date nobody chose. An
 * expiry is typed segment by segment; see `fillDateInput`.
 */
async function fillAccessKeyForm(page: Page, key: NewS3AccessKey): Promise<void> {
  await goToS3AccessKeys(page);

  await page.locator(s3AccessKeyLocators.add).click();

  const form = s3AccessKeyLocators.form;
  await expect(page.locator(form.name)).toBeVisible();
  await page.locator(form.name).fill(key.name);

  await pickUser(page, form.user, form.userOption(key.username), key.username);

  if (key.manageBuckets) {
    await page.locator(form.manageBuckets).click();
  }

  await expect(page.locator(form.expiresAt)).toBeVisible();
  if (key.expiresOn) {
    await fillDateInput(
      page,
      { month: form.expiresAtMonth, day: form.expiresAtDay, year: form.expiresAtYear },
      key.expiresOn,
    );
  } else {
    await page.locator(form.nonExpiring).click();
    await expect(page.locator(form.expiresAt)).toBeHidden();
  }
}

/**
 * Reads the credential pair off the one-time dialog and closes it.
 *
 * Raised after a key is created and after its secret is rotated; the secret
 * appears nowhere else, so this is the only place a test can take it from.
 */
async function readCredentialsDialog(page: Page): Promise<ShownS3Credentials> {
  const dialog = s3AccessKeyLocators.credentialsDialog;
  await expect(page.locator(dialog.secretAccessKey)).toBeVisible({ timeout: saveTimeoutMs });

  const accessKeyId = await page.locator(dialog.accessKeyId).inputValue();
  const secretAccessKey = await page.locator(dialog.secretAccessKey).inputValue();

  await page.locator(dialog.close).click();
  await expect(page.locator(dialog.secretAccessKey)).toBeHidden();

  return { accessKeyId, secretAccessKey };
}

/** A grant added through the bucket form's Grants list; a new row is a User grant until changed. */
export interface NewS3Grant {
  principalType: 'USER' | 'GROUP';
  /** Username or group name, as the picker shows it. */
  principal: string;
  access: 'READONLY' | 'WRITEONLY' | 'READWRITE' | 'DENY';
}

/**
 * What the selects show for each value — `s3PrincipalTypeLabels`,
 * `s3AccessLabels` and `s3LogLevelLabels` in `app/enums/s3.enum.ts`. Option
 * ids are keyed by label, so the flows translate from the value the API
 * speaks to the text the picker shows.
 */
const principalTypeLabels = { USER: 'User', GROUP: 'Group' } as const;
const accessLabels = {
  READONLY: 'Read Only', WRITEONLY: 'Write Only', READWRITE: 'Read / Write', DENY: 'Deny',
} as const;
const logLevelLabels = {
  ERROR: 'Error', WARNING: 'Warning', NOTICE: 'Notice', INFO: 'Info', DEBUG: 'Debug',
} as const;

/**
 * Opens a bucket's editor from the dashboard card's row menu.
 *
 * The editor is the same side panel as creation; the Name input appearing is
 * the signal it has loaded the bucket.
 */
export async function openBucketEditor(page: Page, bucket: string): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.dashboardRow.menu(bucket)).click();
  await page.locator(s3BucketLocators.dashboardRow.edit(bucket)).click();
  await expect(page.locator(s3BucketLocators.form.name)).toBeVisible();
}

/**
 * Switches the open bucket editor to Advanced Options.
 *
 * The Grants list is only rendered there; its Add control appearing is what
 * confirms the toggle went the intended way rather than blindly flipping it.
 */
export async function showAdvancedBucketOptions(page: Page): Promise<void> {
  await page.locator(s3BucketLocators.form.advancedOptions).click();
  await expect(page.locator(s3BucketLocators.form.grants.add)).toBeVisible();
}

/**
 * Adds one grant to the open bucket editor, which must be in Advanced Options.
 *
 * Row controls repeat per row, so everything targets the last row. The new row renders a tick after Add, and
 * a `.last()` resolved before that hits the previous row (CI run 34267037987), so Add is followed by waiting
 * for the row count to grow.
 */
export async function addBucketGrant(page: Page, grant: NewS3Grant): Promise<void> {
  const { grants } = s3BucketLocators.form;
  const rows = page.locator(grants.principalType);

  const rowsBefore = await rows.count();
  await page.locator(grants.add).click();
  await expect(rows).toHaveCount(rowsBefore + 1);

  // Choosing Group swaps the picker component (`@switch` on principal type) a moment after the click, and text
  // typed in between goes into the old, then-destroyed picker (CI runs 34267037987, 34268513306). So the old
  // picker is held and awaited out of the DOM first. User grants have no swap, and waiting would time out.
  if (grant.principalType !== 'USER') {
    const previousPicker = await page.locator(grants.principal).last().elementHandle();
    await rows.last().click();
    await page.locator(grants.principalTypeOption(principalTypeLabels[grant.principalType])).click();
    await previousPicker?.waitForElementState('hidden');
  }

  // The picker is an autocomplete over a middleware query: typing narrows it,
  // clicking the option commits the value.
  await page.locator(grants.principal).last().fill(grant.principal);
  await page.locator(grants.principalOption(grant.principal)).click();

  await page.locator(grants.access).last().click();
  await page.locator(grants.accessOption(accessLabels[grant.access])).click();
}

/**
 * What the advanced selects show for each value — `s3PermissionsModelLabels`,
 * `s3VersioningLabels` and `s3MultipartEtagLabels` in `app/enums/s3.enum.ts`.
 */
const permissionsModelLabels = { S3: 'S3', MULTIPROTOCOL: 'Multiprotocol' } as const;
const versioningLabels = { OFF: 'Off', ENABLED: 'Enabled', SUSPENDED: 'Suspended' } as const;
const multipartEtagLabels = { COMPOSITE: 'Composite (S3 standard)', MINTED: 'Minted (opaque token)' } as const;

/**
 * Picks the permissions model in the open bucket editor, which must be in
 * Advanced Options.
 */
export async function setBucketPermissionsModel(page: Page, model: 'S3' | 'MULTIPROTOCOL'): Promise<void> {
  const { form } = s3BucketLocators;
  await selectOption(page, form.permissionsModel, form.permissionsModelOption(permissionsModelLabels[model]));
}

/**
 * Asserts what the Object Ownership select shows, by label — "Object Writer"
 * once Multiprotocol has folded it.
 */
export async function expectObjectOwnershipShown(page: Page, label: string): Promise<void> {
  await expect(page.locator(s3BucketLocators.form.objectOwnership)).toContainText(label);
}

export interface S3VersioningOptions {
  /**
   * Snapshot name patterns, one chip each: letters, digits, `-`, `_`, `.`,
   * `:`, space, and `*` / `?` as the only wildcards (the form validates this).
   */
  snapshotVersions: readonly string[];
  snapshotVersionsMax: number;
  multipartEtag: 'COMPOSITE' | 'MINTED';
}

/**
 * Turns versioning on in the open bucket editor (Advanced Options), then fills the ZFS snapshot versions and
 * the ETag choice from "Other Options".
 *
 * The snapshot controls render whatever the versioning state (NAS-143800), so their visibility says only that
 * Advanced Options is open. Patterns are committed with Enter (`allowCustomValue`); the listing limit renders
 * once the first is committed.
 */
export async function setBucketVersioningOptions(page: Page, options: S3VersioningOptions): Promise<void> {
  const { form } = s3BucketLocators;
  await selectOption(page, form.versioning, form.versioningOption(versioningLabels.ENABLED));
  await expect(page.locator(form.snapshotVersions)).toBeVisible();

  for (const pattern of options.snapshotVersions) {
    await page.locator(form.snapshotVersions).fill(pattern);
    await page.locator(form.snapshotVersions).press('Enter');
  }
  await page.locator(form.snapshotVersionsMax).fill(String(options.snapshotVersionsMax));

  await selectOption(page, form.multipartEtag, form.multipartEtagOption(multipartEtagLabels[options.multipartEtag]));
}

/**
 * Saves the open bucket editor, declining the "Start S3 Service" prompt.
 *
 * Saving an edit dispatches the same service check as creating, so with the
 * service stopped (the fixtures' precondition) the prompt follows the panel
 * closing. Declined rather than accepted: editing a bucket is not the journey
 * that starts the service, and the "No" is asserted so a flow change fails
 * here rather than leaving a dialog over the next step.
 */
export async function saveBucketEditor(page: Page): Promise<void> {
  await page.locator(s3BucketLocators.form.save).click();
  await expect(page.locator(s3BucketLocators.form.save)).toBeHidden({ timeout: saveTimeoutMs });

  const doNotStart = page.locator(s3BucketLocators.doNotStartService);
  await expect(doNotStart).toBeVisible({ timeout: saveTimeoutMs });
  await doNotStart.click();
  await expect(doNotStart).toBeHidden();
}

/**
 * In the open bucket editor (Advanced Options), on a bucket whose versioning is on:
 * opens the Versioning select and asserts that Off is offered but refused.
 *
 * Closed again by picking Enabled, which it already holds — Escape would also reach
 * the side panel.
 */
export async function expectBucketVersioningOffRefused(page: Page): Promise<void> {
  const { form } = s3BucketLocators;
  await expect(page.locator(form.versioning)).toContainText(versioningLabels.ENABLED);

  await page.locator(form.versioning).click();
  const off = page.locator(form.versioningOption(versioningLabels.OFF));
  await expect(off).toBeVisible();
  await expect(off).toHaveAttribute('aria-disabled', 'true');

  await page.locator(form.versioningOption(versioningLabels.ENABLED)).click();
  await expect(off).toBeHidden();
}

/**
 * Presses Force Disable Versioning in the open bucket editor (Advanced Options), and
 * waits for the confirm it raises.
 */
export async function openForceDisableBucketVersioning(page: Page): Promise<void> {
  await page.locator(s3BucketLocators.form.forceDisableVersioning).click();
  await expect(page.locator(confirmDialogLocators.title)).toBeVisible();
}

/**
 * Confirms the open Force Disable Versioning dialog, and waits for the editor to close.
 *
 * The dialog asks for the destruction explicitly, so its button stays **disabled**
 * until the box is ticked — asserted on the way, so a dialog that lost its gate
 * fails here. The call is made at once, with no Save; the editor closes as a
 * success once it returns.
 */
export async function confirmForceDisableBucketVersioning(page: Page): Promise<void> {
  const confirm = page.locator(confirmDialogLocators.confirm);
  await expect(confirm).toBeDisabled();
  await page.locator(confirmDialogLocators.checkbox).click();
  await expect(confirm).toBeEnabled();

  await confirm.click();
  await expect(page.locator(confirmDialogLocators.title)).toBeHidden();
  await expect(page.locator(s3BucketLocators.form.name)).toBeHidden({ timeout: saveTimeoutMs });
}

/**
 * Flips a bucket's Enabled toggle in the dashboard card.
 *
 * The toggle calls `sharing.s3.update` straight from the row; there is no
 * dialog. Whether it took is a question for the API, which the test asks.
 */
export async function toggleBucketEnabled(page: Page, bucket: string): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.dashboardRow.enabledToggle(bucket)).click();
}

/**
 * Follows the dashboard card's title to the full bucket list, starting from the
 * sidebar, and waits for the list's own Add.
 */
export async function openS3BucketList(page: Page): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.cardTitle).click();
  await expect(page).toHaveURL(/\/sharing\/s3\/?$/);
  await expect(page.locator(s3BucketLocators.list.add)).toBeVisible();
}

/**
 * Opens the Recover panel from the full bucket list. The panel lists what `sharing.s3.recoverable_buckets` finds,
 * so a row for `dataset` appearing is the signal that the scan has answered.
 */
export async function openS3BucketRecovery(page: Page, dataset: string): Promise<void> {
  await openS3BucketList(page);
  await page.locator(s3BucketLocators.list.recover).click();
  await expect(page.locator(s3BucketLocators.recover.dataset(dataset))).toBeVisible({ timeout: saveTimeoutMs });
}

/**
 * Starts adding a bucket from the Shares dashboard over a dataset that holds a deleted one, and takes the form's
 * offer to recover it instead. Returns once the Recover panel shows that bucket's row.
 */
export async function recoverBucketFromCreator(
  page: Page,
  bucket: Pick<NewS3Bucket, 'name' | 'parentDataset'>,
): Promise<void> {
  await openBucketCreator(page);

  const form = s3BucketLocators.form;
  await page.locator(form.name).fill(bucket.name);
  await page.locator(form.parentDataset).fill(bucket.parentDataset);
  await page.locator(form.parentDataset).blur();

  // The scan for deleted buckets runs only once the name lands on an existing dataset, so this waits on it.
  await expect(page.locator(form.deletedBucket)).toBeVisible({ timeout: saveTimeoutMs });
  await page.locator(form.recoverDeletedBucket).click();
  await expect(page.locator(s3BucketLocators.recover.bucket(`${bucket.parentDataset}/${bucket.name}`)))
    .toBeVisible({ timeout: saveTimeoutMs });
}

/**
 * Ticks exactly the rows for `datasets` and unticks the rest.
 *
 * Every row starts ticked, and the panel lists every orphaned dataset on the appliance — including what another
 * spec's interrupted run left, or a developer's own. Recovering one of those would register a bucket the test
 * does not clean up, so a run only ever sends its own.
 */
export async function selectBucketsToRecover(page: Page, datasets: string[]): Promise<void> {
  const { recover } = s3BucketLocators;
  const wanted = new Set(datasets.map((dataset) => recover.bucket(dataset)));

  for (const box of await page.locator(recover.anyBucket).all()) {
    const testId = await box.getAttribute('data-test');
    if (wanted.has(`[data-test="${testId}"]`)) {
      await box.check();
    } else {
      await box.uncheck();
    }
  }
}

/** Replaces the name a row will be registered under; the field holds the backed-up name until then. */
export async function renameBucketToRecover(page: Page, dataset: string, name: string): Promise<void> {
  await page.locator(s3BucketLocators.recover.name(dataset)).fill(name);
}

/**
 * Presses Recover and waits for every ticked row to come back: the panel closes only when none failed.
 *
 * A row that fails stays on screen with its reason and the panel stays open; use
 * {@link submitBucketRecoveryExpectingFailure} for that.
 */
export async function submitBucketRecovery(page: Page): Promise<void> {
  const submit = page.locator(s3BucketLocators.recover.submit);
  await submit.click();
  await expect(submit).toBeHidden({ timeout: saveTimeoutMs });
}

/**
 * Presses Recover where `failing` is expected to be refused, and returns once its reason is on screen. The rows
 * that did come back drop out of the panel; the failed one keeps its fields for a retry.
 */
export async function submitBucketRecoveryExpectingFailure(page: Page, failing: string): Promise<void> {
  await page.locator(s3BucketLocators.recover.submit).click();
  await expect(page.locator(s3BucketLocators.recover.error(failing))).toBeVisible({ timeout: saveTimeoutMs });
}

/**
 * Deletes a bucket from the dashboard card's row menu.
 *
 * `confirmDelete` raises the standard confirm dialog with its tick box, so the
 * destructive-action helper applies. The row disappearing is the app's signal.
 */
export async function deleteBucketFromDashboard(page: Page, bucket: string): Promise<void> {
  await goToShares(page);
  await page.locator(s3BucketLocators.dashboardRow.menu(bucket)).click();
  await page.locator(s3BucketLocators.dashboardRow.delete(bucket)).click();
  await confirmDestructiveAction(page);
  await expect(page.locator(s3BucketLocators.dashboardRowName(bucket))).toBeHidden({ timeout: saveTimeoutMs });
}

/**
 * Rotates an access key's secret from its row menu and reads the new pair off
 * the dialog. The confirmation is the standard dialog with a warn-coloured
 * button and the tick box, hence the destructive-action helper.
 */
export async function rotateS3AccessKey(page: Page, name: string): Promise<ShownS3Credentials> {
  await goToS3AccessKeys(page);
  await page.locator(s3AccessKeyLocators.row.menu(name)).click();
  await page.locator(s3AccessKeyLocators.row.rotate(name)).click();
  await confirmDestructiveAction(page);

  return readCredentialsDialog(page);
}

/** Deletes an access key from its row menu. */
export async function deleteS3AccessKey(page: Page, name: string): Promise<void> {
  await goToS3AccessKeys(page);
  await page.locator(s3AccessKeyLocators.row.menu(name)).click();
  await page.locator(s3AccessKeyLocators.row.delete(name)).click();
  await confirmDestructiveAction(page);
  await expect(page.locator(s3AccessKeyLocators.rowName(name))).toBeHidden({ timeout: saveTimeoutMs });
}

export interface S3ServiceSettings {
  /** A bind address from `s3.bindip_choices`. */
  address: string;
  port: number;
  tls: boolean;
  servers: number;
  region: string;
  logLevel: 'ERROR' | 'WARNING' | 'NOTICE' | 'INFO' | 'DEBUG';
}

/**
 * Configures the S3 service from the card's header menu: one listener, server count, region and log level.
 *
 * The certificate is left on "Use UI certificate": the default a TLS listener should work with, and the
 * choice with no picker option id (its value is `null`). See `openS3ServiceConfig` for readiness. Listener
 * row controls match every row; the fixture clears listeners and this scopes to the last row, so a leftover
 * row breaks the assertion, not the locator.
 */
export async function configureS3Service(page: Page, serviceId: number, settings: S3ServiceSettings): Promise<void> {
  await openS3ServiceConfig(page, serviceId);
  const form = s3ServiceLocators.form;

  // Same race as `addBucketGrant`: the row renders a tick after Add, so wait
  // for it to exist before `.last()` can mean the row just added.
  const listenerRows = page.locator(form.listenerAddress);
  const rowsBefore = await listenerRows.count();
  await page.locator(form.addListener).click();
  await expect(listenerRows).toHaveCount(rowsBefore + 1);
  await listenerRows.last().click();
  await page.locator(form.listenerAddressOption(settings.address)).click();
  await page.locator(form.listenerPort).last().fill(String(settings.port));
  // A new row starts with TLS on, held there while the service requires TLS; setting an unchanged box is a no-op.
  await page.locator(form.listenerTls).last().setChecked(settings.tls);

  await page.locator(form.servers).fill(String(settings.servers));
  await page.locator(form.region).fill(settings.region);
  await selectOption(page, form.logLevel, form.logLevelOption(logLevelLabels[settings.logLevel]));

  await page.locator(form.save).click();
  await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });
}

/**
 * Opens the S3 service configuration from the dashboard card's header menu.
 *
 * Waits for the form to be *populated*, not merely present: it renders empty
 * and patches every control once `s3.config` answers, silently overwriting
 * anything typed before that. Save is the only honest signal — `canSubmit` is
 * false for exactly as long as the form is unsafe to type into. No field works:
 * the controls are editable throughout and `servers` opens non-empty on 1.
 */
async function openS3ServiceConfig(page: Page, serviceId: number): Promise<void> {
  await goToShares(page);
  await page.locator(s3ServiceLocators.cardMenuTrigger(serviceId)).click();
  await page.locator(s3ServiceLocators.configService).click();
  await expect(page.locator(s3ServiceLocators.form.save)).toBeEnabled();
}

/**
 * Sets the service's managed root dataset — where buckets created through the
 * S3 protocol get their datasets — and saves.
 *
 * Typed as a dataset name (`tank/s3`), not a mount point: the explorer runs in
 * dataset-name space precisely so what is typed is what is stored. Blurred
 * explicitly, as for the bucket form's parent dataset: the picker commits on
 * `change`.
 */
export async function setS3ManagedRootDatasetFromCard(page: Page, serviceId: number, dataset: string): Promise<void> {
  await openS3ServiceConfig(page, serviceId);
  const form = s3ServiceLocators.form;

  await page.locator(form.managedRootDataset).fill(dataset);
  await page.locator(form.managedRootDataset).blur();

  await page.locator(form.save).click();
  await expect(page.locator(form.save)).toBeHidden({ timeout: saveTimeoutMs });
}

/**
 * Stops the running S3 service with the switch in the dashboard card's header, confirming the dialog it raises.
 *
 * The confirmation calls `service.control` and reports through a snackbar; whether the service actually changed
 * state is a question for the API, which the test asks.
 */
export async function stopS3ServiceFromCard(page: Page): Promise<void> {
  await goToShares(page);
  await page.locator(s3ServiceLocators.cardServiceToggle).click();
  await confirmServiceStop(page);
}
