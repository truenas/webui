/**
 * Stories: an admin starts, stops, restarts, resets, suspends, resumes and powers off a VM from its row; the VM has
 * no devices or OS and sits at firmware, the most a nested guest on CI can do. States come from `vm.query`; a restart
 * is told from a no-op by a changed `pid`, a resume from a restart by an unchanged one, and a reset, invisible to
 * `vm.query`, by the page's `vm.reset` call and its answer. The list closes an open row on any state change, so every
 * click goes through `clickVmRowAction`, which reopens it.
 */
import {
  ensureVmAbsent, ensureVmPresent, findVm, requireVirtualization, startVm,
} from '../fixtures/virtual-machines';
import {
  clickVmRowAction, expandVmRow, powerOffVmFromRow, resetVmFromRow, stopVmFromRow,
} from '../flows/virtual-machines';
import { virtualMachinesLocators } from '../locators/virtual-machines';
import type { E2eApiClient } from '../support/api/client';
import { apiCallsTo } from '../support/api-calls';
import { leavingTestData } from '../support/cleanup';
import { expect, test } from '../support/fixtures';

test.use({ recordApiCalls: true });

/** Provisioned over the API with no devices, 512 MiB, and never left behind. */
const vm = 'e2e_vm_power';

/**
 * How long a stop waits for the guest before forcing it, in seconds. Nothing in the guest answers
 * the request, so a stop or a restart always waits this out; the fixture's 90 would be the floor.
 */
const shutdownTimeout = 10;

/** A ceiling on a start, a stop or a restart landing in `vm.query`, the shutdown timeout included. */
const stateTimeoutMs = 120_000;

test.beforeEach(async ({ api }) => {
  await requireVirtualization(api);
  await ensureVmAbsent(api, vm);
});

test.afterEach(async ({ api }) => {
  if (leavingTestData(`the VM "${vm}"`)) {
    return;
  }

  // The fixture deletes with `force`, which takes a VM a failed test left running.
  await ensureVmAbsent(api, vm);
});

/** The VM's state as `vm.query` reports it, or undefined if it is gone. */
async function stateOf(api: E2eApiClient): Promise<string | undefined> {
  return (await findVm(api, vm))?.state;
}

/** Starts the VM over the API, for a test about what is done to a running one. */
async function startOverApi(api: E2eApiClient, id: number): Promise<void> {
  await startVm(api, id);
  await expect.poll(() => stateOf(api), { timeout: stateTimeoutMs }).toBe('RUNNING');
}

test('an admin starts a stopped VM, then stops it', async ({ page, api }) => {
  const id = await ensureVmPresent(api, vm, shutdownTimeout);
  const { row, rowAction } = virtualMachinesLocators;

  await expandVmRow(page, vm, id);
  await expect(page.locator(row.running(vm))).not.toBeChecked();
  await clickVmRowAction(page, vm, rowAction.start(id));

  await expect(page.locator(row.running(vm))).toBeChecked({ timeout: stateTimeoutMs });
  expect(await stateOf(api)).toBe('RUNNING');

  // Stop renders only while the VM runs, so reaching it is the row's running-state buttons appearing.
  await stopVmFromRow(page, vm, id);

  await expect(page.locator(row.running(vm))).not.toBeChecked({ timeout: stateTimeoutMs });
  expect(await stateOf(api)).toBe('STOPPED');
});

test('an admin restarts a running VM', async ({ page, api }) => {
  const id = await ensureVmPresent(api, vm, shutdownTimeout);
  await startOverApi(api, id);
  const before = await findVm(api, vm);
  // The pid is what tells a restart from a no-op, so the test cannot make its claim without one.
  expect(before?.pid).toEqual(expect.any(Number));

  await expandVmRow(page, vm, id);
  await clickVmRowAction(page, vm, virtualMachinesLocators.rowAction.restart(id));

  await expect
    .poll(async () => {
      const after = await findVm(api, vm);
      return after?.state === 'RUNNING' && after.pid !== before?.pid;
    }, { timeout: stateTimeoutMs })
    .toBe(true);
});

test('an admin resets a running VM, then powers it off', async ({ page, api }) => {
  const id = await ensureVmPresent(api, vm, shutdownTimeout);
  await startOverApi(api, id);

  await expandVmRow(page, vm, id);
  await resetVmFromRow(page, vm, id);

  // A reset leaves the machine running and changes nothing else `vm.query` reports.
  await expect
    .poll(() => apiCallsTo(page, 'vm.reset').map((call) => call.answer), { timeout: stateTimeoutMs })
    .toEqual(['result']);
  expect(await stateOf(api)).toBe('RUNNING');

  await powerOffVmFromRow(page, vm, id);

  await expect.poll(() => stateOf(api), { timeout: stateTimeoutMs }).toBe('STOPPED');
});

test('an admin suspends a running VM, then resumes it', async ({ page, api }) => {
  const id = await ensureVmPresent(api, vm, shutdownTimeout);
  await startOverApi(api, id);
  const before = await findVm(api, vm);
  // Resume continues the same process; a changed pid would mean the VM was restarted instead.
  expect(before?.pid).toEqual(expect.any(Number));
  const { row, rowAction } = virtualMachinesLocators;

  await expandVmRow(page, vm, id);
  await clickVmRowAction(page, vm, rowAction.suspend(id));

  await expect.poll(() => stateOf(api), { timeout: stateTimeoutMs }).toBe('SUSPENDED');
  // The switch reads off for a suspended VM, so the label beside it is what tells it from a stopped one.
  await expect(page.locator(row.suspended(vm))).toBeVisible();
  await expect(page.locator(row.running(vm))).not.toBeChecked();

  // A suspended VM's panel explains itself in a banner and offers Resume in place of Start. The state change closed
  // the row, so it is reopened first.
  await expect(async () => {
    if (!(await page.locator(rowAction.edit(id)).isVisible())) {
      await page.locator(row.name(vm)).click();
    }
    await expect(page.locator(rowAction.suspendedBanner(id))).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.locator(rowAction.start(id))).toBeHidden();
  await clickVmRowAction(page, vm, rowAction.resume(id));

  await expect
    .poll(async () => {
      const after = await findVm(api, vm);
      return { state: after?.state, pid: after?.pid };
    }, { timeout: stateTimeoutMs })
    .toEqual({ state: 'RUNNING', pid: before?.pid });
  await expect(page.locator(row.suspended(vm))).toBeHidden();
  await expect(page.locator(row.running(vm))).toBeChecked();
});
