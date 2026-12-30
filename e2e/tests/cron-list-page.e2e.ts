/**
 * Stories: the full Cron Jobs list, reached from the card title on System > Advanced Settings. It has its own
 * search, row tag and detail-row Edit with no first-time warning, so the card's specs say nothing about it.
 * The search filters the Users column alone, so the target runs as its own user and the bystander as root.
 * The list also shows when a job runs next, and a custom schedule reopened from it keeps its days.
 */
import { ensureCronjobAbsent, ensureCronjobPresent, findCronjob, type CronSchedule } from '../fixtures/cron';
import { ensureUserAbsent, ensureUserPresent } from '../fixtures/users';
import { openAdvancedSettingsList } from '../flows/advanced-settings';
import { saveCronForm } from '../flows/cron';
import { expandTaskListRow, searchTaskList } from '../flows/data-protection';
import { applyCustomSchedule, openCustomSchedule } from '../flows/scheduler';
import { cronLocators, schedulerLocators } from '../locators/cron';
import { infoDialogLocators } from '../locators/dialogs';
import type { E2eApiClient } from '../support/api/client';
import { leavingTestData, runCleanupSteps } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

/** The user the target runs as, and what the search looks for. */
const cronUser = 'e2ecronpage';

const targetCommand = 'echo e2e-cron-page-target';
const targetDescription = 'Cron page target';
const editedDescription = 'Edited from the page';

/** Runs as root, so the search for {@link cronUser} has to hide it. */
const bystanderCommand = 'echo e2e-cron-page-bystander';
const bystanderDescription = 'Cron page bystander';

const repeatedCommand = 'echo e2e-cron-page-repeated';
const repeatedDescription = 'Cron page repeated values';

const allCommands = [targetCommand, bystanderCommand, repeatedCommand];

/** The first of every month, so neither job is likely to run during the test. */
const monthly: CronSchedule = {
  minute: '0', hour: '0', dom: '1', month: '*', dow: '*',
};

/**
 * Sundays, 9:00 to 17:00. Middleware accepts a list that has the same value twice: noon is also in 9-17, and
 * 0 and 7 are both Sunday.
 */
const repeatedValues: CronSchedule = {
  minute: '0', hour: '9-17,12', dom: '*', month: '*', dow: '0,7',
};

/** The jobs before the user: a job cannot outlive the user it runs as. */
async function removeEverything(api: E2eApiClient): Promise<void> {
  await runCleanupSteps([
    ...allCommands.map((command): [string, () => Promise<void>] => [
      `remove the cron job running "${command}"`, () => ensureCronjobAbsent(api, command),
    ]),
    [`remove the user ${cronUser}`, () => ensureUserAbsent(api, cronUser)],
  ]);
}

test.beforeEach(async ({ api }) => {
  await removeEverything(api);
});

test.afterEach(async ({ api }) => {
  if (leavingTestData(`the cron jobs running ${allCommands.join(', ')} and user ${cronUser}`)) {
    return;
  }

  await removeEverything(api);
});

test('the Cron Jobs card title opens the full list, where search narrows by user and Edit changes the job that was picked', async ({
  page,
  api,
}) => {
  await ensureUserPresent(api, cronUser);
  await ensureCronjobPresent(api, {
    command: targetCommand, description: targetDescription, schedule: monthly, user: cronUser,
  });
  await ensureCronjobPresent(api, { command: bystanderCommand, description: bystanderDescription, schedule: monthly });
  const target = await findCronjob(api, targetCommand);
  if (!target) {
    throw new Error('the cron job seeded over the API is not there to edit');
  }

  const { list, form } = cronLocators;
  await openAdvancedSettingsList(page, {
    link: cronLocators.card.title,
    route: /\/system\/cron\/?$/,
    arrived: list.add,
  });

  await expect(page.locator(list.row(targetCommand, targetDescription))).toBeVisible();
  await expect(page.locator(list.row(bystanderCommand, bystanderDescription))).toBeVisible();

  await searchTaskList(page, cronUser);
  await expect(page.locator(list.row(targetCommand, targetDescription))).toBeVisible();
  await expect(page.locator(list.row(bystanderCommand, bystanderDescription))).toBeHidden();

  await expandTaskListRow(page, list.command(targetCommand, targetDescription), list.edit(target.id));
  await page.locator(list.edit(target.id)).click();

  // The card raises the first-time warning before its form; the page goes straight to the form.
  await expect(page.locator(form.command)).toHaveValue(targetCommand);
  await expect(page.locator(infoDialogLocators.title)).toBeHidden();

  await page.locator(form.description).fill(editedDescription);
  await saveCronForm(page);

  // The row tag carries the description, so the edited row is looked up again under it.
  await expect(page.locator(list.description(targetCommand, editedDescription))).toHaveText(editedDescription);
  await expect(page.locator(list.row(targetCommand, targetDescription))).toBeHidden();

  // The same record, by id: an update, not a delete and a create.
  expect(await findCronjob(api, targetCommand)).toMatchObject({
    id: target.id,
    description: editedDescription,
    user: cronUser,
  });
  expect(await findCronjob(api, bystanderCommand)).toMatchObject({
    description: bystanderDescription,
    user: 'root',
  });
});

test('a cron job whose schedule has the same value twice shows its next run, and keeps its day when the schedule is reopened', async ({
  page,
  api,
}) => {
  await ensureCronjobPresent(api, {
    command: repeatedCommand, description: repeatedDescription, schedule: repeatedValues,
  });
  const seeded = await findCronjob(api, repeatedCommand);
  if (!seeded) {
    throw new Error('the cron job seeded over the API is not there to edit');
  }

  const { list, form } = cronLocators;
  await openAdvancedSettingsList(page, {
    link: cronLocators.card.title,
    route: /\/system\/cron\/?$/,
    arrived: list.add,
  });

  // At most a week away: "in 6 days", "in about 3 hours", "in 5 min.".
  await expect(page.locator(list.nextRun(repeatedCommand, repeatedDescription))).toHaveText(/^in .*(min|hour|day)/);

  await expandTaskListRow(page, list.command(repeatedCommand, repeatedDescription), list.edit(seeded.id));
  await page.locator(list.edit(seeded.id)).click();
  await expect(page.locator(form.command)).toHaveValue(repeatedCommand);

  await openCustomSchedule(page, 'schedule');
  await expect(page.locator(schedulerLocators.hours)).toHaveValue(repeatedValues.hour);
  await expect(page.locator(schedulerLocators.weekday('Sun'))).toBeChecked();
  await expect(page.locator(schedulerLocators.weekday('Mon'))).not.toBeChecked();
  await applyCustomSchedule(page);
  await saveCronForm(page);

  // The dialog writes weekdays by name, so the readback also says that Done's schedule was the one saved.
  expect(await findCronjob(api, repeatedCommand)).toMatchObject({
    id: seeded.id,
    schedule: { ...repeatedValues, dow: 'sun' },
  });
});
