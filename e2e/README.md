# E2E test suite

Playwright tests that drive a real browser against a real TrueNAS appliance.

Run every command from the repository root.

> **These tests create and destroy pools.** Point them at a disposable VM, never
> at a NAS you care about.

---

## Setup

One-time, after `yarn install`:

```bash
yarn playwright install chromium
```

```bash
cp .env.example .env
```

Fill in `TN_PROFILE`, `TN_USERNAME`, `TN_PASSWORD` and `TN_HOST`.

`TN_HOST` is the appliance under test, and it is **required** — never inferred.
These tests export pools with `destroy: true` and delete users, so the target is
always something you said out loud.

In tree you can point webui at the appliance instead, which configures the dev
server, the API proxy **and** these tests together:

```bash
yarn ui remote -i <vm>
```

```ini
TN_HOST=auto
```

`auto` reads the address back out of `src/environments/environment.ts`. Every
run prints a banner naming the appliance it resolved and where the address came
from — read it before you walk away.

## Running

```bash
yarn e2e
```

```bash
yarn e2e --project=unauthenticated
```

```bash
yarn e2e fresh-install
```

The last form filters by filename substring.

Retries are off locally and on (once) in CI, so iterating already fails fast —
a retry on a slow failure only doubles the wait to learn the same thing. Pass
`--retries=1` if you are chasing something intermittent.

### Targets

| Profile | UI served from | Set up with |
|---|---|---|
| `shipped` | `https://<host>/ui/` — the appliance's own UI | nothing; works out of the box |
| `branch` | `http://localhost:4200/` — your working copy | `yarn start` in another terminal |

Use `shipped` unless you are testing UI changes you have not pushed. `branch`
runs your local code against the same appliance, but the dev server surfaces
developer-only dialogs the shipped UI never shows, so a failure there is not
always a real one.

Whichever you use, **the dev server and `TN_HOST` must be the same appliance**.
The login token is minted against one and redeemed by the other; when they
disagree, sign-in fails with nothing explaining why.

```bash
grep remote: src/environments/environment.ts
```

## Watching and debugging

Watch it run, slowed down enough to follow:

```bash
TN_SLOW_MO=600 yarn e2e:headed
```

Step through interactively, with a DOM snapshot at every action and a locator
picker — the best way to find a `data-test` value:

```bash
yarn e2e:ui
```

Record every test to `test-results/`:

```bash
TN_VIDEO=1 yarn e2e
```

Leave created pools, shares and users on the appliance to inspect:

```bash
TN_KEEP_TEST_DATA=1 yarn e2e
```

Cleanup still runs at the *start* of each test, so this changes only what a run
leaves behind, never what it finds.

After a run:

```bash
yarn e2e:report
```

For a failure, the trace is the fastest way in — network, console, and a DOM
snapshot per step:

```bash
yarn playwright show-trace test-results/<dir>/trace.zip
```

`test-results/` is wiped at the start of every run. Copy anything you want to
keep.

### Coverage

Every test records the middleware methods the UI called and the routes it
reached, from its first navigation or user input, into `test-results/e2e-coverage/`.
To compare them with what the UI can do:

```bash
yarn e2e:coverage                     # markdown to stdout
yarn e2e:coverage --out coverage.md   # and to a file
yarn e2e:coverage <dir>               # a downloaded `e2e-coverage` CI artifact
```

The UI's full set of methods and routes is read from `src/app`: method names at
API call sites, read from the TypeScript AST so comments do not count, and the
router config. A method name built at runtime, or held in anything typed more
loosely than a literal union, is missed, and is listed under "seen in the run
but not in the inventory" when a test calls it. Routes no link reaches are
listed on their own and left out of the total. CI writes one report for the
whole run, over every shard's results, into the summary of its `report` job. The header of `scripts/e2e-coverage.ts` explains how it works and
where it falls short.

### Timings

Every run also records where its time went, into `test-results/e2e-timings/`:
each test's hooks, fixtures and body from Playwright's step tree, and every
middleware request and job by method name. The step tree matters because the
duration Playwright reports for a test, and JUnit with it, leaves out
`beforeAll` and `afterAll` hooks and the worker fixtures it was first to need.

```bash
yarn e2e:timings                      # markdown to stdout
yarn e2e:timings --out timings.md     # and to a file
yarn e2e:timings <dir>                # a downloaded `e2e-timings` CI artifact
```

