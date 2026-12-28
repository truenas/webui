/**
 * Story: an admin adds the App Updates card at each size, sees its no-apps, up-to-date and update states, follows its
 * links, updates one app from its row and the rest with Update All; a read-only admin finds both actions locked. Apps
 * are `nginx` from `test`, at `1.0.5` to have an update (see `apps-upgrade.e2e.ts`) or the latest; images are pulled
 * once. Named `apps-*` to run in the `apps` project on the shared pool, which `appsPool.ensure` empties. Each test
 * writes its `dashState` and `afterEach` restores the admin's own; the read-only admin's goes with the account.
 */
import type { Page } from '@playwright/test';
import {
  appInstallTimeoutMs,
  ensureAppAbsent,
  readAppState,
  readAppVersions,
  seedCatalogApp,
  syncCatalog,
} from '../fixtures/apps';
import { ensureImageAbsent, ensureImagePresent } from '../fixtures/container-images';
import {
  captureDashState, readDashState, restoreDashState, writeDashState,
} from '../fixtures/dashboard';
import type { CapturedDashState, DashboardGroup } from '../fixtures/dashboard';
import { ensureRoleAdminAbsent, ensureRoleAdminPresent, roleAdmins } from '../fixtures/role-admins';
import { confirmAppsBulkUpdate, confirmAppUpdate } from '../flows/catalog-apps';
import {
  addCardGroup, enterConfigureMode, openAppUpdateFromWidget, openAppUpdatesUpdateAll, saveDashboard,
} from '../flows/dashboard';
import { goToDashboard } from '../flows/navigation';
import { expectLockedByRole, expectUnlockedByRole, signInAsRoleAdmin } from '../flows/roles';
import {
  appBulkUpdateDialogLocators, appRevisionLocators, appUpdateDialogLocators, installedAppLocators,
} from '../locators/apps';
import { dashboardLocators } from '../locators/dashboard';
import { jobDialogLocators } from '../locators/encryption';
import { withClient, type E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps, type CleanupStep } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

const train = 'test';
const catalogApp = 'nginx';
/** The oldest revision the catalog keeps that runs without a host path. */
const oldRevision = '1.0.5';
/** What every revision of nginx runs, as Docker tags an untagged image. */
const images = ['nginx:latest', 'bash:latest'];

/** Two apps with an update and one without, each on its own WebUI port: the default, 8080, is one all would want. */
const appA = { name: 'e2e-widget-a', values: { network: { web_port: 30183 } } };
const appB = { name: 'e2e-widget-b', values: { network: { web_port: 30184 } } };
const bystander = { name: 'e2e-widget-keep', values: { network: { web_port: 30185 } } };
const apps = [appA.name, appB.name, bystander.name];

const widget = dashboardLocators.appUpdates;
const appUpdatesSlot = { type: 'app-updates' };
const fullLayout: DashboardGroup[] = [{ layout: 'full', slots: [appUpdatesSlot] }];

/** The card waits on `app.query` before it renders anything but skeletons. */
const widgetLoadTimeoutMs = 30_000;

/**
 * Apps on a pool the suite did not make is somebody's. Moving Apps off it onto the shared pool would
 * stop their apps, so `appsPool.ensure` leaves it and the spec does not run there.
 */
let appsOnSomebodyElsesPool = false;

/** The admin's layout before the first test changed it. Captured once: see `dashboard-configure.e2e.ts`. */
let captured: CapturedDashState | undefined;

/** Deletes this spec's apps, keeping nginx's images for the next test's installs. */
function deleteAppsSteps(api: E2eApiClient): CleanupStep[] {
  return apps.map((name) => [`delete app "${name}"`, () => ensureAppAbsent(api, name, { keepImages: true })]);
}

test.beforeAll(async ({ api, appsPool }) => {
  appsOnSomebodyElsesPool = !(await appsPool.ensure());
  if (appsOnSomebodyElsesPool) {
    return;
  }

  await runCleanupSteps(deleteAppsSteps(api));
  // Moving Apps onto the pool, if `ensure` just did, starts a sync in the background. The seeded
  // installs need it finished.
  await syncCatalog(api);
  await Promise.all(images.map((image) => ensureImagePresent(api, image)));
});

