import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Provider } from '@angular/core';
import { SpectatorHost } from '@ngneat/spectator';
import {
  Spectator, createComponentFactory, createHostFactory, mockProvider,
} from '@ngneat/spectator/jest';
import {
  TnCellDefDirective,
  TnIconButtonHarness,
  TnMenuHarness,
  TnMenuTesting,
  TnRowActionsDefDirective,
  TnTableColumnDirective,
  TnTableComponent,
  TnTableTesting,
  tnIconMarker,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Role } from 'app/enums/role.enum';
import { AuthService } from 'app/modules/auth/auth.service';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';
import { TableActionsCellComponent } from 'app/modules/tn-table-cells/actions-cell/table-actions-cell.component';

interface Row { id: number }

describe('TableActionsCellComponent', () => {
  let spectator: Spectator<TableActionsCellComponent<Row>>;
  let loader: HarnessLoader;

  const onEdit = jest.fn();
  const onDelete = jest.fn();

  const createComponent = createComponentFactory({
    component: TableActionsCellComponent<Row>,
    providers: [mockAuth()],
  });

  function setup(actions: IconActionConfig<Row>[], providers: Provider[] = []): void {
    spectator = createComponent({
      props: {
        actions,
        row: { id: 3 },
        uniqueRowTag: 'card-smb-share-smb123',
        ariaLabel: 'smb123 SMB Share',
      } as unknown as Partial<TableActionsCellComponent<Row>>,
      providers,
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  function getMenuTrigger(): Promise<TnIconButtonHarness | null> {
    return loader.getHarnessOrNull(TnIconButtonHarness.with({ name: 'dots-vertical' }));
  }

  // Inline actions render `action.iconName` verbatim, i.e. the `tnIconMarker` value
  // the action config was built with ('mdi-pencil', not 'pencil').
  function getInlineAction(action: IconActionConfig<Row>): Promise<TnIconButtonHarness | null> {
    return loader.getHarnessOrNull(TnIconButtonHarness.with({ name: action.iconName }));
  }

  const editAction: IconActionConfig<Row> = {
    iconName: tnIconMarker('pencil', 'mdi'),
    tooltip: 'Edit',
    onClick: onEdit,
  };
  const deleteAction: IconActionConfig<Row> = {
    iconName: tnIconMarker('delete', 'mdi'),
    tooltip: 'Delete',
    onClick: onDelete,
  };

  afterEach(() => jest.clearAllMocks());

  it('collapses multiple actions behind a menu and invokes the action handler', async () => {
    setup([editAction, deleteAction]);

    await (await getMenuTrigger())!.click();
    const menu = await TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);

    expect(await menu.getItemLabels()).toEqual(['Edit', 'Delete']);

    // Menu items keep the legacy `button-…-row-action` test id (the library
    // composes the `button-` prefix from tn-menu-item's element type).
    const itemTestIds = Array.from(document.querySelectorAll('.tn-menu-item'))
      .map((el) => el.getAttribute('data-test'));
    expect(itemTestIds).toEqual([
      'button-card-smb-share-smb123-more-action-mdi-pencil-row-action',
      'button-card-smb-share-smb123-more-action-mdi-delete-row-action',
    ]);

    await menu.clickItem({ label: 'Delete' });
    expect(onDelete).toHaveBeenCalledWith({ id: 3 });
  });

  it('disables a menu action the user lacks the role for, and leaves one with no roles enabled', async () => {
    setup(
      [editAction, { ...deleteAction, requiredRoles: [Role.SharingSmbWrite] }],
      [mockProvider(AuthService, { hasRole: jest.fn(() => of(false)) })],
    );

    await (await getMenuTrigger())!.click();
    const menu = await TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);

    expect(await menu.getItemLabels()).toEqual(['Edit', 'Delete']);
    expect(await menu.isItemDisabled({ label: 'Edit' })).toBe(false);
    expect(await menu.isItemDisabled({ label: 'Delete' })).toBe(true);
    expect(await menu.getItemSuffixIcon({ label: 'Delete' })).toBe('mdi-lock');
    expect(await menu.getItemTooltip({ label: 'Delete' })).toBe('Missing permissions for this action');
    expect(await menu.getItemSuffixIcon({ label: 'Edit' })).toBeNull();

    await menu.clickItem({ label: 'Delete' });
    expect(onDelete).not.toHaveBeenCalled();
  });

  it('enables a menu action when the user holds its role', async () => {
    setup([editAction, { ...deleteAction, requiredRoles: [Role.SharingSmbWrite] }]);

    await (await getMenuTrigger())!.click();
    const menu = await TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);

    expect(await menu.isItemDisabled({ label: 'Delete' })).toBe(false);
    expect(await menu.getItemSuffixIcon({ label: 'Delete' })).toBeNull();
    expect(await menu.getItemTooltip({ label: 'Delete' })).toBeNull();
  });

  it('says why a menu action is disabled by the row\'s state', async () => {
    setup([editAction, { ...deleteAction, disabled: () => of(true), disabledTooltip: () => 'Dataset is locked' }]);

    await (await getMenuTrigger())!.click();
    const menu = await TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);

    expect(await menu.isItemDisabled({ label: 'Delete' })).toBe(true);
    expect(await menu.getItemTooltip({ label: 'Delete' })).toBe('Dataset is locked');
    expect(await menu.getItemTooltip({ label: 'Edit' })).toBeNull();
  });

  it('renders a single action inline (no menu) and invokes it on click', async () => {
    setup([editAction]);
    spectator.detectChanges();

    await (await getInlineAction(editAction))!.click();
    expect(onEdit).toHaveBeenCalledWith({ id: 3 });
    expect(await getMenuTrigger()).toBeNull();
  });

  it('filters out hidden actions', async () => {
    setup([editAction, { ...deleteAction, hidden: () => of(true) }]);
    spectator.detectChanges();

    // Only the Edit action remains visible, so it renders as a single inline button.
    expect(await getInlineAction(editAction)).not.toBeNull();
    expect(await getInlineAction(deleteAction)).toBeNull();
    expect(await getMenuTrigger()).toBeNull();
  });

  // A `[clickable]` tn-table listens for click and keydown on the <tr>. Both must stop at
  // the cell, or activating a row action also toggles the row — and tn-table's keydown
  // handler calls preventDefault(), which would cancel the action entirely. The click half
  // is covered end-to-end in all-cloud-backups.component.spec.ts, where a real clickable
  // row exists; jsdom does not propagate a synthetic click to it in this bare fixture.
  it('stops a keydown from propagating out of the cell to the surrounding row', () => {
    setup([editAction]);
    spectator.detectChanges();

    const onRowKeydown = jest.fn();
    spectator.element.addEventListener('keydown', onRowKeydown);

    // The single visible action renders as one inline `tn-icon-button`; the event has to
    // be a real bubbling KeyboardEvent, since the handler under test works by stopping
    // propagation on the way up.
    const actionButton = spectator.query('tn-icon-button button')!;
    spectator.dispatchKeyboardEvent(actionButton, 'keydown', 'Enter');

    expect(onRowKeydown).not.toHaveBeenCalled();

    // Control: only the row-activation keys are swallowed, so a key the table does not
    // treat as "activate" still reaches the row — proving the dispatch above did fire.
    spectator.dispatchKeyboardEvent(actionButton, 'keydown', 'Escape');

    expect(onRowKeydown).toHaveBeenCalled();
  });

  it('keeps an action visible when its async hidden() resolves to false', async () => {
    setup([editAction, { ...deleteAction, hidden: () => of(false) }]);
    spectator.detectChanges();

    // Both actions stay visible, so they collapse behind the menu trigger.
    await (await getMenuTrigger())!.click();
    const menu = await TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
    expect(await menu.getItemLabels()).toEqual(['Edit', 'Delete']);
  });
});

