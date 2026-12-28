import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, Signal } from '@angular/core';
import { provideRouter, Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  TnBannerHarness, TnButtonHarness, TnIconButtonHarness, TnIconHarness, TnSlideToggleHarness, TnTableHarness,
  TnTableTesting,
  TnTooltipHarness, type TnMenuItem,
} from '@truenas/ui-components';
import { EMPTY, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { TruesearchState } from 'app/enums/truesearch.enum';
import { WINDOW } from 'app/helpers/window.helper';
import { ConfirmDeleteCallOptions } from 'app/interfaces/dialog.interface';
import { Service } from 'app/interfaces/service.interface';
import { TruenasConnectConfig } from 'app/interfaces/truenas-connect-config.interface';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import {
  TablePagerShowMoreComponent,
} from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceWebshareComponent } from 'app/pages/services/components/service-webshare/service-webshare.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import {
  WebShareSharesFormComponent,
} from 'app/pages/sharing/webshare/webshare-shares-form/webshare-shares-form.component';
import { selectServices } from 'app/store/services/services.selectors';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';
import { WebShareCardComponent } from './webshare-card.component';

describe('WebShareCardComponent', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;
  const mockWindow = {
    location: {
      origin: 'http://test.truenas.direct:4200',
      hostname: 'test.truenas.direct',
      protocol: 'http:',
    } as Location,
    open: jest.fn(),
    // The TrueSearch badge's date pipe reads the user's date format from here.
    localStorage: { getItem: jest.fn(() => null) } as unknown as Storage,
  } as unknown as Window;

  // Out of name order, so the card's default sort is what puts `documents` first.
  const mockWebShares: WebShare[] = [
    {
      id: 2,
      name: 'media',
      path: '/mnt/tank/media',
    },
    {
      id: 1,
      name: 'documents',
      path: '/mnt/tank/documents',
    },
  ];

  const mockService: Service = {
    id: 10,
    service: ServiceName.WebShare,
    enable: true,
    state: ServiceStatus.Running,
  } as Service;

  const mockTnConnectConfig: TruenasConnectConfig = {
    enabled: true,
    status: TruenasConnectStatus.Configured,
  } as TruenasConnectConfig;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [TablePagerShowMoreComponent,
    ],
    providers: [
      mockAuth(),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService, {
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockProvider(SnackbarService),
      mockProvider(FormErrorHandlerService),
      mockApi([
        mockQuery('sharing.webshare.query', mockWebShares as WebUiQueryEntity<'sharing.webshare.query'>[]),
        mockCall('sharing.webshare.delete', null),
        mockCall('tn_connect.config', mockTnConnectConfig as unknown as CallResponse<WebUiApiDirectory, 'tn_connect.config'>),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
        mockQuery('user.query', [{ id: 1, username: 'testuser', webshare: true } as WebUiQueryEntity<'user.query'>]),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemInfo,
            value: {
              license: { features: ['TRUENAS_CONNECT'] },
            },
          },
          {
            selector: selectServices,
            value: [mockService],
          },
        ],
      }),
      mockProvider(TruenasConnectService, {
        // `config` is a signal on the real service; WebShareService reads it synchronously to open
        // the form without a websocket round-trip, so the mock must expose it as a callable signal.
        config: signal(mockTnConnectConfig),
        config$: of(mockTnConnectConfig),
        openStatusModal: jest.fn(),
      }),
      provideRouter([]),
      {
        provide: WINDOW,
        useValue: mockWindow,
      },
    ],
  });

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    jest.clearAllMocks();
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  afterEach(() => restoreResizeObserver());

  it('shows table with WebShare entries', async () => {
    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getRowCount()).toBe(2);

    const rows = await table.getAllRowTexts();
    expect(rows[0]).toContain('documents');
    expect(rows[0]).toContain('/mnt/tank/documents');
  });

  it('shows the TrueSearch state beside an indexed share name, and the home icon instead on a home share', async () => {
    const api = spectator.inject(MockApiService);
    api.mockQuery('sharing.webshare.query', [
      ...mockWebShares,
      {
        id: 3, name: 'homes', path: '/mnt/tank/homes', is_home_base: true,
      },
    ] as WebUiQueryEntity<'sharing.webshare.query'>[]);
    spectator = createComponent();
    await spectator.fixture.whenStable();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    const ready = (dataset: string, path: string): TruesearchDatasetStatus => ({
      dataset, path, state: TruesearchState.Ready, entries: 10, progress: null, last_pass: null,
    } as TruesearchDatasetStatus);
    api.emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        running: true,
        datasets: [ready('tank/documents', '/mnt/tank/documents'), ready('tank/homes', '/mnt/tank/homes')],
      } as TruesearchStatus,
    });
    await spectator.fixture.whenStable();

    const badges = spectator.queryAll('.webshare-name-container .truesearch-status');
    expect(badges).toHaveLength(1);
    expect(badges[0].getAttribute('aria-label')).toContain('Ready');
    expect(badges[0].closest('.webshare-name-container')).toHaveText('documents');
    const homeIcon = await loader.getHarness(TnIconHarness.with({ selector: '.home-icon' }));
    expect(await homeIcon.getName()).toBe('folder-account');
  });

  it('sorts rows by name by default and shows it in the header', async () => {
    const table = await loader.getHarness(TnTableHarness);

    expect(await table.getCellText(0, 'name')).toBe('documents');
    expect(await table.getCellText(1, 'name')).toBe('media');
    expect(await table.getSortDirection('name')).toBe('ascending');
  });

  it('shows Open WebShare button when service is running', async () => {
    const openButton = await loader.getHarnessOrNull(
      TnButtonHarness.with({ label: 'Open WebShare' }),
    );
    expect(openButton).toBeTruthy();
  });

  it('opens WebShare in new tab when Open WebShare is clicked', async () => {
    // Suppress console error for window.open not implemented in jsdom
    const consoleError = jest.spyOn(console, 'error').mockImplementation();

    const openButton = await loader.getHarness(
      TnButtonHarness.with({ label: 'Open WebShare' }),
    );
    await openButton.click();

    expect(mockWindow.open).toHaveBeenCalledWith('https://test.truenas.direct:755/webshare/', '_blank');

    consoleError.mockRestore();
  });

  it('opens add form when Add button is clicked', async () => {
    // Add routes through WebShareService.openWebShareForm, which opens the form in the side panel
    // via FormSidePanelService (the legacy SlideIn host was retired in this migration).
    const addButton = await loader.getHarness(
      TnButtonHarness.with({ label: 'Add' }),
    );
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalled();
  });

  it('opens the WebShare edit form in a side panel when a row is edited', () => {
    // The row Edit action is served by ix-table-actions-cell (not a tn-* component, so no
    // tn-* harness applies) — drive it through the rendered button, matching the Delete test.
    const editButtons = spectator.queryAll('[aria-label*="Edit"]');
    expect(editButtons.length).toBeGreaterThan(0);

    editButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      WebShareSharesFormComponent,
      {
        title: 'Edit WebShare',
        inputs: {
          webShareData: {
            id: 1,
            isNew: false,
            name: 'documents',
            path: '/mnt/tank/documents',
            isHomeBase: false,
          },
        },
      },
    );
  });

  it('toggles the WebShare service when the projected header toggle is changed', async () => {
    const toggleState = jest.spyOn(spectator.inject(ServiceActionsMenuService), 'toggleServiceState')
      .mockImplementation(() => {});
    const toggle = await loader.getHarness(
      TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
    );
    await toggle.toggle();

    expect(toggleState).toHaveBeenCalledWith(expect.objectContaining({ service: ServiceName.WebShare }));
  });

  it('shows delete confirmation and deletes WebShare', () => {
    // Find and click delete button for first row
    const deleteButtons = spectator.queryAll('[aria-label*="Delete"]');
    expect(deleteButtons.length).toBeGreaterThan(0);

    deleteButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Delete WebShare',
      message: 'Are you sure you want to delete the WebShare "documents"?<br><br>Users will no longer be able to access /mnt/tank/documents through WebShare.',
      call: expect.any(Function),
      successMessage: 'WebShare deleted',
    });
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.webshare.delete', [1]);
  });

  it('does not delete when confirmation is cancelled', () => {
    (spectator.inject(DialogService).confirmDelete as jest.Mock).mockReturnValue(EMPTY);

    const deleteButtons = spectator.queryAll('[aria-label*="Delete"]');
    deleteButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.webshare.delete', expect.anything());
  });

  it('shows each share as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    const table = await loader.getHarness(TnTableHarness);
    expect(await table.getCardCount()).toBe(2);
    expect(await table.getCardTitle(0)).toBe('documents');
    expect(await table.getCardFieldValue(0, 'path')).toBe('/mnt/tank/documents');

    const [deleteButton] = await loader.getAllHarnesses(TnIconButtonHarness.with({ name: 'mdi-delete' }));
    await deleteButton.click();

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Delete WebShare' }),
    );
  });

  it('does not show the TrueNAS Connect banner when TrueNAS Connect is configured', async () => {
    expect(await loader.hasHarness(TnBannerHarness)).toBe(false);
  });

  describe('Config Service', () => {
    /**
     * Triggering "Config Service" from the card-header menu opens the WebShare config form
     * in a side panel via FormSidePanelService. The menu items are built by
     * ServiceActionsMenuService.buildServiceCardMenu.
     */
    function serviceMenu(): TnMenuItem[] | undefined {
      return (spectator.component as unknown as { serviceMenu: Signal<TnMenuItem[] | undefined> }).serviceMenu();
    }

    it('exposes a Config Service menu item with the legacy test ID', () => {
      const configItem = serviceMenu()?.find((item) => item.id === 'service-config');
      expect(configItem).toBeDefined();
      expect(configItem?.label).toBe('Config Service');
      expect(configItem?.testId).toBe('button-webshare-actions-menu-config-service');
    });

    it('opens the WebShare config form in a side panel when Config Service is triggered', () => {
      serviceMenu()?.find((item) => item.id === 'service-config')?.action();

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
        ServiceWebshareComponent,
        { title: 'WebShare' },
      );
    });
  });
});

