import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationExtras, Params, Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallParams, CallResponse } from '@truenas/api-client';
import {
  TnButtonComponent,
  TnButtonToggleComponent,
  TnButtonToggleGroupComponent,
  TnButtonToggleHarness,
  TnSelectHarness,
  TnTableHarness,
} from '@truenas/ui-components';
import { isEmpty } from 'lodash-es';
import { MockComponents } from 'ng-mocks';
import { defer, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { AuditService } from 'app/enums/audit.enum';
import { AdvancedConfig } from 'app/interfaces/advanced-config.interface';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { ExportButtonComponent } from 'app/modules/buttons/export-button/export-button.component';
import { SearchInputComponent } from 'app/modules/forms/search-input/components/search-input/search-input.component';
import { LocaleService } from 'app/modules/language/locale.service';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { MasterDetailViewComponent } from 'app/modules/master-detail-view/master-detail-view.component';
import { MockMasterDetailViewComponent } from 'app/modules/master-detail-view/testing/mock-master-detail-view.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AuditComponent } from 'app/pages/audit/audit.component';
import { LogDetailsPanelComponent } from 'app/pages/audit/components/log-details-panel/log-details-panel.component';
import { auditEntries } from 'app/pages/audit/testing/mock-audit-api-data-provider';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { selectAdvancedConfig } from 'app/store/system-config/system-config.selectors';

type AuditQueryParams = NonNullable<CallParams<WebUiApiDirectory, 'audit.query'>[0]>;

// The UI reads entries as `AuditEntry`, discriminated on service and event; middleware's entry is open.
const auditEntryRows = auditEntries as unknown as CallResponse<WebUiApiDirectory, 'audit.query'>;

describe('AuditComponent', () => {
  let spectator: Spectator<AuditComponent>;
  let loader: HarnessLoader;
  let api: MockApiService;
  // The route's query params and the record count `audit.query` answers. A describe that needs
  // others sets them in `beforeAll`, which runs before the `beforeEach` below creates the component.
  let queryParams: Params = {};
  let recordCount = 2;

  function getAuditQueryParams(): AuditQueryParams[] {
    return api.call.mock.calls
      .filter(([method]) => method === 'audit.query')
      .map(([, params]) => (params as [AuditQueryParams])[0]);
  }

  function getUrlQueryParams(): Params[] {
    return (spectator.inject(Router).navigate as jest.Mock).mock.calls
      .map(([, extras]) => (extras as NavigationExtras).queryParams as Params);
  }

  const createComponent = createComponentFactory({
    component: AuditComponent,
    imports: [
      ReactiveFormsModule,
      // Force the real tn-button family so ng-mocks doesn't transitively try to
      // mock TnButtonComponent (its signal-based viewChilds crash inside the
      // generated mock during view-query binding).
      TnButtonComponent,
      TnButtonToggleComponent,
      TnButtonToggleGroupComponent,
    ],
    declarations: [
      MockComponents(
        LogDetailsPanelComponent,
        ExportButtonComponent,
        FakeProgressBarComponent,
        PageHeaderComponent,
        MockMasterDetailViewComponent,
        SearchInputComponent,
      ),
    ],
    providers: [
      mockProvider(LocaleService, {
        timezone: 'America/Los_Angeles',
      }),
      mockProvider(ActivatedRoute, {
        queryParams: defer(() => of(queryParams)),
      }),
      mockApi([
        mockQuery('user.query', []),
        mockCall('audit.query', ([params]) => (params?.['query-options']?.count ? recordCount : auditEntryRows)),
      ]),
      provideMockStore({
        selectors: [
          {
            selector: selectIsHaLicensed,
            value: true,
          },
          {
            selector: selectAdvancedConfig,
            value: {
              consolemenu: true,
              serialconsole: true,
              serialport: 'ttyS0',
              serialspeed: '9600',
              motd: 'Welcome back, commander',
            } as AdvancedConfig,
          },
        ],
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent({ detectChanges: false });
    // The page writes its state to the URL from its first change detection on.
    jest.spyOn(spectator.inject(Router), 'navigate').mockResolvedValue(true);
    spectator.detectChanges();
    api = spectator.inject(MockApiService);
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    // The typed double answers on a microtask. Detect changes automatically, so the fake progress
    // bar sees the load finish and stops its timer; otherwise the fixture never settles.
    spectator.fixture.autoDetectChanges();
    await spectator.fixture.whenStable();
  });

  it('checks used components on page', () => {
    expect(spectator.query(PageHeaderComponent)).toExist();
    expect(spectator.query(MasterDetailViewComponent)).toExist();
    expect(spectator.query(ExportButtonComponent)).toExist();
    expect(spectator.query(FakeProgressBarComponent)).toExist();
  });

  it('makes only 2 API calls during initialization (count + data)', () => {
    const auditQueryCalls = getAuditQueryParams();

    // Should have exactly 2 calls (1 for count, 1 for data) - not duplicated
    expect(auditQueryCalls).toHaveLength(2);

    const countCall = auditQueryCalls.find((params) => params['query-options']?.count);
    const dataCall = auditQueryCalls.find((params) => !params['query-options']?.count);

    expect(countCall).toBeDefined();
    expect(dataCall).toBeDefined();
  });

  it('prevents duplicate API calls when controller type changes', async () => {
    jest.clearAllMocks();

    const standbyToggle = await loader.getHarness(TnButtonToggleHarness.with({ label: 'Standby' }));
    await standbyToggle.check();

    const auditQueryCalls = getAuditQueryParams();

    // Should have exactly 2 calls (1 for count, 1 for data) - not duplicated
    expect(auditQueryCalls).toHaveLength(2);

    const dataCall = auditQueryCalls.find((params) => !params['query-options']?.count);
    expect(dataCall).toHaveProperty('remote_controller', true);
  });

  // Detailed basic/advanced query-shaping behavior is covered in
  // audit-search.component.spec.ts. The cases below are smoke tests of the
  // wiring: search input → audit page → API call, plus the controller toggle
  // and service select also reaching the API.
  describe('integration', () => {
    it('sends empty filters when basic search has no query', async () => {
      const search = spectator.query(SearchInputComponent)!;
      search.query.set({
        isBasicQuery: true,
        query: '',
      });

      search.runSearch.emit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenLastCalledWith(
        'audit.query',
        [{
          'query-filters': [],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
          remote_controller: false,
        }],
      );
    });

    it('applies basic search filters to the API query', async () => {
      const search = spectator.query(SearchInputComponent)!;
      search.query.set({
        isBasicQuery: true,
        query: 'search',
      });

      search.runSearch.emit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenLastCalledWith(
        'audit.query',
        [{
          'query-filters': [['username', '~', 'search']],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
          remote_controller: false,
        }],
      );
    });

    it('applies advanced search filters to the API query', async () => {
      const search = spectator.query<SearchInputComponent<AuditEntry>>(SearchInputComponent)!;
      search.query.set({
        isBasicQuery: false,
        filters: [
          ['event', '=', 'Authentication'],
          ['username', '~', 'bob'],
        ],
      });

      search.runSearch.emit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenLastCalledWith(
        'audit.query',
        [{
          'query-filters': [['event', '=', 'Authentication'], ['username', '~', 'bob']],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
          remote_controller: false,
        }],
      );
    });

    it('runs search when controller type is changed', async () => {
      const standbyToggle = await loader.getHarness(TnButtonToggleHarness.with({ label: 'Standby' }));
      await standbyToggle.check();

      spectator.detectChanges();

      expect(api.call).toHaveBeenLastCalledWith(
        'audit.query',
        [{
          'query-filters': [],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
          remote_controller: true,
        }],
      );
    });

    it('filters by selected service', async () => {
      jest.clearAllMocks();

      const serviceSelect = await loader.getHarness(TnSelectHarness);
      await serviceSelect.selectOption('SMB');

      spectator.detectChanges();

      const auditQueryCalls = api.call.mock.calls.filter(
        (call) => call[0] === 'audit.query',
      );

      // Should have exactly 2 calls (1 for count, 1 for data) - not duplicated
      expect(auditQueryCalls).toHaveLength(2);

      expect(api.call).toHaveBeenLastCalledWith(
        'audit.query',
        [{
          'query-filters': [],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['SMB'],
          remote_controller: false,
        }],
      );
    });

    it('writes the selected service to the URL', async () => {
      jest.clearAllMocks();

      const serviceSelect = await loader.getHarness(TnSelectHarness);
      await serviceSelect.selectOption('SMB');

      spectator.detectChanges();

      expect(spectator.inject(Router).navigate).toHaveBeenLastCalledWith([], {
        relativeTo: spectator.inject(ActivatedRoute),
        queryParams: { service: AuditService.Smb },
        replaceUrl: true,
      });
    });

    it('writes an advanced query\'s filters to the URL', async () => {
      const search = spectator.query<SearchInputComponent<AuditEntry>>(SearchInputComponent)!;
      search.query.set({ isBasicQuery: false, filters: [['username', '=', 'a/b']] });

      search.runSearch.emit();
      await spectator.fixture.whenStable();

      expect(getUrlQueryParams().at(-1)).toEqual({ filters: '[["username","=","a/b"]]' });
    });
  });

  describe('query params', () => {
    function useQueryParams(params: Params, count = 2): void {
      beforeAll(() => {
        queryParams = params;
        recordCount = count;
      });
      afterAll(() => {
        queryParams = {};
        recordCount = 2;
      });
    }

    function getLastDataCall(): AuditQueryParams | undefined {
      return getAuditQueryParams().findLast((params) => !params['query-options']?.count);
    }

    describe('none', () => {
      it('loads the table with the defaults', () => {
        expect(getLastDataCall()).toEqual(expect.objectContaining({
          'query-filters': [],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
        }));
      });

      it('writes no state to the URL', () => {
        expect(getUrlQueryParams().every((params) => isEmpty(params))).toBe(true);
      });
    });

    describe('with service, sort, page and size', () => {
      useQueryParams({
        service: 'SMB', sort: 'username', page: '2', size: '100',
      }, 500);

      it('loads that page', () => {
        expect(getLastDataCall()).toEqual(expect.objectContaining({
          'query-options': { limit: 100, offset: 100, order_by: ['username'] },
          services: ['SMB'],
        }));
      });

      it('keeps them in the URL', () => {
        expect(getUrlQueryParams().at(-1)).toEqual({
          service: 'SMB', sort: 'username', page: '2', size: '100',
        });
      });

      // 500 rows on page 2 of 5 is a page the cached count would be reused for, had the
      // count not been keyed on the service and controller too.
      it('counts the new service\'s rows when the service changes', async () => {
        jest.clearAllMocks();

        const serviceSelect = await loader.getHarness(TnSelectHarness);
        await serviceSelect.selectOption('Middleware');
        await spectator.fixture.whenStable();

        expect(getAuditQueryParams()).toEqual([
          expect.objectContaining({ 'query-options': { count: true }, services: ['MIDDLEWARE'] }),
          expect.objectContaining({ 'query-options': expect.objectContaining({ limit: 100 }), services: ['MIDDLEWARE'] }),
        ]);
      });

      it('counts the other controller\'s rows when the controller changes', async () => {
        jest.clearAllMocks();

        const standbyToggle = await loader.getHarness(TnButtonToggleHarness.with({ label: 'Standby' }));
        await standbyToggle.check();
        await spectator.fixture.whenStable();

        expect(getAuditQueryParams()).toEqual([
          expect.objectContaining({ 'query-options': { count: true }, remote_controller: true }),
          expect.objectContaining({ 'query-options': expect.objectContaining({ limit: 100 }), remote_controller: true }),
        ]);
      });
    });

    describe('with filters holding a value with a slash', () => {
      useQueryParams({ filters: '[["event_data.file.path","=","/mnt/tank/share"]]' });

      it('restores the advanced query', () => {
        expect(getLastDataCall()).toEqual(expect.objectContaining({
          'query-filters': [['event_data.file.path', '=', '/mnt/tank/share']],
        }));
        expect(spectator.query(SearchInputComponent)!.query()).toEqual({
          isBasicQuery: false,
          filters: [['event_data.file.path', '=', '/mnt/tank/share']],
        });
      });
    });

    describe('with every value invalid', () => {
      useQueryParams({
        service: 'BOGUS', sort: 'nope', page: '-5', size: 'x', filters: '[1]',
      });

      it('loads the table with the defaults', () => {
        expect(getLastDataCall()).toEqual(expect.objectContaining({
          'query-filters': [],
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['MIDDLEWARE'],
        }));
      });

      it('rewrites the URL to what is shown', () => {
        expect(getUrlQueryParams().at(-1)).toEqual({});
      });
    });

    describe('with a valid service and invalid pagination', () => {
      useQueryParams({ service: 'SMB', size: 'x' });

      it('keeps the service and uses the default page size', () => {
        expect(getLastDataCall()).toEqual(expect.objectContaining({
          'query-options': { limit: 50, offset: 0, order_by: ['-message_timestamp'] },
          services: ['SMB'],
        }));
      });
    });
  });

  describe('details panel', () => {
    it('checks card title', () => {
      spectator.detectChanges();
      const title = spectator.query('h3');
      expect(title).toHaveText('Log Details');
    });

    it('shows details for the selected audit entry', async () => {
      const table = await loader.getHarness(TnTableHarness);
      const rowCount = await table.getRowCount();
      // Sanity check that the mock data rendered two rows.
      expect(rowCount).toBe(2);

      await table.clickRow(1);
      spectator.detectChanges();

      const details = spectator.query(LogDetailsPanelComponent)!;
      expect(details.log).toEqual(auditEntries[1]);
    });
  });
});
