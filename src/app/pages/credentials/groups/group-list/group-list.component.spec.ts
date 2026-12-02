import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { TnButtonComponent, TnButtonHarness, TnTableHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { BehaviorSubject } from 'rxjs';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Role } from 'app/enums/role.enum';
import { Group } from 'app/interfaces/group.interface';
import { Preferences } from 'app/interfaces/preferences.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { BasicSearchHarness } from 'app/modules/forms/search-input/components/basic-search/basic-search.harness';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { GroupDetailsRowComponent } from 'app/pages/credentials/groups/group-details-row/group-details-row.component';
import { GroupListComponent } from 'app/pages/credentials/groups/group-list/group-list.component';
import { groupsInitialState, GroupsState } from 'app/pages/credentials/groups/store/group.reducer';
import { selectGroups, selectGroupState, selectGroupsTotal } from 'app/pages/credentials/groups/store/group.selectors';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

const fakeGroupDataSource: Group[] = [{
  id: 1,
  group: 'mock',
  gid: 1000,
  builtin: true,
  local: true,
  sudo_commands: [] as string[],
  sudo_commands_nopasswd: [] as string[],
  roles: [] as Role[],
  smb: true,
  users: [1],
}, {
  id: 2,
  group: 'fake',
  gid: 1001,
  builtin: true,
  local: true,
  sudo_commands: ['ls'],
  sudo_commands_nopasswd: [],
  roles: [Role.FullAdmin],
  smb: true,
  users: [2],
}] as Group[];

// Neither local nor deletable, so `ix-group-details-row` would render no action at all.
const nonExpandableGroup = {
  id: 3,
  group: 'remote',
  gid: 1002,
  builtin: true,
  local: false,
  roles: [] as Role[],
} as Group;

// Not local, so the only action its details row can render is Delete — which needs AccountWrite.
const remoteDeletableGroup = {
  id: 4,
  group: 'remote-deletable',
  gid: 1003,
  builtin: false,
  local: false,
  roles: [] as Role[],
} as Group;