It shows how the run divides between signing in, hooks, test bodies and the
gaps between tests, how much of each was spent waiting on middleware, and the
slowest tests, files, jobs and calls. Each test's own breakdown goes to
`summary.json` beside the records. CI writes it into the summary of the same
`report` job. The records name hooks, fixtures and methods only, never what a
test typed or a call sent; see `e2e/support/timing-reporter.ts` and
`e2e/support/timings.ts`.

## Layout

```
e2e/
  tests/       journeys, named *.e2e.ts
  flows/       UI-driving actions      — signIn(), createRaidz2Pool()
  locators/    data-test values, one module per screen
  fixtures/    API-driving setup and teardown
  support/     config, auth, API client
  docs/        status.md — what an appliance must provide, and the known gaps
```

`playwright.config.ts` lives at the repository root, where the CLI looks for it.

## Adding a test

**1. Name it `*.e2e.ts`** under `e2e/tests/`. Not `*.spec.ts` — that belongs to
Jest, which would otherwise try to run it.

Put it in `tests/unauthenticated/` if it covers sign-in, sign-out or session
identity; those run without the token bypass. Everything else goes in `tests/`
and starts already signed in.

**2. Add selectors to `locators/`, never inline in the test.** Find the
`data-test` value by searching the template for `testId` or `tnTestId`, then work
out what is emitted — components prefix by type, so
`<tn-input [testId]="'username'">` becomes `data-test="input-username"`:

| Template | Emitted |
|---|---|
| `<tn-input [testId]="'username'">` | `input-username` |
| `<tn-button testId="save">` | `button-save` |
| `<tn-checkbox formControlName="create_smb">` | `checkbox-create-smb` (falls back to the control name) |
| `<tn-checkbox [formField]="form.create_smb">` | `checkbox-create-smb` (signal forms: the last path segment) |
| `<tn-select [testId]="'role'">` | `select-role`, options `option-role-<value>` |

Two gotchas. Option ids are kebab-cased, but a control declaring
`[optionTestIdKey]` may use lodash `kebabCase` instead of the library's, and the
two disagree — lodash turns `RAIDZ2` into `raidz-2`, the library into `raidz2`.
And a few components (`tn-tree-node`) write the value verbatim with no prefix.
When in doubt, `yarn e2e:ui` and click the element.

**If the element has no `data-test`, add one upstream** — in the webui template
or in `@truenas/ui-components`. Do not fall back to a CSS class or text match.
Both repos are in-house; see `docs/test_ids.md` in the component library.

**3. Put UI actions in `flows/`, preconditions in `fixtures/`.** A test must
never use the API to do the thing it is testing — that is the difference between
testing the UI and testing middleware. But it should use the API for state it
merely depends on: driving the pool wizard to test a *share* makes one broken
wizard fail six tests.

**4. Clean up in `afterEach`, over the API, unconditionally.** It has to run
after a failure too, which is when it matters most. A leaked pool holds its
disks and starves every later run. If your test changes global state — a
service, a system setting — restore that as well, or the next run silently
tests a different scenario.

**5. Wait on conditions, never on time.** No `waitForTimeout`. Playwright's
assertions retry on their own; middleware operations are jobs, so poll their
state with `expect.poll`. If you need a dialog, wait for it — `isVisible()`
does not wait, and probing for a dialog right after the click that opens it will
silently miss.

## CI

The suite runs in GitHub Actions on ephemeral GARM runners, each booting a
TrueNAS appliance of its own under qemu from a disk its scale set attaches,
and drives the UI built from the change under test rather than the one in the
appliance image. `docs/05-ci.md` describes the pipeline, what it needs outside
this repository, and what each early failure taught.
It runs nightly, and on every push to master and every same-repo pull request
that touches the UI, the suite or the pipeline. Any other branch can ask for a
run:

```bash
gh workflow run e2e.yml --ref <your-branch>
```

A pull request that only touches documentation, translations
(`src/assets/i18n/`) or unit specs (`*.spec.ts`) does not trigger it; note that
GitHub evaluates the path filter against everything the pull request changes,
so within a PR that touches code, every push runs it.

## Troubleshooting

| Symptom | Cause |
|---|---|
| `ConfigError` listing variables | `.env` incomplete; it names everything missing at once |
| `[EBUSY] Rate Limit Exceeded` | 20 unauthenticated calls per method per IP per minute. Authenticated calls are exempt, so this is sign-ins — wait a minute, or run fewer times in quick succession |
| Sign-in times out on `ix-admin-layout` | Usually `TN_HOST` and the dev server pointing at different appliances |
| `Max Concurrent Calls` dialog | Dev-build only; the shipped UI cannot produce it. An artifact of `branch`, not a real failure |
| Test needs *N* unused disks | A previous run leaked a pool, or the VM was provisioned with too few |
