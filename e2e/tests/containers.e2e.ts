/**
 * Stories: an admin is refused an invalid container name, creates one from the image browser with a description,
 * CPU set and environment variable and declines to start it, creates one and starts it from the same prompt, and
 * deletes one. Creating downloads the rootfs from `images.sys.truenas.net`,
 * so the appliance needs internet (see `docs/05-ci.md`); only the first create in a run pays for it. Each test
 * starts with the worker's `pool` preferred and no `e2e-ct`; teardown deletes it and restores the settings. After
 * the file, `<pool>/.truenas_containers`, which no container removes, goes before the worker exports the pool.
 */
import {
  type ContainerSettings, containerCreateTimeoutMs, containersDataset, containerSettingsBaseline,
  countContainers, ensureContainerAbsent, findContainer, findNicDevices, firstRegistryImage, readContainerConfig,
  seedContainer, setContainerConfig,
} from '../fixtures/containers';
import { ensureDatasetAbsent } from '../fixtures/storage';
import { chooseImage, openContainerDetails, openCreateContainerForm } from '../flows/containers';
import { containersLocators } from '../locators/containers';
import { confirmDialogLocators } from '../locators/dialogs';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';
import { slowCallTimeoutMs } from '../support/timeouts';

const containerName = 'e2e-ct';
const description = 'E2E container';
/** The CI appliance has four vCPUs, so CPUs 0 and 1 both exist. */
const cpuset = '0-1';
/** Matched against the registry's product names, e.g. `debian:bookworm:amd64:default`. */
const imageOs = 'debian';

/** `Validators.maxLength(200)` on Name, as `tn-form-field-errors.provider.ts` words it. */
const tooLongMessage = 'The length of the field should be no more than 200';
/** `Validators.pattern` on Name: letters, digits and hyphens only. */
const patternMessage = 'Invalid format or character';

/** What the appliance held before this file ran, and therefore what `afterEach` writes back. */
let found: ContainerSettings | undefined;

test.beforeAll(async ({ api }) => {
  found = await readContainerConfig(api);
});

test.beforeEach(async ({ api, pool }) => {
  await ensureContainerAbsent(api, containerName);
  await setContainerConfig(api, { ...containerSettingsBaseline, preferred_pool: pool });
});

test.afterEach(async ({ api }) => {
  if (leavingTestData(`container "${containerName}" and the containers settings`)) {
    return;
  }

  await runCleanupSteps([
    [`delete container ${containerName}`, () => ensureContainerAbsent(api, containerName)],
    // Guarded: if `beforeAll` threw, there is nothing known to write back.
    ['restore the containers settings', async () => {
      if (found !== undefined) {
        await setContainerConfig(api, found);
      }
    }],
  ]);
});

test.afterAll(async ({ api, pool }) => {
  if (leavingTestData(containersDataset(pool))) {
    return;
  }

  // After every container on the pool is gone: each one is a clone of the image
  // this holds.
  await ensureDatasetAbsent(api, containersDataset(pool));
});

test('the Create form refuses a name that is too long or has spaces', async ({ page, api }) => {
  const form = containersLocators.create;
  const containersBefore = await countContainers(api);

  await openCreateContainerForm(page);
  // Not shown for an untouched field, so a message afterwards is the refusal.
  await expect(page.locator(form.nameField)).not.toContainText(tooLongMessage);

  await page.locator(form.name).fill('a'.repeat(201));
  await page.locator(form.name).blur();
  await expect(page.locator(form.nameField)).toContainText(tooLongMessage);
  await expect(page.locator(containersLocators.save)).toBeDisabled();

  await page.locator(form.name).fill('My container name');
  await page.locator(form.name).blur();
  await expect(page.locator(form.nameField)).toContainText(patternMessage);
  await expect(page.locator(containersLocators.save)).toBeDisabled();

  // A valid name clears the refusal, and Save stays down because no image is chosen.
  await page.locator(form.name).fill(containerName);
  await expect(page.locator(form.nameField)).not.toContainText(patternMessage);
  await expect(page.locator(form.image)).toHaveValue('');
  await expect(page.locator(containersLocators.save)).toBeDisabled();

  expect(await countContainers(api)).toBe(containersBefore);
});

