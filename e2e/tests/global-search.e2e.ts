/**
 * Story: an admin finds pages and settings through the topbar's global search, returns to them via Recent
 * Searches, and is offered documentation for an unknown term. Search reads a static index filtered by role, and
 * queries users, groups and shares by name for "On This System"; every test runs as the full admin. Its only state
 * is Recent Searches in `localStorage` (`recentSearches`), which each test resets. The shortcut is Ctrl+/ (⌘/ on
 * macOS); a bare `/` is unbound and not tested.
 */
import { ensureGroupAbsent } from '../fixtures/groups';
import { readTimezone } from '../fixtures/localization';
import { readSystemIdentity } from '../fixtures/system-info';
import { ensureUserAbsent, ensureUserPresent } from '../fixtures/users';
import {
  expectGlobalSearchClosed, expectGlobalSearchOpen, openGlobalSearch, searchFor,
} from '../flows/global-search';
import { goToGeneralSettings } from '../flows/navigation';
import { globalSearchLocators } from '../locators/global-search';
import { localizationLocators } from '../locators/localization';
import { servicesLocators } from '../locators/services';
import { terminalLocators } from '../locators/terminal';
import { usersLocators } from '../locators/users';
import { expect, test } from '../support/fixtures';

/** A page, and the term that finds it. Its index entry has no required role. */
const servicesPage = { term: 'Services', hierarchy: ['System', 'Services'] } as const;

/**
 * System > Shell, found by its own name and by "console", which only its synonyms hold. UI renders
 * only its first six results until "View More", so finding it there also means it ranks that high.
 */
const shellPage = { terms: ['shell', 'console'], hierarchy: ['System', 'Shell'] } as const;

/** A setting on System > General Settings, and the term that finds it. */
const timezoneSetting = {
  term: 'Timezone',
  hierarchy: ['System', 'General Settings', 'Localization', 'Timezone'],
} as const;

/** Letters no page, setting or synonym in the index comes near, so UI lists nothing. */
const unmatchedTerm = 'xqzvjkw';

/** The Help result offered for any term that is not one of the documentation keywords. */
const searchDocumentationFor = (term: string): string[] => [`Search Documentation for «${term}»`];

/**
 * The documentation search a Help result opens, as `getHelpSectionResults`
 * builds it: keyed on the appliance's major version, which `extractVersion`
 * reads as the first run of digits in `system.info`'s version string. A copy of
 * both on purpose — the URL has no other source to read it from.
 */
function documentationSearchUrl(version: string, term: string): string {
  const major = /(\d+)(?:\.\d+)*/.exec(version)?.[1];
  const base = major ? `https://www.truenas.com/docs/scale/${major}/search` : 'https://www.truenas.com/docs/search';
  return `${base}/?query=${term}`;
}

/** The debounce, one pass over a few hundred index entries, and a render. */
const resultsTimeoutMs = 10_000;

/** A route change and the page's first render. */
const landingTimeoutMs = 30_000;

test.beforeEach(async ({ page }) => {
  // Bare global rather than `window.*`: this callback is serialized and runs in
  // the page, where the lint rule's advice (inject Angular's WINDOW) has nothing
  // to refer to.
  await page.evaluate(() => localStorage.removeItem('recentSearches'));
});

test('typing the name of a page lists it under UI, and choosing it opens that page', async ({ page }) => {
  const { section, result } = globalSearchLocators;

  await openGlobalSearch(page);
  await searchFor(page, servicesPage.term);

  await expect(page.locator(result(servicesPage.hierarchy))).toBeVisible({ timeout: resultsTimeoutMs });
  await expect(page.locator(section.ui)).toBeVisible();

  await page.locator(result(servicesPage.hierarchy)).click();

  await expect(page).toHaveURL(/\/system\/services\/?$/, { timeout: landingTimeoutMs });
  await expect(page.locator(servicesLocators.row.row('ssh'))).toBeVisible({ timeout: landingTimeoutMs });
  await expectGlobalSearchClosed(page);
});

for (const term of shellPage.terms) {
  test(`searching "${term}" lists Shell under UI, and choosing it opens the Shell page`, async ({ page }) => {
    const { section, result } = globalSearchLocators;

    await openGlobalSearch(page);
    await searchFor(page, term);

    await expect(page.locator(result(shellPage.hierarchy))).toBeVisible({ timeout: resultsTimeoutMs });
    await expect(page.locator(section.ui)).toBeVisible();

    await page.locator(result(shellPage.hierarchy)).click();

    await expect(page).toHaveURL(/\/system\/shell\/?$/, { timeout: landingTimeoutMs });
    await expect(page.locator(terminalLocators.terminal)).toBeVisible({ timeout: landingTimeoutMs });
    await expectGlobalSearchClosed(page);
  });
}

