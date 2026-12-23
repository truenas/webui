# CLAUDE.md

This claude agent an expert in TypeScript, Angular, and scalable web application development. You write maintainable, performant, and accessible code following Angular and TypeScript best practices.

## TypeScript Best Practices
- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Build and Test Commands
- Run `yarn ui reset` once to create the environment file. This must be done before running tests or building the UI.
- Build: `yarn build` or `yarn build:prod` for production
- Start dev server: `yarn start`
- Never run all tests with `yarn test`. Instead test changed files: `yarn test:changed` or test individual files.
- Run specific test: `yarn test src/app/path/to/file.spec.ts`
- Lint code: `yarn lint` or `yarn lint:fix` to auto-fix issues. Wait for longer when linting. Accepts file arguments: `yarn lint src/path/to/file.ts`
- Run `yarn ui remote -i <some_ip>` to prepare UI for being served. Re-run this command after running `yarn build`.
- Generate authenticated URL: `yarn auth-url /target-path` (for Playwright testing)
- Ignore strict null check, i.e. don't run: `yarn strict-null-checks`
- Node version is pinned in `.node-version`. Bumping it also needs both `SHA256SUM` values in `debian/fetch_node.sh` updated — see "Updating Node.js" in `docs/setup.md`.

## High-Level Architecture

### State Management (NgRx)
The application uses NgRx for state management. Each feature follows this pattern:
- `store/[feature]/actions.ts` - Action definitions
- `store/[feature]/effects.ts` - Side effects, API calls
- `store/[feature]/reducer.ts` - State mutations
- `store/[feature]/selectors.ts` - Memoized state queries

Key state slices: systemConfig, preferences, services, jobs, alerts, networkInterfaces

Page/feature state lives in `@Injectable()` stores built on `@ngrx/signals`, not in the global store.
`@ngrx/component-store` has been removed and is banned by lint; see `docs/devs/signal-stores.md` for the pattern.

### Service Architecture
- **ApiService** (`modules/websocket/api.service.ts`): Central WebSocket API communication, typed by `@truenas/api-client` (see `docs/devs/typed-api-client.md`)
- **ConnectionService** (`modules/websocket/connection.service.ts`): WebSocket connection state
- **AuthService**: Authentication and authorization
- **ErrorHandlerService**: Centralized error handling
- Domain services follow pattern: `services/[domain].service.ts`

### Data Flow Pattern
1. Component dispatches action
2. Effect catches action, calls ApiService
3. ApiService makes WebSocket call
4. Effect dispatches success/failure action
5. Reducer updates state
6. Component subscribes to selector

### Routing Structure
- Lazy loaded feature modules under `pages/`
- Admin layout wraps authenticated routes
- Guards: AuthGuard, WebSocketGuard, TranslationsGuard

## Code Style Guidelines
- **Angular Component Naming**: Use kebab-case with prefix `ix-` (e.g., `ix-my-component`)
- **Own components**: Use `tn-icon` for icons. Build forms from `<tn-form-field>` wrapping a `tn-*` control (`tn-input`, `tn-select`, `tn-checkbox`, …); the legacy `ix-*` form controls have been deleted.
- **Tables**: Give every `tn-table` column a `label` (enforced by `webui/tn-table-column-label`), and put row actions in `tnRowActionsDef`. Tables are moving to tn-table's card layout on narrow screens; see `docs/devs/tn-table-cards.md`.
- **New forms**: Write them with signal forms (`form()` from `@angular/forms/signals`), see `docs/devs/signal-forms.md`. `webui/no-new-reactive-forms` rejects new `FormBuilder`/`FormGroup`/`FormArray`; existing reactive forms are listed in `eslint-suppressions.json`.
- **Templates**: Use Angular embedded control syntax (e.g. @if, @for) instead of ngIf, ngFor.
- **File Naming**: Kebab-case with specific suffixes (.component.ts, .service.ts, etc.)
- **Scope**: Use `private` on methods and fields only used in the component. Use `protected` for methods and fields used in component and template.
- **Functions/Variables**: Use camelCase, Observable variables end with `$`
- **Types/Interfaces**: Use PascalCase, enforce explicit types
- **Import Order**: External modules first, then internal modules, no relative imports (use 'app' alias)
- **Line Length**: Maximum 120 characters
- **Prefer**: Signals over @Output, standalone components, OnPush change detection
- **Error Handling**: Throw Error objects only, use explicit error types.

### Dependency Injection Pattern
Use the `inject()` function instead of constructor parameters for dependency injection:

**Preferred** (using `inject()`):
```typescript
export class MyComponent {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
}
```

**Avoid** (constructor injection):
```typescript
export class MyComponent {
  constructor(
    private fb: FormBuilder,
    private api: ApiService,
  ) {}
}
```

**Benefits of `inject()` pattern**:
- Cleaner, more readable code
- No need to maintain constructor parameter lists
- Better tree-shaking and smaller bundle sizes
- Consistent with Angular's modern APIs
- Works seamlessly with functional guards and interceptors

**ESLint enforcement**: The `@angular-eslint/prefer-inject` rule is enabled to ensure consistent usage across the codebase.

### Modern Angular Patterns

**RxJS Cleanup**: Use `takeUntilDestroyed(this.destroyRef)` from `@angular/core/rxjs-interop`.

**Host Metadata**: Use `host: { '(click)': 'onClick()', '[class]': 'cssClass' }` instead of `@HostListener` and `@HostBinding` decorators.