test('an admin creates a container from a Debian image with a CPU set and an environment variable', async ({
  page, api, pool,
}) => {
  const form = containersLocators.create;
  const { details } = containersLocators;
  const variable = form.environmentVariable(0);
  const dataset = `${containersDataset(pool)}/containers/${containerName}`;

  await openCreateContainerForm(page);
  await page.locator(form.name).fill(containerName);
  await page.locator(form.description).fill(description);
  await chooseImage(page, await firstRegistryImage(api, imageOs));

  await page.locator(form.advancedOptions).click();
  await page.locator(form.cpuset).fill(cpuset);
  await page.locator(form.addEnvironmentVariable).click();
  await page.locator(variable.name).fill('E2E_VAR');
  await page.locator(variable.value).fill('1');
  await page.locator(containersLocators.save).click();

  // Once the create job finishes the form asks whether to start the container. Declined here, so
  // it stays stopped, Autostart being ticked notwithstanding.
  await expect(page.locator(confirmDialogLocators.title)).toHaveText('Start Container', {
    timeout: containerCreateTimeoutMs,
  });
  await page.locator(confirmDialogLocators.cancel).click();

  // Then it opens the new container's details.
  await expect(page.locator(details.description)).toContainText(description);
  await expect(page.locator(containersLocators.list.name(containerName))).toHaveText(containerName);
  await expect(page.locator(containersLocators.list.status(containerName))).toHaveText('Stopped');
  await expect(page.locator(details.autostart)).toContainText('Yes');
  await expect(page.locator(details.cpuset)).toContainText(cpuset);
  await expect(page.locator(details.dataset)).toContainText(dataset);

  expect(await findContainer(api, containerName)).toMatchObject({
    description,
    autostart: true,
    cpuset,
    initenv: { E2E_VAR: '1' },
    dataset,
  });

  // "Connect to network" is ticked by default, so the form adds one NIC, sent
  // with no `nic_attach`. Which interface it lands on is middleware's call (the
  // default bridge, recorded on newer middleware; left blank on older), so the
  // claim is the one device.
  const created = await findContainer(api, containerName);
  if (!created) {
    throw new Error(`container ${containerName} was created and then not found`);
  }
  await expect.poll(async () => (await findNicDevices(api, created.id)).length, { timeout: slowCallTimeoutMs })
    .toBe(1);
});

test('an admin starts a new container from the prompt the Create form ends with', async ({ page, api }) => {
  const form = containersLocators.create;

  await openCreateContainerForm(page);
  await page.locator(form.name).fill(containerName);
  await chooseImage(page, await firstRegistryImage(api, imageOs));
  await page.locator(containersLocators.save).click();

  await expect(page.locator(confirmDialogLocators.title)).toHaveText('Start Container', {
    timeout: containerCreateTimeoutMs,
  });
  await page.locator(confirmDialogLocators.confirm).click();

  await expect(page.locator(containersLocators.list.status(containerName))).toHaveText('Running', {
    timeout: slowCallTimeoutMs,
  });
  await expect.poll(async () => (await findContainer(api, containerName))?.status?.state, {
    timeout: slowCallTimeoutMs,
  }).toBe('RUNNING');
});

test('an admin deletes a stopped container', async ({ page, api, pool }) => {
  const image = await firstRegistryImage(api, imageOs);
  await seedContainer(api, { name: containerName, pool, image });

  await openContainerDetails(page, containerName);
  const row = page.locator(containersLocators.list.row(containerName));
  // The list sits beside the details, so the row going away below is the delete.
  await expect(row).toBeVisible();

  await page.locator(containersLocators.details.delete).click();
  await page.locator(containersLocators.deleteDialog.confirm).click();
  await page.locator(containersLocators.deleteDialog.delete).click();

  await expect(row).toBeHidden({ timeout: slowCallTimeoutMs });
  // `container.delete` is a job, and the row can leave before it has finished.
  await expect.poll(() => findContainer(api, containerName), { timeout: slowCallTimeoutMs }).toBeUndefined();
});
