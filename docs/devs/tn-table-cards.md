# Tables on narrow screens: tn-table's card layout

Every `tn-table` in webui is moving from the default narrow-screen layout (`mobileLayout="scroll"`, where a too-wide
table scrolls sideways) to tn-table's card layout (`mobileLayout="cards"`, where each row becomes a card of labelled
fields). This page is the runbook for that migration and the rules for any table written after it.

The work runs in two phases, one pull request per area in each:

1. **Label every column** (now, on `@truenas/ui-components` 0.8.27). Nothing changes on a phone yet. The lint rule
   `webui/tn-table-column-label` keeps every column labelled.
2. **Switch to cards** (after the library release listed under [Before phase 2](#before-phase-2)).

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
4. **Desktop unchanged.** A table that is wide enough looks and behaves exactly as it did, header text included.

## How the card layout works

- The switch follows the **table's container**, not the screen: below `cardBreakpoint` (640px of the container's
  content box) the rows render as cards. A table inside a narrow page card therefore shows cards on a laptop too, for
  example Backup Credentials, Certificates, and the Network static routes and IPMI cards at 1280–1366px. That is
  intended. Don't change `cardBreakpoint` to avoid it.
- **Card header**: the row's checkbox (when `selectable`), the **title**, and the row actions from `tnRowActionsDef`.
  The title is the column marked `cardTitle`; without one, it is the first displayed column that isn't `cardHidden`.
- **Fields**: the other columns as label/value pairs, highest `cardPriority` first, then in `displayedColumns` order.
  The first `cardPrimaryCount` (3) show on the card. The rest fold under **"More fields"**.
- **Details**: the `tnDetailRowDef` template, behind a "Details" toggle. The two disclosures are being merged into one
  (see [Before phase 2](#before-phase-2)).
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
  the pull request. Start from the latest master, and don't reformat lines you aren't changing.
- **Row actions live in `tnRowActionsDef`**, never in an `'actions'` column (#15104). In card mode the slot renders in
  the card header.
- **`cardHidden` never hides information.** Use it only for a column whose value already shows in the card's title or
  header (a second copy of the name, a selection or expand control). If a field is too long or too minor for the
  card, lower its `cardPriority` so it folds under "More fields".
- **Don't style tn-table's internals** (`.tn-table__*`, `::ng-deep`, `[data-column]`). If the card layout is missing
  something, file it on [truenas-ui-components](https://github.com/iXsystems/truenas-ui-components/issues), link the
  issue in the pull request, and leave the table as it is.
- **Reuse the header's existing string** for the label, character for character, so no new translation key appears.
  New strings are fine where a column had no header text. Don't edit `src/assets/i18n/*.json`: extraction is automated.
- **Keep test ids.** Don't change `uniqueRowTag`, `[testId]` or `rowTestId`. E2E selectors are built from them.
- **Don't change `cardBreakpoint` or `cardPrimaryCount`** without a reason recorded in the pull request.

## Phase 1: label every column

On 0.8.27, `label` already renders as the column's header text when there's no `tnHeaderCellDef`. So one input
serves the desktop header and the card, which the library recommends. Work through each template in the issue.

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

Don't set `mobileLayout` in phase 1.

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

Phase 2 starts once all of these have landed:

- A `@truenas/ui-components` release on npm that includes:
  - card titles that wrap instead of ending in "…"
    ([#420](https://github.com/iXsystems/truenas-ui-components/issues/420));
  - cards outlined when the table sits on a `tn-card`
    ([#421](https://github.com/iXsystems/truenas-ui-components/issues/421));
  - one disclosure per card when the table has a detail row (library issue to be filed);
  - translatable "Select all" and per-row checkbox labels (0.9.0).
- A webui foundation pull request that:
  - bumps the library;
  - adds `selectAll` and `selectRow` to `provideTnTableLabels`;
  - makes `ix-table-actions-cell` fold three or more inline actions into its "⋮" menu while its table is in card mode
    (`TnTableComponent.isCardMode()`). Templates don't change for this.

## Phase 2: switch to cards

For each template in the issue:

1. Add `mobileLayout="cards"` to `<tn-table>`.
2. In the component's spec, add one card-mode test (see [How the card layout works](#how-the-card-layout-works)). At a
   320px container it asserts:
   - one card per row;
   - the first card's title is the row's identifier;
   - one row action runs from the card;
   - when the table is selectable, ticking a card selects its row.
3. Run `yarn check-test-ids`. The E2E suite runs on the pull request in CI at 1280×720, where tables in narrow page
   cards render as cards, so their selectors must still resolve. A failing spec for a page in the batch blocks the
   pull request.

**Checks in a browser, per table.** If you can't run the UI against an appliance, say so in the pull request and list
the tables a reviewer should look at first. The reviewer runs these at 390×844, and at 1280×720 for a table in a
page card:

- The title reads in full and tells rows apart.
- Every field label is words, not a column id.
- Every column shown on desktop appears somewhere on the card: title, fields, "More fields" or "Details".
- Every row action works. Three or more inline actions sit under "⋮".
- When the table is selectable: "Select all" and each card's checkbox select rows, and the batch-operations bar appears.
- The sort menu lists the sortable columns and shows the current sort.
- "Details" opens the detail row. A `[clickable]` card opens the row's details pane.
- Paging, the empty state and the loading state still show.
- Cards stand apart from the page card behind them.
- At 1280px and wider, a full-page table looks as it did before.

## Decisions

Made with the team, December 2026:

- The switch follows the container at the library's default 640px, including tables in narrow page cards on desktop.
- A card has one disclosure. The library merges "More fields" into "Details" when a table has a detail row.
- On a card, three or more inline row actions fold into the "⋮" menu.
- Phase 1 (labels) runs on 0.8.27 while the library release is pending.
- The lint rule lands after the last area, not first with bulk suppressions. Every area's pull request would otherwise
  edit `eslint-suppressions.json`, one file shared with other migrations, and conflict with the others.
