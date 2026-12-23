# Tables on narrow screens: tn-table's card layout

Every `tn-table` in webui is moving from the default narrow-screen layout (`mobileLayout="scroll"`, where a too-wide
table scrolls sideways) to tn-table's card layout (`mobileLayout="cards"`, where each row becomes a card of labelled
fields). This page is the runbook for that migration and the rules for any table written after it.

The work runs in two phases, one pull request per area in each:

1. **Label every column.** Done, December 2026. The lint rule `webui/tn-table-column-label` keeps every column
   labelled.
2. **Switch to cards.** Sharing is done (#15221, #15222 and #15223) and is the reference for every other area. Read
   [How a card should look](#how-a-card-should-look) before you start, and open the sharing page it names.

Each area issue owns a set of folders, and no two issues share one, so their pull requests can merge in any order
without conflicting.

## Goals

A migrated table must meet all four. A pull request that trades one for another is not done.

1. **No loss of functionality.** Anything a user can read or do in a row on a wide screen, they can read or do on its
   card: every column's value, every row action, selection and batch operations, sorting, expanding a row, clicking a
   row to open its details, paging.
2. **Visibility.** On a 390px-wide phone, a row reads in full without scrolling sideways. Every value sits next to a
   label in words (never a column id like `full_name`), and the card's title identifies the row.
3. **Interactivity.** Row actions, the checkbox, the sort menu and "Details" are reachable by touch, without first
   scrolling the table to find them.
4. **The desktop table unchanged.** A table that is wide enough looks and behaves exactly as it did, header text
   included. The page around it may change: where the search, the buttons and the heading sit follows
   [The page around the table](#the-page-around-the-table) at every width.

## How the card layout works

- The switch follows the **table's container**, not the screen: below `cardBreakpoint` (640px of the container's
  content box) the rows render as cards. A table inside a narrow page card therefore shows cards on a laptop too, for
  example Backup Credentials, Certificates, and the Network static routes and IPMI cards at 1280–1366px. That is
  intended. Don't change `cardBreakpoint` to avoid it.
- **Card header**: the row's checkbox (when `selectable`), the **title**, and the row actions from `tnRowActionsDef`.
  The title is the column marked `cardTitle`; without one, it is the first displayed column that isn't `cardHidden`.
- **Fields**: the other columns as label/value pairs, highest `cardPriority` first, then in `displayedColumns` order.
  The first `cardPrimaryCount` (3) show on the card. The rest fold under **"More fields"**.
- **Details**: the `tnDetailRowDef` template, behind a "Details" toggle. When a table has a detail row, the fields past
  the first three move under "Details" too, so a card never has two disclosures.
- **Empty fields**: with `[cardEmptyPlaceholder]="true"`, a field with no value shows "—" instead of a label over
  nothing.
- **Toolbar** above the cards: "Select all" and a sort menu listing the sortable columns that aren't `cardHidden`.
- **Labels** come from `cardLabel`, then `label`, then the column's name. A `tnHeaderCellDef` template is never read
  for a card label, so a column with only a header template shows its raw id on the card.
- **Jest** has no layout, so a table under test measures as infinitely wide and stays in table mode. Existing specs
  keep passing. To test card mode, install `TnTableTesting.installResizeObserver()` in `beforeEach`, call
  `TnTableTesting.emitContainerWidth(320)`, and read cards with `TnTableHarness` (`getCardCount`, `getCardTitle`,
  `getCardFieldValue`, `getCardPrimaryFieldColumns`, `getCardSortColumn`).

## Rules

- **Every column has a `label`.** The lint rule `webui/tn-table-column-label` enforces it: an element with
  `tnColumnDef` inside `<tn-table>` without `label` or `[label]` fails `yarn lint`, `hideLabel` or not.
- **Stay inside the issue's folders.** Change only files in the folders the issue lists. If a change seems to need a
  file outside them, such as a shared helper, `eslint-suppressions.json` or a translation file, leave it and say so in
  the pull request. Importing a [shared style](#shared-styles) or helper from another folder is fine; editing it is
  not. Start from the latest master, and don't reformat lines you aren't changing.
- **Row actions live in `tnRowActionsDef`**, never in an `'actions'` column (#15104). In card mode the slot renders in
  the card header.
- **`cardHidden` never hides information.** Use it only for a column whose value already shows elsewhere on the card:
  in its title, or as the ["Disabled" badge](#the-enabled-switch). If a field is too long or too minor for the card,
  lower its `cardPriority` so it folds under "More fields".
- **Style cards only through the [shared styles](#shared-styles).** They reach into tn-table's and tn-card's markup in
  one place, so a library update is checked once. Don't write `.tn-table__*` or `[data-column]` rules in a component's
  own stylesheet. If the shared styles are missing something, say so in the pull request and leave the table as it is.
- **Reuse the header's existing string** for the label, character for character, so no new translation key appears.
  New strings are fine where a column had no header text. Don't edit `src/assets/i18n/*.json`: extraction is automated.
- **Keep test ids.** Don't change `uniqueRowTag`, `[testId]` or `rowTestId`. E2E selectors are built from them.
- **Don't change `cardBreakpoint`.** Change `cardPrimaryCount` only with a reason recorded in the pull request.

## Phase 1: label every column

Every existing table is done. The steps still apply to a new table.

`label` renders as the column's header text when there's no `tnHeaderCellDef`. So one input serves the desktop header
and the card, which the library recommends.

1. **A header that is only translated text** becomes `label`, and the template goes:

   ```html
   <!-- Before -->
   <ng-container tnColumnDef="name" [sortable]="true">
     <ng-template tnHeaderCellDef>{{ 'Name' | translate }}</ng-template>
     …
   </ng-container>

   <!-- After -->
   <ng-container tnColumnDef="name" [label]="'Name' | translate" [sortable]="true">
     …
   </ng-container>
   ```

2. **A header from a `titles()` signal** (the Data Protection lists) becomes `[label]="titles().name"`, and the
   template goes.
3. **A header template with more than text** (an icon, a tooltip, a checkbox) stays. Add `[label]` with the plain-text
   name as well, for the card.
4. **A blank header** (an icon or state column) gets a `[label]` that names the value, plus `[hideLabel]="true"`. The
   header still looks blank, but screen readers now announce it.
5. **Card title.** If the first displayed column doesn't tell rows apart, put `cardTitle` on the column that does.
   For example, Audit's first column is the service, so every card would read "Middleware".
6. **Priority.** The three fields shown first should be what a user scans a row for: its state, its size, what it
   points at. Set `cardPriority` only where the column order doesn't already give that.
7. **Default sort.** If the component sorts the list by default, bind it to the table (`[(sortColumn)]` and
   `[(sortDirection)]`, as `audit-list` and `group-list` do), so the card sort menu shows it instead of "Unsorted".

**Checks**

- Specs pass unchanged. Header text is identical, so `TnTableHarness.getHeaderTexts()` assertions hold.
- `yarn lint` passes.
- This prints nothing, run with the issue's folders in place of `<folders>`. It lists every column tag without a
  `label`:

  ```bash
  git grep -l '<tn-table' -- <folders> | xargs perl -0ne 'while (/<[a-z][\w-]*\b[^>]*?\btnColumnDef\b[^>]*>/gs) { my $t = $&; next if $t =~ /\s\[?label\]?=/; $t =~ s/\s+/ /g; print "$ARGV: $t\n" }'
  ```
- The pull request has a table of every choice the screen doesn't show: each `cardTitle`, `cardPriority`,
  `cardHidden` and new label, with one line of reasoning each.

## Before phase 2

All of these landed in December 2026:

- `@truenas/ui-components` 0.10.5, with card titles that wrap instead of ending in "…"
  ([#420](https://github.com/iXsystems/truenas-ui-components/issues/420)), cards outlined when the table sits on a
  `tn-card` ([#421](https://github.com/iXsystems/truenas-ui-components/issues/421)), one disclosure per card
  ([#426](https://github.com/iXsystems/truenas-ui-components/issues/426)) and translatable "Select all" and per-row
  checkbox labels.
- #15181: `ix-table-actions-cell` folds three or more inline actions into its "⋮" menu while its table is in card mode
  (`TnTableComponent.isCardMode()`). Templates don't change for this.
- #15205: the library bump, `selectAll` and `selectRow` in `provideTnTableLabels`, and the end of the global 78px
  header width.
- `@truenas/ui-components` 0.10.6 to 0.10.10: a sort menu whose arrow clears its border
  ([#430](https://github.com/iXsystems/truenas-ui-components/issues/430)), `[cardEmptyPlaceholder]` and `[cardIsEmpty]`
  ([#431](https://github.com/iXsystems/truenas-ui-components/issues/431)), and card headers and footers that wrap on
  phones ([#438](https://github.com/iXsystems/truenas-ui-components/pull/438)).

## How a card should look

Every table follows the same design, so that a user who has read one list on a phone can read them all. The sharing
pages settled it. Copy from the page that matches yours:

| Your table | Copy | What it shows |
|---|---|---|
| A full-page list | `sharing/nfs/nfs-list` | Page header, search, sort bar, "Disabled" badge |
| A full-page list with no page card yet, or with its row actions under "Details" | `data-protection/replication/replication-list` | The table moved into a page card, Enable and Disable under "Details" |
| A list in a tab, or beside a details pane | `sharing/iscsi/portal/portal-list` | No heading, Add beside the search |
| A page card with a heading, on a dashboard or settings page | `sharing/components/shares-dashboard/nfs-card` | 16px rows under the card's own header |
| A table in a dialog | `sharing/nvme-of/ports/manage-ports` | Rows that line up with the dialog's edge |

### The card

- **Rows, not boxes.** On a page card or in a dialog, a rule separates the rows. They have no border, corners or
  background of their own, and their text lines up with the card's heading. The shared styles do this.
- **The title names the row, and no two cards share one.** An address or a number that repeats is not a title:
  - Join the values that identify the row. The NVMe-oF ports dialog shows "TCP 0.0.0.0:4420" and sets `cardHidden` on
    the two columns the title now covers.
  - Prefer a description to a bare number, and fall back to words when it's empty. A portal without a description reads
    "Group 3".
  - Show a path with its parent folder small above its last segment. `splitPath()` in
    `sharing/utils/path-title.utils.ts` splits it, and `tn-table-card-rows` styles `.path-parent` and `.path-name`.
- **The title column shows on a card even when the user hid it.** The column picker can hide it on desktop, and the
  choice is saved. On a phone the next column would then become the title, the "Disabled" badge would go with the
  hidden cell, and there is no picker to bring it back. So on a list with a picker, pass the displayed columns through
  `withCardTitle()` from `tn-table/utils.ts`, which puts the title column back in card mode. Every sharing list with a
  picker does. If the list also has a detail row, leave the title column out of its `[hiddenColumns]`, or "Details"
  repeats it. Copy `hiddenColumns` from `replication-list`.
- **Fields are stacked**, each label above its value and left-aligned.
- **Every table sets `[cardEmptyPlaceholder]="true"`.** It looks at `row[column]`, not at what the cell renders. So give
  the column a `[cardIsEmpty]` check when its cell shows anything else. Without one, a dash can replace a real value, or
  a blank can stay blank:
  - an empty array counts as a value, so NFS Networks uses `!share.networks?.length`;
  - a column named after something the row doesn't have, such as `last-run`, always counts as empty, so check the value
    its cell reads: `!row.state?.datetime?.$date`;
  - a cell that turns `null` into "No", or composes several properties, uses a check that returns `false`.
- **State is among the first three fields**: a status, or "Enabled" as plain Yes/No text. Raise its `cardPriority` if
  it folds. A switch is different, as the next section says.
- **A table with a detail row sets `[expansionKey]`** to a function that returns the row's id. Without it, "Details"
  closes whenever the list reloads, which is after most actions taken inside it.
- **Selectable tables** need `[rowLabel]` when the title cell shows something other than `row[column]`. Without it a
  screen reader hears "Select row 3".

### The Enabled switch

Turning something off is rare, so it doesn't earn a control on every card. On desktop the column keeps its switch. On a
card:

- The Enabled column is `[cardHidden]="true"`.
- **Enable** or **Disable**, whichever applies, is in the row's "⋮" menu, only in card mode.
  `createShareEnabledActions()` in `sharing/utils/share-enabled-actions.utils.ts` builds the pair. It works for any row
  with an `enabled` property.
- **A list with no "⋮" menu**, because its row actions are buttons under "Details", gets Enable or Disable as one more
  of those buttons, before Delete and only in card mode. Don't add a "⋮" menu for it. Replication Tasks does this.
- A disabled row shows a **"Disabled"** badge after its title. An enabled row shows nothing.

```ts
private readonly table = viewChild<TnTableComponent<NfsShare>>(TnTableComponent);
protected readonly isCardMode = computed(() => this.table()?.isCardMode() ?? false);

private readonly enabledActions = createShareEnabledActions<NfsShare>({
  translate: this.translate,
  requiredRoles: this.requiredRoles,
  isUnavailable: (row) => this.isToggleDisabled(row) || this.busyRows.isBusy(row.id),
  unavailableReason: (row) => this.getEnabledTooltip(row),
  onToggle: (row) => this.onChangeEnabledState(row),
});

protected readonly actions = computed(() => [
  this.editAction,
  ...(this.isCardMode() ? this.enabledActions : []),
  this.deleteAction,
]);
```

Two traps:

- **A row that is still saving.** `isUnavailable` must be true for it, or a second tap sends the change twice. A button
  under "Details" needs the same check, `[disabled]="busyRows.isBusy(row.id)"`, and so does the switch on desktop.
- **There is no switch to put back.** The handler gets the switch only from the table, so take it as an optional
  argument and call `toggle?.revert()`, both when the call fails and when the user cancels a confirmation.

This is for a switch that turns the row off. A switch people work often, such as a virtual machine's Running switch,
stays a field, among the first three.

### The page around the table

- **Buttons for the whole page** (Add, Refresh, Recover) go in `<ix-page-header>`, beside the title.
- **No second heading.** When the page title or the tab already names the list, its card has none, on phones and on
  desktop. A card that shares a page with others keeps its heading.
- **The search and the column picker** go in the page card's header, in a `.actions` div. The search takes the room
  the others leave. The column picker is hidden on cards.
- **In a tab**, there is no page header of the list's own, so Add stays in the card's header, beside the search.
- **A link to a related page** (NFS Sessions, Access Keys) sits in the card's header on desktop, and at the right end
  of the sort bar on cards.
- **A badge about the page** ("Early Access", a service's state) goes beside the page title, in `ix-page-header`'s
  `[title-badge]` slot.
- **A full-page list without a page card gets one**, holding the search, the table and the pager. Without it, the
  search and every button stack up in the page header on a phone. This changes the page on desktop too: the search gets
  its own row, so the table starts lower.
- **A list beside a details pane that has no page card** (Users, Installed Apps, Containers, Audit, TrueCloud Backup)
  keeps its layout and the library's own boxed cards. Switch the table, and leave the page around it and its styles
  alone.
- **A dialog** with a fixed `width` or `minWidth` runs off a phone's screen. Cap it: `minWidth: 'min(450px, 90vw)'`.

```html
<ix-page-header>
  <tn-button [label]="'Add' | translate" …></tn-button>
</ix-page-header>

<tn-card [padContent]="false">
  <ng-template tnCardHeaderActions>
    <div class="actions">
      <ix-basic-search …></ix-basic-search>
      <ix-table-column-picker …></ix-table-column-picker>
    </div>
  </ng-template>

  <tn-table mobileLayout="cards" [cardEmptyPlaceholder]="true" …>…</tn-table>
  <tn-table-pager [dataProvider]="dataProvider"></tn-table-pager>
</tn-card>
```

**An empty list is not in card mode.** The page shows its own `tn-empty` instead of the table, so `isCardMode()` is
false on a phone too. Don't hang the header's phone layout on it: `card-search-header` goes by the card's width.

### Shared styles

These are Sass mixins in `src/app/pages/sharing/components/`. Import them by relative path, as
`credentials/s3-access-keys/s3-access-key-list` does.

| Mixin | Include it for |
|---|---|
| `tn-table-in-card` | A full-page list on a page card. Card rows inset 24px, square table corners, a pager without a box, and a card only as tall as its content. |
| `card-flush-table` (in `shares-dashboard/`) | A table on a `padding="small"` page card. Card rows inset 16px and square table corners. |
| `tn-table-card-rows($pad)` | The card rows alone. `0` in a dialog. |
| `card-search-header` | A page card whose header holds the search. Needs the `.actions` div, and `tn-card` as a direct child of the component. |
| `page-header-title-row` | A page that renders its own `<ix-page-header>`. Keeps the buttons beside the title on a phone. |
| `sort-bar-link` | A link at the right end of the sort bar. Wrap it in a `.sort-bar-link` div just before the table. |
| `share-disabled-badge` | The "Disabled" badge. Give the badge the class `share-disabled-badge`. |

`ix-table-details-row` needs no mixin: on a card it already lays out the hidden columns like the card's own fields.

The Data Protection task cards have a `card-flush-table` of their own, in `data-protection/_card-title.scss`, that only
squares the corners. Keep it, and add `@include tn-table-card-rows(16px)` to each card's stylesheet.

## Phase 2: switch to cards

Work in this order: seed the data, take the "before" shots on master, make the change, take the "after" shots, then
check every shot before you open the pull request. The screenshots are how the reviewer judges the change. They open a
browser only for what the shots leave open, so a missing or unreadable shot is a gap in the pull request.

For each template in the issue:

1. Add `mobileLayout="cards"` and `[cardEmptyPlaceholder]="true"` to `<tn-table>`, and apply
   [How a card should look](#how-a-card-should-look): the title, the empty checks, the Enabled switch, the page around
   the table and the shared styles.
2. In the component's spec, add one card-mode test (see [How the card layout works](#how-the-card-layout-works)). At a
   320px container it asserts:
   - one card per row;
   - the first card's title is the row's identifier;
   - one row action runs from the card;
   - when the table is selectable, ticking a card selects its row;
   - when Enabled moved to the "⋮" menu or to "Details", a disabled row shows its badge, and Enable and Disable both
     send the change;
   - when the list has a column picker, hiding the title column there still leaves the card its title.
3. Run `yarn check-test-ids`. The E2E suite runs on the pull request in CI at 1280×720, where tables in narrow page
   cards render as cards, so their selectors must still resolve. A failing spec for a page in the batch blocks the
   pull request.
4. List the choices a reviewer can't see in the code at a glance in the pull request, with one line of reasoning each:
   every `cardTitle`, `cardPriority`, `cardHidden`, `cardIsEmpty` and `cardPrimaryCount` you set.

### Checks in a browser

Run the branch against your appliance and go through every table at 390×844, then once more at 320 wide, where headers
break first. A table in a page card or a dialog also needs 1280×720, because its container may be narrower than 640px
there.

- **Nothing overlaps or runs off the screen**: the heading, search, buttons, badges and "⋮" each have room, and what
  doesn't fit wraps onto its own row. Check the list both with rows and empty, because an empty list has no cards.
- The title reads in full and tells rows apart: no two cards share a title. Hide the title column in the picker at
  1280, narrow the window, and check that the title and the badge are still there.
- Every field label is words, not a column id, and none sits over an empty space.
- The rows' text lines up with the page card's heading, and the "⋮" menus line up with each other.
- Every column shown on desktop appears somewhere on the card: title, fields, "More fields" or "Details".
- Every row action works. Three or more inline actions sit under "⋮".
- When the table is selectable: "Select all" and each card's checkbox select rows, and the batch-operations bar appears.
- The sort menu lists the sortable columns and shows the current sort.
- "Details" opens the detail row, and it stays open after an action inside it reloads the list. A `[clickable]` card
  opens the row's details pane.
- Paging, the empty state and the loading state still show.
- At 1280px and wider, the table looks as it did before.

Fix what fails inside the issue's folders (a `cardTitle`, a `cardPriority`, a label, a missing mixin). What you can't
fix there goes first in the pull request, under **Problems found**, with the shot that shows it.

Two failures are known, so leave them:

- At 320 wide, a list beside a details pane runs 32px past its page. `.table-container` in
  `src/assets/styles/mixins/layout.scss` has a fixed minimum width.
- Below about 370 wide, the pager's left end is cut off, because `tn-table-pager` doesn't wrap.

### Data

A shot is only as useful as the rows in it.

- Give each table 3–5 rows with realistic values and a different title on every row. Include one long value (a deep
  path, a long description) and one row with an optional field left empty, so wrapping and blanks both show.
- Include a disabled row when the table has an Enabled column, so its badge shows.
- **Make the values up.** This repository is public, so a shot must never show a real name, address, serial number or
  path.
- Seed the rows on your appliance through the UI or the API, and prefix their names so you can delete them afterwards.
- When the rows need something the appliance doesn't have, mock the table's query call instead. Examples: clients (SMB
  Status, NFS Sessions), hardware (Fibre Channel, enclosures), a licence (WebShare), or a pool for zvols. Don't post
  an empty table as the evidence for a table, and don't skip a table because the appliance can't fill it.

**Mocking a call.** Dev builds include the WebSocket debug panel (`src/app/modules/websocket-debug-panel/`). It answers
any call whose method matches an enabled mock, and it reads the mocks from local storage when the app loads, so write
them before the page opens:

```ts
const mocks: MockConfig[] = [{
  id: 'smb-status',
  enabled: true,
  methodName: 'smb.status',
  // messagePattern, a regex tested against the request's JSON, tells apart calls with different arguments.
  response: { type: 'success', result: [/* rows shaped like CallResponse<WebUiApiDirectory, 'smb.status'> */] },
}];
await context.addInitScript((value) => {
  localStorage.setItem('websocket-debug-mock-configs', value);
}, JSON.stringify(mocks));
```

Mock the calls that load the table, and any the page checks them against. For example, shares at a made-up path also
need `pool.query` to return that pool, or they read as being on an exported pool. Run row actions on seeded rows, never
on mocked ones, because the action goes to the appliance with ids it doesn't have. Add "(mocked)" to the caption of
every shot whose rows came from a mock.

### Capturing

Set up every shot the same way, so the before and after shots compare like for like:

- **Viewport** 390×844, or 1280×720 for the desktop shots, at `deviceScaleFactor: 2`. At 1× the text is too soft to
  read on GitHub.
- **Frame** the element that holds the table and its header: the page card, the dashboard card or the dialog. Don't
  capture the whole screen. On a phone, the top bar, page title and tabs take half of it. If you moved a button into
  the page header, include the header in the frame.
- **Height.** The page scrolls inside the layout, not the document, so a shot of an element taller than the viewport
  can come out cut off. Height doesn't change the card layout: raise the viewport's height until the whole element
  fits, and keep the width.
- **Clean.** Wait until the rows have loaded and no toast is showing. Blur the focused element, because a list's search
  box takes focus when the page opens. Hide the fixed bar at the bottom of a phone screen, which sits over the cards.

```ts
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
// …sign in, open the page, wait for the rows…
await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
await pageCard.screenshot({ // pageCard: a locator for the table's page card, dashboard card or dialog
  path: 'nfs-list-after-390.png',
  animations: 'disabled',
  style: 'ix-topbar .topbar-mobile-footer { visibility: hidden !important; }',
});
```

**Which shots.** Take these for each table, at 390×844 unless the row says otherwise:

| Shot | When |
|---|---|
| Before and after | Always. Same rows and same frame. Before is master. |
| A card with "More fields" or "Details" open | The table folds a field, or has a detail row |
| The "⋮" menu open on a card | The table's row actions fold into "⋮", or Enable and Disable moved there |
| The empty list | The page card's header holds the search |
| A card ticked, with the batch-operations bar showing | The table is selectable |
| The details pane after tapping a card | The table is `[clickable]` |
| Before and after at 1280×720 | The table shows cards at 1280×720, or the page around it changed there |

Otherwise, don't post a desktop shot of a table that stays a table. Instead, write one line with its container's width
at 1280×720, read in the browser, for example "NFS list: stays a table at 1280×720 (container 1008px)". Don't post the
whole screen, or a loading state, unless that state is what you are checking.

**In the pull request**, give each table a heading that says what to look at, then its shots side by side. Put the
tables with the most to check first: a folded field, a "⋮" fold, selection, a detail row, or a change on desktop.

```markdown
### NFS list: Enable and Disable move into ⋮, and a disabled share gets a badge

| Before, 390×844 | After, 390×844 | After, "More fields" open |
| --- | --- | --- |
| <img width="280" alt="Old" src="…"> | <img width="280" alt="New" src="…"> | <img width="280" alt="Open" src="…"> |
```

A table you could not capture, even with a mock, goes under **Not captured** with the reason. Problems you saw around
the table but outside the issue's folders, such as a page header, go in one list at the end.

**Before you open the pull request**, look at every shot against [Checks in a browser](#checks-in-a-browser). A shot
showing two cards with the same title, a clipped value or action, or a state folded out of sight is a finding: fix it
or put it under **Problems found**.

## Decisions

Made with the team, December 2026:

- The switch follows the container at the library's default 640px, including tables in narrow page cards on desktop.
- A card has one disclosure. The library merges "More fields" into "Details" when a table has a detail row.
- On a card, three or more inline row actions fold into the "⋮" menu.
- Cards are rows divided by a rule, with stacked fields and "—" for an empty one, styled in one shared place in webui.
- Every full-page list sits in a page card, on phones and on desktop. Lists beside a details pane are left as they are.
- On a card, Enable and Disable are with the row's other actions, in the "⋮" menu or under "Details", and only a
  disabled row is marked. Desktop tables keep the switch.
- A list its page title or tab already names has no heading of its own, on phones and on desktop.
- Phase 1 (labels) ran on 0.8.27 while the library release was pending.
- The lint rule lands after the last area, not first with bulk suppressions. Every area's pull request would otherwise
  edit `eslint-suppressions.json`, one file shared with other migrations, and conflict with the others.