describe('WebShareCardComponent - TrueNAS Connect not configured', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;

  const mockTnConnectConfigDisabled: TruenasConnectConfig = {
    enabled: false,
    status: TruenasConnectStatus.Disabled,
  } as TruenasConnectConfig;

  const mockService: Service = {
    id: 10,
    service: ServiceName.WebShare,
    enable: false,
    state: ServiceStatus.Stopped,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [TablePagerShowMoreComponent,
    ],
    providers: [
      mockAuth(),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockQuery('user.query', []),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemInfo,
            value: {
              license: { features: [] },
            },
          },
          {
            selector: selectServices,
            value: [mockService],
          },
        ],
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTnConnectConfigDisabled),
        config: signal(mockTnConnectConfigDisabled),
        openStatusModal: jest.fn(),
      }),
      provideRouter([]),
      {
        provide: WINDOW,
        useValue: {
          location: {
            origin: 'http://test.truenas.direct:4200',
            hostname: 'test.truenas.direct',
            protocol: 'http:',
          } as Location,
          open: jest.fn(),
        } as unknown as Window,
      },
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows the TrueNAS Connect banner when TrueNAS Connect is not configured', async () => {
    const banner = await loader.getHarness(TnBannerHarness.with({ textContains: /WebShares unavailable/ }));
    expect(await banner.getText()).toContain('WebShare service requires TrueNAS Connect to be configured and active.');
  });

  it('disables the service toggle so it cannot be started while TrueNAS Connect is not configured', async () => {
    const toggle = await loader.getHarness(
      TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
    );
    expect(await toggle.isDisabled()).toBe(true);
  });

  it('opens TrueNAS Connect dialog when the banner is clicked', () => {
    const truenasConnectService = spectator.inject(TruenasConnectService);

    spectator.click('tn-banner');

    expect(truenasConnectService.openStatusModal).toHaveBeenCalled();
  });
});

