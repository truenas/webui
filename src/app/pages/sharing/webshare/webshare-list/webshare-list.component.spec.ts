import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TranslateService } from '@ngx-translate/core';
import { CallResponse } from '@truenas/api-client';
import {
  TnBannerHarness, TnDialog, TnEmptyHarness, TnIconButtonHarness, TnSelectHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { EMPTY, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { TruesearchState } from 'app/enums/truesearch.enum';
import { ConfirmDeleteCallOptions } from 'app/interfaces/dialog.interface';
import { Service } from 'app/interfaces/service.interface';
import { TruenasConnectConfig } from 'app/interfaces/truenas-connect-config.interface';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { WebShareSharesFormComponent } from 'app/pages/sharing/webshare/webshare-shares-form/webshare-shares-form.component';
import { WebShareService } from 'app/pages/sharing/webshare/webshare.service';
import { selectService } from 'app/store/services/services.selectors';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';
import { WebShareListComponent } from './webshare-list.component';

describe('WebShareListComponent', () => {
  let spectator: Spectator<WebShareListComponent>;
  let loader: HarnessLoader;
  let api: ApiService;
  let formPanel: FormSidePanelService;
  let table: TnTableHarness;

  const mockWebShares: WebShare[] = [
    { id: 1, name: 'documents', path: '/mnt/tank/documents' },
    { id: 2, name: 'media', path: '/mnt/tank/media' },
    {
      id: 3, name: 'home', path: '/mnt/tank/home', is_home_base: true,
    },
  ];

  const mockTruenasConnectConfig = {
    id: 1,
    enabled: true,
    status: TruenasConnectStatus.Configured,
    client_id: 'test-client-id',
  } as unknown as TruenasConnectConfig;

  const mockService: Service = {
    id: 1,
    service: ServiceName.WebShare,
    state: ServiceStatus.Running,
    enable: true,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareListComponent,
    imports: [],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('sharing.webshare.query', mockWebShares as WebUiQueryEntity<'sharing.webshare.query'>[]),
        mockCall('sharing.webshare.delete', null),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService, {
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(SnackbarService),
      mockProvider(EmptyService),
      mockProvider(TnDialog),
      mockProvider(TruenasConnectService, {
        config$: of(mockTruenasConnectConfig),
        config: () => mockTruenasConnectConfig,
        openStatusModal: jest.fn(),
      }),
      mockProvider(TranslateService, {
        instant: jest.fn((key: string) => key),
        get: jest.fn((key: string) => of(key)),
        onLangChange: of({ lang: 'en' }),
        onTranslationChange: of({}),
        onDefaultLangChange: of({}),
      }),
      provideMockStore({
        initialState: {
          services: {
            ids: [],
            entities: {},
          },
          preferences: {
            preferences: {},
          },
        },
        selectors: [
          {
            selector: selectService(ServiceName.WebShare),
            value: mockService,
          },
          {
            selector: selectSystemInfo,
            value: { license: { features: ['WEBSHARE'] } },
          },
        ],
      }),
    ],
  });

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    formPanel = spectator.inject(FormSidePanelService);
    spectator.detectChanges();

    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('should display WebShare list on load', async () => {
    expect(await table.getRowCount()).toBe(3);

    // Verify that the data provider has the correct data
    expect(spectator.component.dataProvider).toBeDefined();
  });

  it('shows the Early Access badge, the service state and Add in the page header', () => {
    const header = spectator.query('ix-page-header')!;
    expect(header.querySelector('.experimental-badge.early-access')).not.toBeNull();
    expect(header.querySelector('ix-service-state-button')).not.toBeNull();
    expect(header.querySelector('tn-button')).not.toBeNull();
  });

  it('should open form when Add button is clicked', () => {
    spectator.component.doAdd();
    spectator.detectChanges();

    expect(formPanel.open).toHaveBeenCalledWith(WebShareSharesFormComponent, {
      title: 'Add WebShare',
      inputs: {
        webShareData: {
          isNew: true,
          name: '',
          path: '',
        },
      },
    });
  });

  it('should open form when Edit action is clicked', () => {
    spectator.component.doEdit({
      id: 1,
      name: 'documents',
      path: '/mnt/tank/documents',
    });

    expect(formPanel.open).toHaveBeenCalledWith(WebShareSharesFormComponent, {
      title: 'Edit WebShare',
      inputs: {
        webShareData: {
          id: 1,
          isNew: false,
          name: 'documents',
          path: '/mnt/tank/documents',
          isHomeBase: undefined,
        },
      },
    });
  });

  it('should delete share when Delete action is confirmed', () => {
    // Call the delete method directly to test delete confirmation flow
    spectator.component.doDelete({
      id: 1,
      name: 'documents',
      path: '/mnt/tank/documents',
    });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Delete WebShare',
      message: 'Are you sure you want to delete the WebShare "{name}"?<br><br>Users will no longer be able to access {path} through WebShare.',
      call: expect.any(Function),
      successMessage: 'WebShare deleted',
    });

    expect(api.call).toHaveBeenCalledWith('sharing.webshare.delete', [1]);
  });

  it('should not delete share when confirmation is cancelled', () => {
    (spectator.inject(DialogService).confirmDelete as jest.Mock).mockReturnValue(EMPTY);

    spectator.component.doDelete({
      id: 1,
      name: 'documents',
      path: '/mnt/tank/documents',
    });

    expect(api.call).not.toHaveBeenCalledWith('sharing.webshare.delete', expect.anything());
  });

  it('should filter shares based on search query', () => {
    const searchInput = spectator.query(BasicSearchComponent);
    expect(searchInput).toBeTruthy();

    jest.spyOn(spectator.component.dataProvider, 'setFilter');

    spectator.component.onListFiltered('media');
    spectator.detectChanges();

    expect(spectator.component.dataProvider.setFilter).toHaveBeenCalledWith({
      query: 'media',
      columnKeys: ['name', 'path'],
    });
  });

  it('should reload data after successful form submission', () => {
    jest.spyOn(formPanel, 'open').mockReturnValue(SlideInResult.success(true));
    jest.spyOn(spectator.component.dataProvider, 'load');

    spectator.component.doAdd();
    spectator.detectChanges();

    expect(spectator.component.dataProvider.load).toHaveBeenCalled();
  });

  it('shows a TrueSearch column with the indexing state of each share, but no badge on the home share', async () => {
    const indexed = (dataset: string, path: string): TruesearchDatasetStatus => ({
      dataset, path, state: TruesearchState.Ready, entries: 10, progress: null, last_pass: null,
    } as TruesearchDatasetStatus);
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        datasets: [indexed('tank/documents', '/mnt/tank/documents'), indexed('tank/home', '/mnt/tank/home')],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).toContain('TrueSearch');
    const badgeRows = spectator.queryAll('ix-truesearch-status .truesearch-status')
      .map((badge) => badge.closest('tr')!.querySelector('td')!.textContent!.trim());
    expect(badgeRows).toEqual(['documents']);
  });

  it('shows the TrueSearch state among the first fields of a card, and an empty field on the home share card', async () => {
    const indexed = (dataset: string, path: string): TruesearchDatasetStatus => ({
      dataset, path, state: TruesearchState.Ready, entries: 10, progress: null, last_pass: null,
    } as TruesearchDatasetStatus);
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        datasets: [indexed('tank/documents', '/mnt/tank/documents'), indexed('tank/home', '/mnt/tank/home')],
      } as TruesearchStatus,
    });
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    const titles = await Promise.all([0, 1, 2].map((index) => table.getCardTitle(index)));
    const documents = titles.indexOf('documents');
    const home = titles.indexOf('home');
    expect(await table.getCardPrimaryFieldColumns(documents)).toContain('truesearch');
    expect(await table.getCardFieldValue(documents, 'truesearch')).toBe('Ready');
    expect(await table.getCardFieldValue(home, 'truesearch')).toBe('');
  });

  it('leaves the TrueSearch column out when only the home share is indexed', async () => {
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        datasets: [{
          dataset: 'tank/home', path: '/mnt/tank/home', state: TruesearchState.Ready, progress: null, last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).not.toContain('TrueSearch');
  });

  it('should sort shares by name by default', async () => {
    const sorting = spectator.component.dataProvider.sorting;
    expect(sorting.propertyName).toBe('name');
    expect(sorting.direction).toBe('asc');
    expect(await table.getSortDirection('name')).toBe('ascending');
  });

  it('shows each share as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(3);
    expect(await table.getCardTitle(0)).toBe('documents');
    expect(await table.getCardFieldValue(0, 'path')).toBe('/mnt/tank/documents');

    const [deleteButton] = await loader.getAllHarnesses(TnIconButtonHarness.with({ name: 'mdi-delete' }));
    await deleteButton.click();

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Delete WebShare' }),
    );
  });

  it('titles a card by its name when the picker hid the Name column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Name');
    expect(await table.getHeaderTexts()).not.toContain('Name');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('documents');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Name');
  });

  it('should update columns when column selector changes', () => {
    const originalColumns = [...spectator.component.columns()];
    const newColumns = originalColumns.filter((col) => col.propertyName !== 'path');

    spectator.component.onColumnsChange(newColumns);

    expect(spectator.component.columns()).toEqual(newColumns);
    expect(spectator.component.columns()).not.toBe(newColumns); // Should be a new array
  });

  it('should open TrueNAS Connect dialog', () => {
    const tnc = spectator.inject(TruenasConnectService);

    spectator.component.openTruenasConnectDialog();

    expect(tnc.openStatusModal).toHaveBeenCalled();
  });

  it('should check for TrueNAS Connect before adding share', () => {
    // Test that hasTruenasConnect$ observable is defined and accessible
    expect(spectator.component.hasTruenasConnect$).toBeDefined();
  });
});