test.beforeEach(async ({ api }) => {
  // Apps on another pool is a developer's own setup, which moving Apps onto `e2e_apps` would stop.
  test.skip(appsOnSomebodyElsesPool, 'Apps already use a pool the suite did not create.');

  captured ??= await captureDashState(api);
  await runCleanupSteps(deleteAppsSteps(api));
});

test.afterEach(async ({ api }) => {
  // Guarded: there is nothing to restore when `beforeEach` threw before capturing.
  if (captured) {
    await restoreDashState(api, captured);
  }
  if (appsOnSomebodyElsesPool || leavingTestData(`apps ${apps.join(', ')}`)) {
    return;
  }

  await runCleanupSteps(deleteAppsSteps(api));
});

test.afterAll(async ({ api }) => {
  if (appsOnSomebodyElsesPool || leavingTestData(`apps ${apps.join(', ')} and their images`)) {
    return;
  }

  // Apps first, since they run the images.
  await runCleanupSteps([
    ...apps.map((name): CleanupStep => [`delete app "${name}"`, () => ensureAppAbsent(api, name)]),
    ...images.map((image): CleanupStep => [`delete image "${image}"`, () => ensureImageAbsent(api, image)]),
  ]);
});

/** Installs nginx as `app`, at `oldRevision` so it has an update, or at the catalog's latest so it has none. */
async function seedNginx(
  api: E2eApiClient,
  app: { name: string; values: Record<string, unknown> },
  { outdated }: { outdated: boolean },
): Promise<void> {
  await seedCatalogApp(api, {
    name: app.name,
    catalogApp,
    train,
    values: app.values,
    ...(outdated ? { version: oldRevision } : {}),
  });
}

/**
 * Installs both outdated copies and, unless asked not to, the bystander, and checks the starting state every
 * test changes: the copies have an update and the bystander has none. Returns nginx's latest revision.
 */
async function seedApps(api: E2eApiClient, { withBystander = true } = {}): Promise<string> {
  await seedNginx(api, appA, { outdated: true });
  await seedNginx(api, appB, { outdated: true });
  if (withBystander) {
    await seedNginx(api, bystander, { outdated: false });
    expect((await readAppVersions(api, bystander.name))?.upgradeAvailable).toBe(false);
  }

  const versions = await readAppVersions(api, appA.name);
  const latestRevision = versions?.latestVersion;
  if (!latestRevision) {
    throw new Error(`app "${appA.name}" is not installed, or middleware reports no latest revision for it`);
  }
  // An update has to have somewhere to go, or every assertion after it holds before the click.
  expect(latestRevision).not.toBe(oldRevision);
  for (const name of [appA.name, appB.name]) {
    expect(await readAppVersions(api, name)).toMatchObject({ version: oldRevision, upgradeAvailable: true });
  }
  return latestRevision;
}

/** Waits until the app runs the latest revision, has nothing left to update, and is running again. */
async function expectUpdated(api: E2eApiClient, name: string, latestRevision: string): Promise<void> {
  await expect.poll(
    () => readAppVersions(api, name),
    { message: `app "${name}" should run the latest revision`, timeout: appInstallTimeoutMs },
  ).toMatchObject({ version: latestRevision, upgradeAvailable: false });
  await expect.poll(
    () => readAppState(api, name),
    { message: `app "${name}" should be running after the update`, timeout: appInstallTimeoutMs },
  ).toBe('RUNNING');
}

/** Writes the layout and reloads, since the app reads it at sign-in. */
async function openDashboardWith(page: Page, api: E2eApiClient, layout: DashboardGroup[]): Promise<void> {
  await writeDashState(api, layout);
  await goToDashboard(page);
  await page.reload();
  await expect(page.locator(widget.title)).toBeVisible({ timeout: widgetLoadTimeoutMs });
}