test('choosing a setting from search lands on the page holding it', async ({ page, api }) => {
  const timezone = await readTimezone(api);

  await openGlobalSearch(page);
  await searchFor(page, timezoneSetting.term);
  await page.locator(globalSearchLocators.result(timezoneSetting.hierarchy)).click({ timeout: resultsTimeoutMs });

  await expect(page).toHaveURL(/\/system\/general\/?$/, { timeout: landingTimeoutMs });
  await expect(page.locator(localizationLocators.card.timezone)).toHaveText(timezone, { timeout: landingTimeoutMs });
  await expectGlobalSearchClosed(page);
});

test('Ctrl+/ opens search from any page', async ({ page }) => {
  // Sign-in lands on the Dashboard.
  await page.keyboard.press('ControlOrMeta+/');
  await expectGlobalSearchOpen(page);

  await page.keyboard.press('Escape');
  await expectGlobalSearchClosed(page);

  await goToGeneralSettings(page);
  await page.keyboard.press('ControlOrMeta+/');
  await expectGlobalSearchOpen(page);
});

test('a chosen result is under Recent Searches the next time search opens, until it is removed', async ({ page }) => {
  const { section, result, removeRecentSearch } = globalSearchLocators;

  await openGlobalSearch(page);
  await searchFor(page, servicesPage.term);
  await page.locator(result(servicesPage.hierarchy)).click({ timeout: resultsTimeoutMs });
  await expect(page).toHaveURL(/\/system\/services\/?$/, { timeout: landingTimeoutMs });
  await expectGlobalSearchClosed(page);

  // Opened with nothing typed, search lists what was chosen before.
  await openGlobalSearch(page);
  await expect(page.locator(section.recentSearches)).toBeVisible();
  await expect(page.locator(result(servicesPage.hierarchy))).toBeVisible();

  await page.locator(removeRecentSearch(servicesPage.hierarchy)).click();

  await expect(page.locator(result(servicesPage.hierarchy))).toBeHidden();
  // It was the only one, so the section goes with it.
  await expect(page.locator(section.recentSearches)).toBeHidden();
  const stored = await page.evaluate(() => localStorage.getItem('recentSearches'));
  expect(JSON.parse(stored ?? '[]')).toEqual([]);
});

test.describe('On This System', () => {
  /**
   * A throwaway local account. `ensureUserPresent` also makes a primary group of the same name, which the search
   * finds under Groups too, so teardown removes both.
   */
  const username = 'e2e_global_search_user';

  test.beforeEach(async ({ api }) => {
    await ensureUserAbsent(api, username);
    await ensureGroupAbsent(api, username);
  });

  test.afterEach(async ({ api }) => {
    await ensureUserAbsent(api, username);
    await ensureGroupAbsent(api, username);
  });

  test('typing a user\'s name lists it under On This System, and choosing it opens that user', async ({ page, api }) => {
    const { section, userResult } = globalSearchLocators;
    await ensureUserPresent(api, username);

    await openGlobalSearch(page);
    await searchFor(page, username);

    await expect(page.locator(userResult(username))).toBeVisible({ timeout: resultsTimeoutMs });
    await expect(page.locator(section.system)).toBeVisible();

    await page.locator(userResult(username)).click();

    await expect(page).toHaveURL(/\/credentials\/users\?username=/, { timeout: landingTimeoutMs });
    // Delete is keyed on the selected user, so it shows that this user's details are open.
    await expect(page.locator(usersLocators.deleteUser(username))).toBeVisible({ timeout: landingTimeoutMs });
    await expectGlobalSearchClosed(page);
  });
});

test('a term matching nothing shows an empty UI section and offers a documentation search', async ({ page, api }) => {
  const { section, result, anyResult } = globalSearchLocators;
  const { version } = await readSystemIdentity(api);
  const expectedUrl = documentationSearchUrl(version, unmatchedTerm);

  // The result opens the documentation in a new tab. Answer that tab here, so
  // the test reads where it was sent without depending on, or reaching, the
  // public site.
  await page.context().route('https://www.truenas.com/**', (route) => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '',
  }));

  await openGlobalSearch(page);
  await searchFor(page, unmatchedTerm);

  const help = page.locator(result(searchDocumentationFor(unmatchedTerm)));
  await expect(help).toBeVisible({ timeout: resultsTimeoutMs });
  await expect(page.locator(section.help)).toBeVisible();
  // UI and On This System are still listed, with nothing under them: the Help entry is the only result.
  await expect(page.locator(section.ui)).toBeVisible();
  await expect(page.locator(section.system)).toBeVisible();
  await expect(page.locator(anyResult)).toHaveCount(1);

  const opened = page.waitForEvent('popup');
  await help.click();
  const docs = await opened;

  await expect(docs).toHaveURL(expectedUrl);
  await docs.close();
});