**Dynamic Components**: Use `inputBinding('prop', () => value)` with `createComponent` instead of `componentRef.setInput()`.

**Zoneless**: The app runs without zone.js (`provideZonelessChangeDetection()`), so nothing re-renders just because a timer, promise or event fired. State a template reads must be a signal, or the code that writes it must call `cdr.markForCheck()` — this matters for plain fields written from `subscribe`, `setTimeout`, promises, `document`/`window` listeners and third-party callbacks. `webui/no-unmarked-async-field-write` (`eslint-rules/`) flags a non-`private` component field written from such a callback that neither marks for check nor sets a signal; it cannot see writes made inside helper methods, inherited fields or third-party callbacks it does not know, so keep fields the template does not read `private`. Don't add `NgZone` (`run`/`runOutsideAngular` are no-ops).

## Testing Guidelines
- Cover main happy paths.
- Write tests using Jest and Spectator.
- You MUST use harnesses over spectator when possible, including native Angular harnesses and our custom harnesses like IxFormHarness or IxIconHarness.
- Never locate elements by their `data-test` id — that attribute is for the e2e suite under `e2e/`. Use a harness, or a semantic query (by role, accessible name, visible text, or component selector). Enforced by `no-restricted-syntax` on `src/**/*.spec.ts`; asserting on the attribute (`toHaveAttribute('data-test', ...)`) and dumping the ids a row renders (`queryAll('[data-test]')`) stay allowed.
- When mocking data, always provide minimally sufficient number of properties in the object and use `as Interface` casting. Do NOT provide full objects.
- When mocking services, `mockProvider(MyService)` without mocking specific methods is usually enough.
- Do not use done callbacks - use async/await
- Specs run zoneless too: `fakeAsync`/`tick`/`flush` don't work. Use Jest fake timers (`jest.useFakeTimers()` + `jest.advanceTimersByTime[Async]`) or `await fixture.whenStable()`. `whenStable()` waits for mocked API answers but not for timers, debounces or tooltip delays — advance those explicitly.

## Branch and Commit Guidelines
- Branch naming: `NAS-<issue number>` (e.g., `NAS-12345`) when a ticket exists; otherwise a short descriptive name.
  A ticket is not required to *open* a PR — add the `jira` label and bugclerk creates one and adds its key to the
  PR title — but the title must reference a ticket before merge (the `check-ticket` workflow enforces this).
- Commit messages: prefer `NAS-<issue number>: <description>`. No hook enforces or prepends it any more —
  what lands on master is the PR title, set on GitHub.
- Keep commit message short (to one line).

## Browser testing: which tool

Three different things use Playwright here, for three different jobs. Reaching
for the wrong one wastes a lot of time.

| Job | Use |
|---|---|
| Look at a page you are working on — read it, click through it, screenshot it | **Playwright MCP**, below |
| Find the `data-test` value for an element | `yarn e2e:ui` and its locator picker |
| Run or write a regression test against a real appliance | The E2E suite — see `e2e/README.md` and `e2e/CLAUDE.md` |

The MCP is for looking; the suite is for asserting. Do not write regression
tests by scripting the MCP, and do not run the whole suite to find one selector.

## Playwright MCP for Browser Testing

**Setup**: nothing to install. The server is defined in `.mcp.json`, which runs
it with `npx @playwright/mcp@latest`; `.claude/settings.json` allowlists the
tools and sets `enableAllProjectMcpServers`.

> **Do not add `@playwright/mcp` to `package.json`.** npx resolves the server on
> its own and never reads `node_modules`, so the dependency buys nothing — and it
> is actively harmful: it pulls a newer `playwright-core` that yarn hoists over
> the `@playwright/test` the E2E suite pins, after which `playwright test`
> collects **0 tests** with "You have two different versions of
> @playwright/test". It was in `package.json` once, for exactly this reason.

**Quick Start**:
1. Generate authenticated URL: `yarn auth-url /target-path`
2. Navigate: `mcp__playwright__browser_navigate` with the URL
3. Wait for page: `mcp__playwright__browser_wait_for` (5+ seconds)
4. Take snapshot: `mcp__playwright__browser_snapshot`

**Authentication Flow**:
```bash
# Generate authenticated URL (bypasses 15+ second login)
yarn auth-url /credentials/kmip
# Output: http://localhost:4200/credentials/kmip?token=...

# Custom credentials via environment variables (defaults: root/testing)
AUTH_USERNAME=truenas_admin AUTH_PASSWORD=truenas yarn auth-url /dashboard

# Use the URL with Playwright MCP
mcp__playwright__browser_navigate(url)
mcp__playwright__browser_wait_for(time: 5)  # Wait for redirect + load
mcp__playwright__browser_snapshot()         # See the page
```

**Important Notes**:
- **Custom credentials**: `auth-url` defaults to `root`/`testing`. Override with `AUTH_USERNAME` and `AUTH_PASSWORD` env vars.
- **Login redirect is normal**: Page redirects to login page first, then auto-authenticates with token.
- **Wait for `ix-admin-layout`**: Don't take snapshots until the main admin layout (ix-admin-layout) appears.
- **Token TTL**: 2 hours, credentials are read from environment variables or fall back to defaults.
- **Browser sessions**: If browser gets stuck, restart Claude Code session

**Available Tools**:
- `browser_navigate` - Navigate to URL
- `browser_snapshot` - View page content (preferred)
- `browser_take_screenshot` - Capture images
- `browser_click/type/hover` - Interact with elements
- `browser_wait_for` - Wait for text/time
- `browser_tab_*` - Manage tabs