test('an admin adds the App Updates card at Full, Half and Quarter size, saves, and it survives a reload', async ({
  page, api,
}) => {
  await writeDashState(api, [{ layout: 'full', slots: [{ type: 'help' }] }]);
  await goToDashboard(page);
  await page.reload();
  await expect(page.locator(dashboardLocators.help.documentation)).toBeVisible({ timeout: widgetLoadTimeoutMs });
  await expect(page.locator(widget.title)).toHaveCount(0);

  await enterConfigureMode(page);
  for (const layoutToggle of [
    dashboardLocators.cardEditor.fullLayout,
    dashboardLocators.cardEditor.halvesLayout,
    dashboardLocators.cardEditor.quartersLayout,
  ]) {
    await addCardGroup(page, {
      layoutToggle,
      category: dashboardLocators.cardEditor.categoryApps,
      type: dashboardLocators.cardEditor.typeAppUpdates,
    });
  }
  await expect(page.locator(widget.title)).toHaveCount(3);
  await saveDashboard(page);

  const saved = await readDashState(api) as DashboardGroup[];
  expect(saved).toHaveLength(4);
  // The editor saves every slot of the layout, the ones left alone as empty.
  const emptySlot = { type: null };
  expect(saved.slice(1)).toMatchObject([
    { layout: 'full', slots: [appUpdatesSlot] },
    { layout: 'halves', slots: [appUpdatesSlot, emptySlot] },
    { layout: 'quarters', slots: [appUpdatesSlot, emptySlot, emptySlot, emptySlot] },
  ]);

  await page.reload();
  await expect(page.locator(widget.title).first()).toBeVisible({ timeout: widgetLoadTimeoutMs });
  await expect(page.locator(widget.title)).toHaveCount(3);
});

test('with no apps installed, the App Updates card links to Discover Apps', async ({ page, api }) => {
  await openDashboardWith(page, api, fullLayout);

  await expect(page.locator(widget.discoverApps)).toBeVisible({ timeout: widgetLoadTimeoutMs });
  await expect(page.locator(widget.status)).toHaveCount(0);
  await expect(page.locator(widget.updateAll)).toHaveCount(0);

  await page.locator(widget.discoverApps).click();
  await expect(page).toHaveURL(/\/apps\/available\/?$/);
});

test('with every app up to date, the App Updates card says so and offers no update', async ({ page, api }) => {
  await seedNginx(api, bystander, { outdated: false });
  expect((await readAppVersions(api, bystander.name))?.upgradeAvailable).toBe(false);

  await openDashboardWith(page, api, fullLayout);

  await expect(page.locator(widget.upToDate)).toHaveText('1 app is up to date', { timeout: widgetLoadTimeoutMs });
  await expect(page.locator(widget.status)).toHaveText('Up to date');
  await expect(page.locator(widget.app(bystander.name))).toHaveCount(0);
  await expect(page.locator(widget.updateAll)).toHaveCount(0);
});

test('the App Updates card lists each outdated app and its change, and links to it and to Installed Apps', async ({
  page, api,
}) => {
  const latestRevision = await seedApps(api);

  await openDashboardWith(page, api, fullLayout);

  await expect(page.locator(widget.status)).toHaveText('2 updates', { timeout: widgetLoadTimeoutMs });
  for (const name of [appA.name, appB.name]) {
    await expect(page.locator(widget.app(name))).toHaveText(name);
    await expect(page.locator(widget.change(name))).toHaveText(`Revision ${oldRevision} → ${latestRevision}`);
  }
  await expect(page.locator(widget.app(bystander.name))).toHaveCount(0);
  // The baseline for the read-only admin's test below: the same controls, usable.
  await expectUnlockedByRole(page, widget.update(appA.name));
  await expectUnlockedByRole(page, widget.updateAll);

  await page.locator(widget.app(appA.name)).click();
  await expect(page).toHaveURL(new RegExp(`/apps/installed/${train}/${appA.name}$`));
  await expect(page.locator(appRevisionLocators(appA.name).revision)).toHaveText(oldRevision);

  await goToDashboard(page);
  await page.locator(widget.installedApps).click();
  await expect(page).toHaveURL(/\/apps\/installed\/?$/);
  await expect(page.locator(installedAppLocators(appB.name).updates)).toHaveText('Revision available');
});