// The cell sits in a real tn-table's `tnRowActionsDef`, so `inject(TnTableComponent)` has to reach it
// through the row-actions template, as it does on a page.
const cardTableTemplate = `
  <tn-table mobileLayout="cards" [dataSource]="rows" [displayedColumns]="['id']">
    <ng-container tnColumnDef="id" label="ID">
      <ng-template let-row tnCellDef>{{ row.id }}</ng-template>
    </ng-container>
    <ng-template let-row tnRowActionsDef>
      <ix-table-actions-cell
        mode="inline"
        uniqueRowTag="card-bootenv-be1"
        ariaLabel="be1 Boot Environment"
        [actions]="actions"
        [row]="row"
      ></ix-table-actions-cell>
    </ng-template>
  </tn-table>
`;

describe('TableActionsCellComponent in a tn-table', () => {
  let spectator: SpectatorHost<TnTableComponent<Row>, { actions: IconActionConfig<Row>[]; rows: Row[] }>;
  let loader: HarnessLoader;
  let restoreResizeObserver: () => void;

  const onActivate = jest.fn();
  const onClone = jest.fn();
  const onDelete = jest.fn();

  const activateAction: IconActionConfig<Row> = {
    iconName: tnIconMarker('check', 'mdi'),
    tooltip: 'Activate',
    onClick: onActivate,
  };
  const cloneAction: IconActionConfig<Row> = {
    iconName: tnIconMarker('content-copy', 'mdi'),
    tooltip: 'Clone',
    onClick: onClone,
  };
  const deleteAction: IconActionConfig<Row> = {
    iconName: tnIconMarker('delete', 'mdi'),
    tooltip: 'Delete',
    onClick: onDelete,
  };

  const createHost = createHostFactory({
    component: TnTableComponent<Row>,
    imports: [TnTableColumnDirective, TnCellDefDirective, TnRowActionsDefDirective, TableActionsCellComponent],
    providers: [mockAuth()],
  });

  beforeEach(() => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
  });

  afterEach(() => {
    restoreResizeObserver();
    jest.clearAllMocks();
  });

  async function setup(
    actions: IconActionConfig<Row>[],
    containerWidth: number,
    providers: Provider[] = [],
  ): Promise<void> {
    spectator = createHost(cardTableTemplate, {
      hostProps: { actions, rows: [{ id: 3 }] },
      providers,
    });
    TnTableTesting.emitContainerWidth(containerWidth);
    spectator.detectChanges();
    await spectator.fixture.whenStable();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  function getMenuTrigger(): Promise<TnIconButtonHarness | null> {
    return loader.getHarnessOrNull(TnIconButtonHarness.with({ name: 'dots-vertical' }));
  }

  function getInlineAction(action: IconActionConfig<Row>): Promise<TnIconButtonHarness | null> {
    return loader.getHarnessOrNull(TnIconButtonHarness.with({ name: action.iconName }));
  }

  async function openMenu(): Promise<TnMenuHarness> {
    await (await getMenuTrigger())!.click();
    return TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
  }

  it('keeps two inline actions inline on a card', async () => {
    await setup([activateAction, deleteAction], 320);

    expect(spectator.component.isCardMode()).toBe(true);
    expect(await getInlineAction(activateAction)).not.toBeNull();
    expect(await getInlineAction(deleteAction)).not.toBeNull();
    expect(await getMenuTrigger()).toBeNull();
  });

  it('folds three inline actions into the "⋮" menu on a card', async () => {
    await setup([activateAction, cloneAction, deleteAction], 320);

    expect(spectator.component.isCardMode()).toBe(true);
    expect(await getInlineAction(cloneAction)).toBeNull();

    const menu = await openMenu();
    expect(await menu.getItemLabels()).toEqual(['Activate', 'Clone', 'Delete']);

    // A folded action keeps the menu-item test id `mode="menu"` gives it.
    const itemTestIds = Array.from(document.querySelectorAll('.tn-menu-item'))
      .map((el) => el.getAttribute('data-test'));
    expect(itemTestIds).toEqual([
      'button-card-bootenv-be1-more-action-mdi-check-row-action',
      'button-card-bootenv-be1-more-action-mdi-content-copy-row-action',
      'button-card-bootenv-be1-more-action-mdi-delete-row-action',
    ]);

    await menu.clickItem({ label: 'Clone' });
    expect(onClone).toHaveBeenCalledWith({ id: 3 });
  });

  it('does not count actions hidden() removes toward the three on a card', async () => {
    await setup([activateAction, { ...cloneAction, hidden: () => of(true) }, deleteAction], 320);

    expect(await getInlineAction(activateAction)).not.toBeNull();
    expect(await getInlineAction(deleteAction)).not.toBeNull();
    expect(await getInlineAction(cloneAction)).toBeNull();
    expect(await getMenuTrigger()).toBeNull();
  });

  it('keeps three inline actions inline in table mode', async () => {
    await setup([activateAction, cloneAction, deleteAction], 1200);

    expect(spectator.component.isCardMode()).toBe(false);
    expect(await getInlineAction(activateAction)).not.toBeNull();
    expect(await getInlineAction(cloneAction)).not.toBeNull();
    expect(await getInlineAction(deleteAction)).not.toBeNull();
    expect(await getMenuTrigger()).toBeNull();
  });

  it('disables a folded action the user lacks the role for', async () => {
    await setup(
      [activateAction, cloneAction, { ...deleteAction, requiredRoles: [Role.FullAdmin] }],
      320,
      [mockProvider(AuthService, { hasRole: jest.fn(() => of(false)) })],
    );

    const menu = await openMenu();
    expect(await menu.isItemDisabled({ label: 'Activate' })).toBe(false);
    expect(await menu.isItemDisabled({ label: 'Delete' })).toBe(true);

    await menu.clickItem({ label: 'Delete' });
    expect(onDelete).not.toHaveBeenCalled();
  });
});
