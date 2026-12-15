/**
 * Story: an admin fails the pair over from the Dashboard; the app rides out the switch, signs in again through
 * the VIP, and finds controller 2 active with controller 1 as standby. The last link of the HA chain
 * (`playwright.config.ts`), after `ha-setup`. Its project goes through the VIP (`haThroughVip`), but `api` is
 * connected to controller 1 and loses its socket with the VIP, so everything after failover uses a fresh one.
 */
import { readFailover, requireHa } from '../fixtures/ha';
import { awaitAdminShell, submitSignIn } from '../flows/auth';
import { initiateFailover } from '../flows/ha';
import { haStatusLocators } from '../locators/ha';
import { signinLocators } from '../locators/signin';
import { withClient } from '../support/api/client';
import { expect, test } from '../support/fixtures';
import { recordWebSockets } from '../support/websocket-log';

/** Controller 1 reboots out of the way; controller 2 imports the pool and takes the VIP. */
const failoverTimeoutMs = 5 * 60_000;

/** Controller 1 back from its reboot as the standby, and HA healthy again. */
const haBackTimeoutMs = 10 * 60_000;

test('an admin fails the pair over to controller 2, and HA comes back with controller 1 standing by', async ({
  page, api, config,
}) => {
  requireHa(config);

  expect(await readFailover(api), 'controller 1 active, HA healthy').toEqual({
    licensed: true, status: 'MASTER', node: 'A', reasons: [],
  });

  // What the app asks of middleware from here on, attached to the result:
  // the trace records no WebSocket frames, and a failover is all sockets.
  const attachWebSockets = recordWebSockets(page, test.info());
  try {
    await failOverAndSignIn();
  } finally {
    await attachWebSockets();
  }

  async function failOverAndSignIn(): Promise<void> {
    await initiateFailover(page);

    // The app's own splash while the controller it talks to steps down, then
    // the sign-in page once the VIP answers again, from controller 2 — which
    // holds the sign-in until it has finished taking over: the pool imported,
    // its services started.
    await expect(page.locator(haStatusLocators.systemTaskMessage)).toBeVisible();
    await expect(page.locator(signinLocators.username)).toBeVisible({ timeout: failoverTimeoutMs });

    // Signed in on the page the app returned to by itself, without a reload,
    // and while controller 2 may still be taking over, as a user would: it
    // reports BACKUP and `LOC_FAILOVER_ONGOING` for the first part of its
    // `failover.events.vrrp_master` job, and the app waits that out
    // (`FailoverValidationService`).
    await expect(page.locator(signinLocators.username)).toBeEnabled({ timeout: failoverTimeoutMs });
    await submitSignIn(page, config.username, config.password);
    await awaitAdminShell(page, config.username, failoverTimeoutMs);
  }

  // Once controller 1 is back, as the standby, nothing is left in the
  // reasons HA is off — asked of middleware first, for the reason ha-setup
  // gives — and the topbar says so. A sign-in that times out while the pair
  // settles is one more poll, not the end of the wait: `expect.poll` gives up
  // at the first throw, so the error is returned as a value it keeps polling past.
  const readFailoverOrError = (): Promise<unknown> => withClient(config, readFailover)
    .catch((error: unknown) => ({ unreachable: error instanceof Error ? error.message : String(error) }));
  await expect.poll(readFailoverOrError, { timeout: haBackTimeoutMs, intervals: [5_000] }).toEqual({
    licensed: true, status: 'MASTER', node: 'B', reasons: [],
  });
  await expect(page.locator(haStatusLocators.indicatorEnabled)).toBeVisible();
});