describe('GroupListComponent', () => {
  let spectator: Spectator<GroupListComponent>;
  let loader: HarnessLoader;
  let store$: MockStore<GroupsState>;

  // The real `hasRole` resolves asynchronously, so roles can flip after the list has painted.
  const hasAccountWrite$ = new BehaviorSubject(true);

  const createComponent = createComponentFactory({
    component: GroupListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
      BasicSearchComponent,
      TnButtonComponent,
    ],
    declarations: [
      MockComponent(GroupDetailsRowComponent),
    ],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('privilege.query', []),
        mockQuery('group.query', []),
        mockCall('group.get_next_gid', 1234),
      ]),
      mockProvider(DialogService),
      mockProvider(FormSidePanelService, {
        openForm: jest.fn(() => SlideInResult.empty()),
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectGroupState,
            value: groupsInitialState,
          },
          {
            selector: selectGroups,
            value: [],
          },
          {
            selector: selectGroupsTotal,
            value: 0,
          },
          {
            selector: selectPreferences,
            value: {
              hideBuiltinGroups: false,
            } as Preferences,
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    hasAccountWrite$.next(true);
    // On the instance `mockAuth()` already provides, and before the component is built: the
    // component calls `hasRole` once, in a field initializer.
    TestBed.inject(MockAuthService).hasRole = jest.fn(() => hasAccountWrite$);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    store$ = spectator.inject(MockStore);
  });

  it('should show table rows', async () => {
    store$.overrideSelector(selectPreferences, { hideBuiltinGroups: true } as Preferences);
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getRowCount()).toBe(2);

    expect(await table.getCellText(0, 'group')).toBe('mock');
    expect(await table.getCellText(0, 'gid')).toBe('1000');
    expect(await table.getCellText(0, 'builtin')).toBe('Yes');
    expect(await table.getCellText(0, 'sudo')).toBe('No');
    expect(await table.getCellText(0, 'smb')).toBe('Yes');
    expect(await table.getCellText(0, 'roles')).toBe('N/A');

    expect(await table.getCellText(1, 'group')).toBe('fake');
    expect(await table.getCellText(1, 'sudo')).toBe('Yes');
    expect(await table.getCellText(1, 'roles')).toBe('Full Admin');
  });

  it('tags every cell with the row it belongs to, so a row is addressable in e2e', () => {
    store$.overrideSelector(selectPreferences, { hideBuiltinGroups: true } as Preferences);
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();
    spectator.detectChanges();

    const testIds = Array.from(spectator.queryAll('tbody tr:first-child [data-test]'))
      .map((element) => element.getAttribute('data-test'));

    expect(testIds).toEqual([
      'text-group-group-mock-row-text',
      'text-gid-group-mock-row-text',
      'text-builtin-group-mock-row-yesno',
      'text-allows-sudo-commands-group-mock-row-yesno',
      'text-samba-authentication-group-mock-row-yesno',
      'text-roles-group-mock-row-text',
      // The chevron is drawn by tn-table, and scoped by the same row tag.
      'button-expand-group-mock',
    ]);
  });

  it('tags the row itself with the group it shows, so e2e can address the row rather than a cell', () => {
    store$.overrideSelector(selectPreferences, { hideBuiltinGroups: true } as Preferences);
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();
    spectator.detectChanges();

    const row = spectator.query('tbody tr[data-test]');

    expect(row?.getAttribute('data-test')).toBe('row-group-mock');
  });

  it('expands and collapses a row to reveal its details when the row is clicked', async () => {
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);

    await table.clickRow(0);
    expect(await table.isRowExpanded(0)).toBe(true);
    expect(spectator.queryAll(GroupDetailsRowComponent)).toHaveLength(1);

    await table.clickRow(0);
    expect(await table.isRowExpanded(0)).toBe(false);
    expect(spectator.queryAll(GroupDetailsRowComponent)).toHaveLength(0);
  });

  it('keeps only one row expanded at a time', async () => {
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);

    await table.clickRow(0);
    expect(await table.isRowExpanded(0)).toBe(true);

    await table.clickRow(1);
    expect(await table.isRowExpanded(1)).toBe(true);
    expect(await table.isRowExpanded(0)).toBe(false);
    expect(spectator.queryAll(GroupDetailsRowComponent)).toHaveLength(1);
  });

  it('does not expand a group whose details row would be empty', async () => {
    store$.overrideSelector(selectGroups, [nonExpandableGroup]);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);

    await table.clickRow(0);

    expect(await table.isRowExpanded(0)).toBe(false);
    expect(spectator.queryAll(GroupDetailsRowComponent)).toHaveLength(0);
  });

  it('expands a group that only AccountWrite makes actionable once the role resolves', async () => {
    hasAccountWrite$.next(false);
    store$.overrideSelector(selectGroups, [remoteDeletableGroup]);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);

    await table.clickRow(0);
    expect(await table.isRowExpanded(0)).toBe(false);

    hasAccountWrite$.next(true);
    spectator.detectChanges();

    await table.clickRow(0);
    expect(await table.isRowExpanded(0)).toBe(true);
    expect(spectator.queryAll(GroupDetailsRowComponent)).toHaveLength(1);
  });

  it('filters the list by a search query param, so the global search can link to a group', async () => {
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    await spectator.inject(Router).navigate([], { queryParams: { search: 'fake' } });
    spectator.detectChanges();

    const search = await loader.getHarness(BasicSearchHarness);
    expect(await search.getValue()).toBe('fake');

    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getRowCount()).toBe(1);
    expect(await table.getCellText(0, 'group')).toBe('fake');
  });

  it('filters again when the same link is followed after the filter was cleared', async () => {
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();
    const router = spectator.inject(Router);
    await router.navigate([], { queryParams: { search: 'fake' } });
    const search = await loader.getHarness(BasicSearchHarness);
    await search.clearInput();
    expect(await (await loader.getHarness(TnTableHarness)).getRowCount()).toBe(2);

    await router.navigate([], { queryParams: { search: 'fake' }, onSameUrlNavigation: 'reload' });
    spectator.detectChanges();

    expect(await search.getValue()).toBe('fake');
    expect(await (await loader.getHarness(TnTableHarness)).getRowCount()).toBe(1);
  });

  it('reflects the default ascending GID sort in the column header on first paint', async () => {
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);

    expect(await table.getSortDirection('gid')).toBe('ascending');
  });

  it('opens the group form in a side panel for adding when Add is clicked', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).openForm).toHaveBeenCalledWith(
      expect.anything(),
      { title: 'Add Group' },
    );
  });

  it('opens the group form in a side panel for editing with the group as input', async () => {
    const group = fakeGroupDataSource[1];
    store$.overrideSelector(selectGroups, fakeGroupDataSource);
    store$.refreshState();

    const table = await loader.getHarness(TnTableHarness);
    await table.clickRow(1);

    spectator.query(GroupDetailsRowComponent).edit.emit(group);

    expect(spectator.inject(FormSidePanelService).openForm).toHaveBeenCalledWith(
      expect.anything(),
      { title: 'Edit Group' },
    );
  });
});
