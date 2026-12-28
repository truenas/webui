/**
 * The custom schedule dialog every `ix-scheduler` opens, driven through the UI.
 * Shared by every task form that has a schedule.
 */
import { expect, type Page } from '@playwright/test';
import { selectOption } from './storage';
import { schedulerLocators } from '../locators/cron';

/** What to type into the dialog, and which weekdays to untick. */
export interface CustomSchedule {
  minutes: string;
  hours: string;
  /** "Days of Month". */
  days: string;
  /** Days of Week labels to untick — `Sun`, `Mon`. Every one starts ticked; see {@link chooseCustomSchedule}. */
  untickWeekdays: string[];
}

/**
 * Picks "Create Custom schedule" on the `ix-scheduler` bound to `control` (usually `schedule`).
 *
 * The dialog opens on the current schedule when that is a custom one, and on Hourly otherwise.
 */
export async function openCustomSchedule(page: Page, control: string): Promise<void> {
  const dialog = schedulerLocators;
  await selectOption(page, dialog.presets(control), dialog.createCustom(control));
  await expect(page.locator(dialog.minutes)).toBeVisible();
}

/** Presses Done, which hands the dialog's crontab to the select. */
export async function applyCustomSchedule(page: Page): Promise<void> {
  await page.locator(schedulerLocators.done).click();
  await expect(page.locator(schedulerLocators.done)).toBeHidden();
}

/**
 * Opens the custom schedule dialog on the `ix-scheduler` bound to `control`, fills it in, and presses Done.
 *
 * From a preset the dialog opens on Hourly, every weekday ticked; each weekday to untick is asserted ticked
 * first, so a dialog that opened otherwise fails here. The ticked weekdays become the crontab's day-of-week,
 * by name in Mon…Sun order (`mon,tue,…`).
 */
export async function chooseCustomSchedule(page: Page, control: string, schedule: CustomSchedule): Promise<void> {
  const dialog = schedulerLocators;
  await openCustomSchedule(page, control);

  await page.locator(dialog.minutes).fill(schedule.minutes);
  await page.locator(dialog.hours).fill(schedule.hours);
  await page.locator(dialog.days).fill(schedule.days);
  for (const label of schedule.untickWeekdays) {
    const weekday = page.locator(dialog.weekday(label));
    await expect(weekday).toBeChecked();
    await weekday.click();
    await expect(weekday).not.toBeChecked();
  }

  await applyCustomSchedule(page);
}