describe('WebShareCardComponent - No WebShare users configured', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;
  const mockWindow = {
    location: {
      origin: 'http://test.truenas.direct:4200',
      hostname: 'test.truenas.direct',
      protocol: 'http:',
    } as Location,
    open: jest.fn(),
  } as unknown as Window;

  const mockTnConnectConfig: TruenasConnectConfig = {
    enabled: true,
    status: TruenasConnectStatus.Configured,
  } as TruenasConnectConfig;

  const mockService: Service = {
    id: 10,
    service: ServiceName.WebShare,
    enable: true,
    state: ServiceStatus.Running,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [TablePagerShowMoreComponent,
    ],
    providers: [
      mockAuth(),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockQuery('user.query', []),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemInfo,
            value: {
              license: { features: ['TRUENAS_CONNECT'] },
            },
          },
          {
            selector: selectServices,
            value: [mockService],
          },
        ],
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTnConnectConfig),
        config: signal(mockTnConnectConfig),
        openStatusModal: jest.fn(),
      }),
      provideRouter([]),
      {
        provide: WINDOW,
        useValue: mockWindow,
      },
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows the banner when no users have WebShare access configured', async () => {
    const banner = await loader.getHarness(TnBannerHarness);
    const text = await banner.getText();
    expect(text).toContain('No WebShare users');
    expect(text).toContain('It appears you have no users configured to access WebShare.');
  });

  it('navigates to users page when the banner is clicked', () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockReturnValue(Promise.resolve(true));

    spectator.click('tn-banner');

    expect(router.navigate).toHaveBeenCalledWith(['/credentials', 'users']);
  });
});

