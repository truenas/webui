import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnSelectComponent, TnTableComponent, TnTableHarness, TnTablePagerHarness,
} from '@truenas/ui-components';
import { MockComponent, ngMocks } from 'ng-mocks';
import { of } from 'rxjs';
import { EmptyType } from 'app/enums/empty-type.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { LocaleService } from 'app/modules/language/locale.service';
import { SortDirection } from 'app/modules/tn-table/enums/sort-direction.enum';
import { ApiService } from 'app/modules/websocket/api.service';
import { AuditSearchComponent } from 'app/pages/audit/components/audit-search/audit-search.component';
import { auditEntries, mockAuditApiDataProvider } from 'app/pages/audit/testing/mock-audit-api-data-provider';
import { AuditApiDataProvider } from 'app/pages/audit/utils/audit-api-data-provider';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { AuditListComponent } from './audit-list.component';

// The real tn-table-pager renders a tn-select internally. Mocking the sibling
// AuditSearchComponent (which imports TnSelectComponent) would otherwise replace
// that select with a mock, so keep TnSelectComponent real for the pager to render.
// Must run before MockComponent(AuditSearchComponent) below is evaluated.
ngMocks.globalKeep(TnSelectComponent, true);

describe('AuditListComponent', () => {
  let spectator: Spectator<AuditListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const createComponent = createComponentFactory({
    component: AuditListComponent,
    imports: [
      MockComponent(AuditSearchComponent),
    ],
    providers: [
      mockProvider(LocaleService, {
        timezone: 'America/Los_Angeles',
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectIsHaLicensed,
            value: true,
          },
        ],
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent({
      props: {
        dataProvider: mockAuditApiDataProvider,
      },
    });

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await TestbedHarnessEnvironment.harnessForFixture(spectator.fixture, TnTableHarness);
  });

  // globalKeep mutates ng-mocks state for the whole Jest worker; undo it so
  // later specs in the same worker get TnSelectComponent mocked as usual.
  afterAll(() => {
    ngMocks.globalWipe(TnSelectComponent);
  });

  it('checks search component is rendered', () => {
    expect(spectator.query(AuditSearchComponent)).toExist();
  });

  it('shows the raw event token verbatim so it matches what is recorded in remote logs', async () => {
    expect(await table.getHeaderTexts()).toEqual(['Service', 'User', 'Timestamp', 'Event', 'Event Data']);
    expect(await table.getAllRowTexts()).toEqual([
      ['SMB', 'Administrator', '2024-04-12 07:34:00', 'AUTHENTICATION', 'Account: Administrator'],
      ['SMB', 'bob', '2024-04-12 07:42:32', 'CREATE', 'File: test.txt'],
    ]);
  });

  it('gives Event a width that fits its tokens, and a floor below which the table scrolls', () => {
    expect(spectator.query<HTMLElement>('th[data-column="event"]')!.style.width).toBe('160px');
    expect(spectator.query<HTMLElement>('table')!.style.minWidth).toBe('calc(120px * 5)');
  });

  it('tags every cell with the row it belongs to, so a row is addressable in e2e', () => {
    const testIds = Array.from(spectator.queryAll('tbody tr:first-child [data-test]'))
      .map((element) => element.getAttribute('data-test'));

    expect(testIds).toEqual([
      'text-service-audit-smb-administrator-authentication-1-row-text',
      'text-user-audit-smb-administrator-authentication-1-row-text',
      'date-timestamp-audit-smb-administrator-authentication-1-row-date',
      'text-event-audit-smb-administrator-authentication-1-row-text',
      'text-event-data-audit-smb-administrator-authentication-1-row-text',
    ]);
  });

  it('tags the row itself with the audit entry it shows, so e2e can address the row rather than a cell', () => {
    const row = spectator.query('tbody tr[data-test]');

    expect(row?.getAttribute('data-test')).toBe('row-audit-smb-administrator-authentication-1');
  });

  it('renders the table pager reporting the current range', async () => {
    const pager = await loader.getHarness(TnTablePagerHarness);
    expect(await pager.getRangeText()).toBe('1 – 2 of 2');
  });

  describe('row interaction', () => {
    it('emits rowSelected and toggleShowMobileDetails when a row is clicked', async () => {
      const rowSelectedSpy = jest.fn();
      const toggleShowMobileDetailsSpy = jest.fn();
      spectator.output<AuditEntry>('rowSelected').subscribe(rowSelectedSpy);
      spectator.output<boolean>('toggleShowMobileDetails').subscribe(toggleShowMobileDetailsSpy);

      await table.clickRow(0);

      expect(rowSelectedSpy).toHaveBeenCalledWith(auditEntries[0]);
      expect(toggleShowMobileDetailsSpy).toHaveBeenCalledWith(true);
    });

    it('activates a row when Enter is pressed on the focused row', async () => {
      const rowSelectedSpy = jest.fn();
      spectator.output<AuditEntry>('rowSelected').subscribe(rowSelectedSpy);

      await table.pressKeyOnRow(1, 'enter');

      expect(rowSelectedSpy).toHaveBeenCalledWith(auditEntries[1]);
    });

    it('activates a row when Space is pressed on the focused row', async () => {
      const rowSelectedSpy = jest.fn();
      spectator.output<AuditEntry>('rowSelected').subscribe(rowSelectedSpy);

      await table.pressKeyOnRow(1, 'space');

      expect(rowSelectedSpy).toHaveBeenCalledWith(auditEntries[1]);
    });

    it('exposes each row as a single keyboard tab stop', async () => {
      expect(await table.isRowFocusable(0)).toBe(true);
      expect(await table.isRowFocusable(1)).toBe(true);
    });
  });

  describe('sorting', () => {
    beforeEach(() => {
      (mockAuditApiDataProvider.setSorting as jest.Mock).mockClear();
    });

    it('translates ascending sort to provider state with active column index', async () => {
      await table.clickSortHeader('service');

      expect(mockAuditApiDataProvider.setSorting).toHaveBeenCalledWith({
        propertyName: 'service',
        direction: SortDirection.Asc,
        active: 0,
      });
    });

    it('translates descending sort to provider state with active column index', async () => {
      await table.clickSortHeader('event');
      await table.clickSortHeader('event');

      expect(mockAuditApiDataProvider.setSorting).toHaveBeenLastCalledWith({
        propertyName: 'event',
        direction: SortDirection.Desc,
        active: 3,
      });
    });

    it('shows the provider\'s default sort on the Timestamp header', async () => {
      expect(await table.getSortDirection('message_timestamp')).toBe('descending');
      expect(await table.getSortDirection('service')).toBeNull();
      expect(await table.getSortDirection('username')).toBeNull();
      expect(await table.getSortDirection('event')).toBeNull();
    });

    it('moves the arrow when a sort is set on the provider, as when one is restored from the URL', async () => {
      const dataProvider = new AuditApiDataProvider({} as ApiService);
      dataProvider.setSorting({ propertyName: 'message_timestamp', direction: SortDirection.Desc, active: 2 }, true);
      spectator.setInput('dataProvider', dataProvider);
      spectator.detectChanges();

      dataProvider.setSorting({ propertyName: 'username', direction: SortDirection.Asc, active: 1 }, true);

      expect(await table.getSortDirection('username')).toBe('ascending');
      expect(await table.getSortDirection('message_timestamp')).toBeNull();
    });

    it('continues from the default sort when Timestamp is clicked, clearing it', async () => {
      await table.clickSortHeader('message_timestamp');

      expect(await table.getSortDirection('message_timestamp')).toBeNull();
      expect(mockAuditApiDataProvider.setSorting).toHaveBeenLastCalledWith({
        propertyName: null,
        direction: null,
        active: null,
      });
    });

    it('clears propertyName and active when sort is cycled back to none', async () => {
      await table.clickSortHeader('service');
      await table.clickSortHeader('service');
      await table.clickSortHeader('service');

      expect(mockAuditApiDataProvider.setSorting).toHaveBeenLastCalledWith({
        propertyName: null,
        direction: null,
        active: null,
      });
    });
  });

  describe('empty state mapping', () => {
    const emptyTypeCases: { emptyType: EmptyType; title: string; icon: string }[] = [
      { emptyType: EmptyType.Loading, title: 'Loading...', icon: 'mdi-loading' },
      { emptyType: EmptyType.Errors, title: 'Cannot retrieve response', icon: 'mdi-alert-octagon' },
      { emptyType: EmptyType.NoSearchResults, title: 'No Search Results.', icon: 'mdi-magnify-scan' },
      { emptyType: EmptyType.FirstUse, title: 'No records have been added yet', icon: 'mdi-format-list-text' },
      { emptyType: EmptyType.NoPageData, title: 'No records have been added yet', icon: 'mdi-format-list-text' },
    ];

    it.each(emptyTypeCases)(
      'maps $emptyType to "$title" / "$icon"',
      ({ emptyType, title, icon }) => {
        spectator.setInput('dataProvider', {
          ...mockAuditApiDataProvider,
          emptyType$: of(emptyType),
        } as unknown as AuditApiDataProvider);
        spectator.detectChanges();

        const tableComponent = spectator.query(TnTableComponent)!;
        expect(tableComponent.emptyMessage()).toBe(title);
        expect(tableComponent.emptyIcon()).toBe(icon);
      },
    );

    it('takes the loading text from the same catalog as the empty titles', () => {
      const tableComponent = spectator.query(TnTableComponent)!;
      expect(tableComponent.loadingMessage()).toBe('Loading...');
    });

    it('falls back to the default empty title and icon when emptyType is null', () => {
      spectator.setInput('dataProvider', {
        ...mockAuditApiDataProvider,
        emptyType$: of(null),
      } as unknown as AuditApiDataProvider);
      spectator.detectChanges();

      const tableComponent = spectator.query(TnTableComponent)!;
      expect(tableComponent.emptyMessage()).toBe('No records have been added yet');
      expect(tableComponent.emptyIcon()).toBe('mdi-format-list-text');
    });
  });
});