describe('WebShareListComponent - TrueNAS Connect not configured', () => {
  let spectator: Spectator<WebShareListComponent>;

  const mockTruenasConnectConfigDisabled = {
    id: 1,
    enabled: false,
    status: TruenasConnectStatus.Disabled,
    client_id: 'test-client-id',
  } as unknown as TruenasConnectConfig;

  const mockService: Service = {
    id: 1,
    service: ServiceName.WebShare,
    state: ServiceStatus.Running,
    enable: true,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareListComponent,
    imports: [],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockCall('tn_connect.config', mockTruenasConnectConfigDisabled as unknown as CallResponse<WebUiApiDirectory, 'tn_connect.config'>),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService, {
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(SnackbarService),
      mockProvider(EmptyService),
      mockProvider(TnDialog),
      mockProvider(TranslateService, {
        instant: jest.fn((key: string) => key),
        // Echo the key so `| translate` pipes render the source string (the pipe
        // resolves through get(), not instant()).
        get: jest.fn((key: string) => of(key)),
        onLangChange: of({ lang: 'en' }),
        onTranslationChange: of({}),
        onDefaultLangChange: of({}),
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTruenasConnectConfigDisabled),
        openStatusModal: jest.fn(),
      }),
      provideMockStore({
        initialState: {
          services: {
            ids: [],
            entities: {},
          },
          preferences: {
            preferences: {},
          },
        },
        selectors: [
          {
            selector: selectService(ServiceName.WebShare),
            value: mockService,
          },
          {
            selector: selectSystemInfo,
            value: { license: { features: ['WEBSHARE'] } },
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    spectator.detectChanges();
  });

  it('should show empty state when TrueNAS Connect is not configured', async () => {
    // Assert the dedicated Connect empty state by title — tn-table renders its own
    // internal tn-empty when the data source is empty, so a bare element query
    // could pass even if the @if regressed to the table branch.
    const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    const empty = await loader.getHarness(TnEmptyHarness);
    expect(await empty.getTitle()).toBe('WebShare service provides web-based file access.');
  });
});

describe('WebShareListComponent - No WebShare users configured', () => {
  let spectator: Spectator<WebShareListComponent>;

  const mockTruenasConnectConfig = {
    id: 1,
    enabled: true,
    status: TruenasConnectStatus.Configured,
    client_id: 'test-client-id',
  } as unknown as TruenasConnectConfig;

  const mockService: Service = {
    id: 1,
    service: ServiceName.WebShare,
    state: ServiceStatus.Running,
    enable: true,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareListComponent,
    imports: [],
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockCall('tn_connect.config', mockTruenasConnectConfig as unknown as CallResponse<WebUiApiDirectory, 'tn_connect.config'>),
        mockQuery('user.query', []),
      ]),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService, {
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(SnackbarService),
      mockProvider(EmptyService),
      mockProvider(TnDialog),
      mockProvider(TruenasConnectService, {
        config$: of(mockTruenasConnectConfig),
        openStatusModal: jest.fn(),
      }),
      mockProvider(WebShareService, {
        getWebShareTableRows: jest.fn(() => of([])),
        transformToTableRows: jest.fn().mockReturnValue([]),
        hasWebshareUsers$: of(false),
        hostnameMapping$: of({ ipsWithHostnames: {}, localIp: '', hostname: undefined }),
        isTruenasDirectDomain: true,
        canOpenWebShare$: of(true),
        webShareUnavailableReason$: of(null),
      }),
      provideMockStore({
        initialState: {
          services: {
            ids: [],
            entities: {},
          },
          preferences: {
            preferences: {},
          },
        },
        selectors: [
          {
            selector: selectService(ServiceName.WebShare),
            value: mockService,
          },
          {
            selector: selectSystemInfo,
            value: { license: { features: ['WEBSHARE'] } },
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    spectator.detectChanges();
  });

  it('should show info message when no users have WebShare access configured', async () => {
    const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    const banners = await loader.getAllHarnesses(
      TnBannerHarness.with({ textContains: 'It appears you have no users configured to access WebShare.' }),
    );
    expect(banners).toHaveLength(1);
  });

  it('should navigate to users page when info message is clicked', () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockReturnValue(Promise.resolve(true));

    spectator.click('tn-banner');

    expect(router.navigate).toHaveBeenCalledWith(['/credentials', 'users']);
  });
});