describe('WebShareCardComponent - WebShare service not running', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;

  const mockTnConnectConfig: TruenasConnectConfig = {
    enabled: true,
    status: TruenasConnectStatus.Configured,
  } as TruenasConnectConfig;

  const mockService: Service = {
    id: 10,
    service: ServiceName.WebShare,
    enable: false,
    state: ServiceStatus.Stopped,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [TablePagerShowMoreComponent,
    ],
    providers: [
      mockAuth(),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockQuery('user.query', [{ id: 1, username: 'testuser', webshare: true } as WebUiQueryEntity<'user.query'>]),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemInfo,
            value: {
              license: { features: ['TRUENAS_CONNECT'] },
            },
          },
          {
            selector: selectServices,
            value: [mockService],
          },
        ],
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTnConnectConfig),
        config: signal(mockTnConnectConfig),
        openStatusModal: jest.fn(),
      }),
      provideRouter([]),
      {
        provide: WINDOW,
        useValue: {
          location: {
            origin: 'http://test.truenas.direct:4200',
            hostname: 'test.truenas.direct',
            protocol: 'http:',
          } as Location,
          open: jest.fn(),
        } as unknown as Window,
      },
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('disables the Open WebShare button while the service is stopped', async () => {
    const openButton = await loader.getHarness(
      TnButtonHarness.with({ label: 'Open WebShare' }),
    );
    expect(await openButton.isDisabled()).toBe(true);
  });

  it('explains why the button is disabled via its tooltip', async () => {
    const openButton = await loader.getHarness(
      TnButtonHarness.with({ label: 'Open WebShare' }),
    );
    const openButtonHost = await openButton.host();

    // tn-tooltip opens on a setTimeout (showDelay, 0 by default), which whenStable() does not wait for.
    jest.useFakeTimers();
    try {
      let isHovered = false;
      const hovered = openButtonHost.hover().finally(() => {
        isHovered = true;
      });
      while (!isHovered) {
        await jest.advanceTimersByTimeAsync(10);
      }
      await hovered;
      await jest.runOnlyPendingTimersAsync();
    } finally {
      jest.useRealTimers();
    }

    const tooltip = await TestbedHarnessEnvironment.documentRootLoader(spectator.fixture)
      .getHarness(TnTooltipHarness);
    expect(await tooltip.getText()).toBe('WebShare is unavailable because the WebShare service is not running.');
  });
});

describe('WebShareCardComponent - TrueNAS Connect not configured but service running', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;

  const mockTnConnectConfigDisabled: TruenasConnectConfig = {
    enabled: false,
    status: TruenasConnectStatus.Disabled,
  } as TruenasConnectConfig;

  const mockService: Service = {
    id: 10,
    service: ServiceName.WebShare,
    enable: true,
    state: ServiceStatus.Running,
  } as Service;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [TablePagerShowMoreComponent,
    ],
    providers: [
      mockAuth(),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockQuery('sharing.webshare.query', []),
        mockQuery('user.query', []),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectSystemInfo,
            value: {
              license: { features: [] },
            },
          },
          {
            selector: selectServices,
            value: [mockService],
          },
        ],
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTnConnectConfigDisabled),
        config: signal(mockTnConnectConfigDisabled),
        openStatusModal: jest.fn(),
      }),
      provideRouter([]),
      {
        provide: WINDOW,
        useValue: {
          location: {
            origin: 'http://test.truenas.direct:4200',
            hostname: 'test.truenas.direct',
            protocol: 'http:',
          } as Location,
          open: jest.fn(),
        } as unknown as Window,
      },
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    await spectator.fixture.whenStable();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('keeps the service toggle enabled so a running service can still be stopped', async () => {
    const toggle = await loader.getHarness(
      TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
    );
    expect(await toggle.isDisabled()).toBe(false);
  });
});