test('an admin updates one app from its row on the App Updates card, and the card drops it', async ({
  page, api,
}) => {
  const latestRevision = await seedApps(api, { withBystander: false });

  await openDashboardWith(page, api, fullLayout);
  await expect(page.locator(widget.status)).toHaveText('2 updates', { timeout: widgetLoadTimeoutMs });

  await openAppUpdateFromWidget(page, appA.name);
  await expect(page.locator(appUpdateDialogLocators.revisionChange)).toContainText(oldRevision);
  await expect(page.locator(appUpdateDialogLocators.revisionChange)).toContainText(latestRevision);
  await confirmAppUpdate(page);
  await expect(page.locator(jobDialogLocators.title)).toBeHidden({ timeout: appInstallTimeoutMs });

  // The card follows `app.query`'s change events, with no reload.
  await expect(page.locator(widget.app(appA.name))).toHaveCount(0, { timeout: appInstallTimeoutMs });
  await expect(page.locator(widget.status)).toHaveText('1 update');
  await expect(page.locator(widget.app(appB.name))).toBeVisible();

  await expectUpdated(api, appA.name, latestRevision);
  expect(await readAppVersions(api, appB.name)).toMatchObject({ version: oldRevision, upgradeAvailable: true });
});

test('an admin presses Update All on the App Updates card, and every outdated app updates', async ({ page, api }) => {
  const latestRevision = await seedApps(api);
  const bystanderRevision = (await readAppVersions(api, bystander.name))?.version;

  await openDashboardWith(page, api, [{ layout: 'quarters', slots: [appUpdatesSlot] }]);
  await expect(page.locator(widget.count)).toHaveText('2', { timeout: widgetLoadTimeoutMs });

  await openAppUpdatesUpdateAll(page);
  await expect(page.locator(appBulkUpdateDialogLocators.appName(appA.name))).toBeVisible();
  await expect(page.locator(appBulkUpdateDialogLocators.appName(appB.name))).toBeVisible();
  await expect(page.locator(appBulkUpdateDialogLocators.anyAppName)).toHaveCount(2);
  await confirmAppsBulkUpdate(page);

  await expect(page.locator(widget.upToDate)).toHaveText('Up to date', { timeout: appInstallTimeoutMs });
  await expect(page.locator(widget.updateAll)).toHaveCount(0);

  await expectUpdated(api, appA.name, latestRevision);
  await expectUpdated(api, appB.name, latestRevision);
  expect((await readAppVersions(api, bystander.name))?.version).toBe(bystanderRevision);
});

test.describe('as a read-only administrator', () => {
  test.use({ authenticate: false });

  const account = roleAdmins.readOnly;

  test.beforeAll(async ({ api }) => {
    if (appsOnSomebodyElsesPool) {
      return;
    }
    await ensureRoleAdminAbsent(api, account);
    await ensureRoleAdminPresent(api, account);
  });

  test.afterAll(async ({ api }) => {
    if (appsOnSomebodyElsesPool || leavingTestData(`user "${account.username}"`)) {
      return;
    }
    await ensureRoleAdminAbsent(api, account);
  });

  test('Update and Update All are locked on the App Updates card', async ({ page, api, config }) => {
    await seedApps(api, { withBystander: false });
    // The account's own layout, written as the account: `auth.set_attribute` sets the caller's.
    await withClient(
      { ...config, username: account.username, password: account.password },
      (client) => writeDashState(client, fullLayout),
    );

    await signInAsRoleAdmin(page, account);
    await expect(page.locator(widget.status)).toHaveText('2 updates', { timeout: widgetLoadTimeoutMs });
    await expect(page.locator(widget.app(appA.name))).toBeVisible();

    await expectLockedByRole(page, widget.update(appA.name));
    await expectLockedByRole(page, widget.update(appB.name));
    await expectLockedByRole(page, widget.updateAll);
  });
});
