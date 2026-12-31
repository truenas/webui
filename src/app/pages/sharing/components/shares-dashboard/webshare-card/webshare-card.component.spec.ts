import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { provideRouter, Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { MockComponents } from 'ng-mocks';
import { of, throwError } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CollectionChangeType } from 'app/enums/api.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruenasConnectStatus } from 'app/enums/truenas-connect-status.enum';
import { TruesearchState } from 'app/enums/truesearch.enum';
import { WINDOW } from 'app/helpers/window.helper';
import { Service } from 'app/interfaces/service.interface';
import { TruenasConnectConfig } from 'app/interfaces/truenas-connect-config.interface';
import { TruesearchDatasetStatus, TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { User } from 'app/interfaces/user.interface';
import { WebShare } from 'app/interfaces/webshare-config.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxTableHarness } from 'app/modules/ix-table/components/ix-table/ix-table.harness';
import {
  IxTablePagerShowMoreComponent,
} from 'app/modules/ix-table/components/ix-table-pager-show-more/ix-table-pager-show-more.component';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TruenasConnectService } from 'app/modules/truenas-connect/services/truenas-connect.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceExtraActionsComponent } from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-extra-actions.component';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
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
    imports: [IxTablePagerShowMoreComponent,
    ],
    declarations: [
      MockComponents(
        ServiceStateButtonComponent,
        ServiceExtraActionsComponent,
      ),
    ],
    providers: [
      mockAuth(),
      mockProvider(SlideIn, {
        open: jest.fn(() => of(true)),
      }),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockCall('sharing.webshare.query', mockWebShares),
        mockCall('tn_connect.config', mockTnConnectConfig),
        mockCall('tn_connect.ips_with_hostnames', {}),
        mockCall('interface.websocket_local_ip', '192.168.1.100'),
        mockCall('user.query', [{ id: 1, username: 'testuser', webshare: true } as User]),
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

  beforeEach(() => {
    jest.clearAllMocks();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows table with WebShare entries', () => {
    const rows = spectator.queryAll('ix-table tbody tr');
    expect(rows).toHaveLength(2);

    expect(rows[0]).toHaveText('documents');
    expect(rows[0]).toHaveText('/mnt/tank/documents');
  });

  it('sorts rows by name by default and shows it in the header', async () => {
    const table = await loader.getHarness(IxTableHarness);
    const names = (await table.getCellTexts()).slice(1).map((row) => row[0]);

    expect(names).toEqual(['documents', 'media']);
    expect(spectator.query('thead th:first-child tn-icon.sort-icon')).toHaveAttribute('name', 'arrow-up');
  });

  it('shows the TrueSearch state beside an indexed share name, and the home icon instead on a home share', () => {
    const api = spectator.inject(MockApiService);
    api.mockCall('sharing.webshare.query', [
      ...mockWebShares,
      {
        id: 3, name: 'homes', path: '/mnt/tank/homes', is_home_base: true,
      },
    ] as WebShare[]);
    spectator = createComponent();

    const indexed = (dataset: string, path: string): TruesearchDatasetStatus => ({
      dataset, path, state: TruesearchState.Ready, entries: 10, progress: null, last_pass: null,
    } as TruesearchDatasetStatus);
    api.emitSubscribeEvent({
      id: 1,
      msg: CollectionChangeType.Added,
      collection: 'truesearch.status',
      fields: {
        running: true,
        datasets: [indexed('tank/documents', '/mnt/tank/documents'), indexed('tank/homes', '/mnt/tank/homes')],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    const badges = spectator.queryAll('.webshare-name-container .truesearch-status');
    expect(badges).toHaveLength(1);
    expect(badges[0].getAttribute('aria-label')).toContain('Ready');
    expect(badges[0].closest('.webshare-name-container')).toHaveText('documents');
    expect(spectator.query('.home-icon')).toExist();
  });

  it('shows Open WebShare button when service is running', async () => {
    const openButton = await loader.getHarnessOrNull(
      MatButtonHarness.with({ text: 'Open WebShare' }),
    );
    expect(openButton).toBeTruthy();
  });

  it('opens WebShare in new tab when Open WebShare is clicked', async () => {
    // Suppress console error for window.open not implemented in jsdom
    const consoleError = jest.spyOn(console, 'error').mockImplementation();

    const openButton = await loader.getHarness(
      MatButtonHarness.with({ text: 'Open WebShare' }),
    );
    await openButton.click();

    expect(mockWindow.open).toHaveBeenCalledWith('https://test.truenas.direct:755/webshare/', '_blank');

    consoleError.mockRestore();
  });

  it('opens add form when Add button is clicked', async () => {
    const slideIn = spectator.inject(SlideIn);

    const addButton = await loader.getHarness(
      MatButtonHarness.with({ text: 'Add' }),
    );
    await addButton.click();

    expect(slideIn.open).toHaveBeenCalled();
  });

  it('shows delete confirmation and deletes WebShare', () => {
    const dialog = spectator.inject(DialogService);
    const api = spectator.inject(ApiService);
    const snackbar = spectator.inject(SnackbarService);

    jest.spyOn(dialog, 'confirm').mockReturnValue(of(true as unknown as never));
    jest.spyOn(api, 'call').mockImplementation((method) => {
      if (method === 'sharing.webshare.delete') {
        return of(true);
      }
      return of(mockWebShares);
    });

    // Find and click delete button for first row
    const deleteButtons = spectator.queryAll('[aria-label*="Delete"]');
    expect(deleteButtons.length).toBeGreaterThan(0);

    deleteButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    expect(dialog.confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Delete WebShare',
        buttonText: 'Delete',
      }),
    );

    expect(api.call).toHaveBeenCalledWith('sharing.webshare.delete', [1]);
    expect(snackbar.success).toHaveBeenCalledWith('WebShare deleted');
  });

  it('handles error when deleting WebShare fails', () => {
    const dialog = spectator.inject(DialogService);
    const api = spectator.inject(ApiService);

    jest.spyOn(dialog, 'confirm').mockReturnValue(of(true as unknown as never));
    jest.spyOn(api, 'call').mockImplementation((method) => {
      if (method === 'sharing.webshare.delete') {
        return throwError(() => new Error('Delete failed'));
      }
      return of(mockWebShares);
    });
    jest.spyOn(dialog, 'error');

    const deleteButtons = spectator.queryAll('[aria-label*="Delete"]');
    deleteButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    expect(dialog.error).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Error deleting WebShare',
      }),
    );
  });

  it('does not delete when confirmation is cancelled', () => {
    const dialog = spectator.inject(DialogService);
    const api = spectator.inject(ApiService);

    jest.spyOn(dialog, 'confirm').mockReturnValue(of(false as unknown as never));
    jest.spyOn(api, 'call');

    const deleteButtons = spectator.queryAll('[aria-label*="Delete"]');
    deleteButtons[0].dispatchEvent(new Event('click'));
    spectator.detectChanges();

    // API should not be called if confirmation is cancelled
    expect(api.call).not.toHaveBeenCalledWith('sharing.webshare.delete', expect.anything());
  });

  it('does not show info message when TrueNAS Connect is configured', () => {
    const infoMessage = spectator.query('.info-message');
    expect(infoMessage).not.toExist();
  });
});

describe('WebShareCardComponent - TrueNAS Connect not configured', () => {
  let spectator: Spectator<WebShareCardComponent>;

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
    imports: [IxTablePagerShowMoreComponent,
    ],
    declarations: [
      MockComponents(
        ServiceStateButtonComponent,
        ServiceExtraActionsComponent,
      ),
    ],
    providers: [
      mockAuth(),
      mockProvider(SlideIn),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockCall('sharing.webshare.query', []),
        mockCall('user.query', []),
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

  beforeEach(() => {
    spectator = createComponent();
  });

  it('shows info message when TrueNAS Connect is not configured', () => {
    const infoMessage = spectator.query('.info-message');
    expect(infoMessage).toExist();
    expect(infoMessage).toHaveText('WebShare service requires TrueNAS Connect to be configured and active.');
  });

  it('opens TrueNAS Connect dialog when info message is clicked', () => {
    const truenasConnectService = spectator.inject(TruenasConnectService);

    spectator.click('.info-message');

    expect(truenasConnectService.openStatusModal).toHaveBeenCalled();
  });
});

describe('WebShareCardComponent - No WebShare users configured', () => {
  let spectator: Spectator<WebShareCardComponent>;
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
    imports: [IxTablePagerShowMoreComponent,
    ],
    declarations: [
      MockComponents(
        ServiceStateButtonComponent,
        ServiceExtraActionsComponent,
      ),
    ],
    providers: [
      mockAuth(),
      mockProvider(SlideIn),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockCall('sharing.webshare.query', []),
        mockCall('user.query', []),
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

  beforeEach(() => {
    spectator = createComponent();
  });

  it('shows info message when no users have WebShare access configured', () => {
    const infoMessages = spectator.queryAll('.info-message');
    expect(infoMessages).toHaveLength(1);
    expect(infoMessages[0]).toHaveText('It appears you have no users configured to access WebShare.');
  });

  it('navigates to users page when info message is clicked', () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockReturnValue(Promise.resolve(true));

    spectator.click('.info-message');

    expect(router.navigate).toHaveBeenCalledWith(['/credentials', 'users']);
  });
});

describe('WebShareCardComponent - connection has no TrueNAS Connect hostname', () => {
  let spectator: Spectator<WebShareCardComponent>;
  let loader: HarnessLoader;
  const mockWindow = {
    location: {
      origin: 'http://10.0.0.99',
      hostname: '10.0.0.99',
      protocol: 'http:',
    } as Location,
    open: jest.fn(() => ({})),
  } as unknown as Window;

  const mockTnConnectConfig = {
    enabled: true,
    status: TruenasConnectStatus.Configured,
  } as TruenasConnectConfig;

  const createComponent = createComponentFactory({
    component: WebShareCardComponent,
    imports: [IxTablePagerShowMoreComponent],
    declarations: [
      MockComponents(
        ServiceStateButtonComponent,
        ServiceExtraActionsComponent,
      ),
    ],
    providers: [
      mockAuth(),
      mockProvider(SlideIn),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
      mockApi([
        mockCall('sharing.webshare.query', [{ id: 1, name: 'documents', path: '/mnt/tank/documents' }]),
        mockCall('tn_connect.ips_with_hostnames', {
          '192.168.0.125': '192-168-0-125.abc.truenas.direct',
          '10.0.0.5': '10-0-0-5.abc.truenas.direct',
        }),
        mockCall('interface.websocket_local_ip', null),
        mockCall('user.query', [{ id: 1, username: 'testuser', webshare: true } as User]),
      ]),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          { selector: selectSystemInfo, value: { license: { features: ['TRUENAS_CONNECT'] } } },
          { selector: selectServices, value: [] },
        ],
      }),
      mockProvider(TruenasConnectService, {
        config$: of(mockTnConnectConfig),
        config: signal(mockTnConnectConfig),
      }),
      provideRouter([]),
      { provide: WINDOW, useValue: mockWindow },
    ],
  });

  beforeEach(() => {
    jest.clearAllMocks();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('lists each IP under Open WebShare and opens the chosen hostname', async () => {
    const menu = await loader.getHarness(MatMenuHarness.with({ triggerText: 'Open WebShare' }));
    await menu.open();

    const items = await menu.getItems();
    expect(await Promise.all(items.map((item) => item.getText()))).toEqual(['10.0.0.5', '192.168.0.125']);

    await menu.clickItem({ text: '192.168.0.125' });

    expect(mockWindow.open).toHaveBeenCalledWith('https://192-168-0-125.abc.truenas.direct:755/webshare/', '_blank');
  });

  it('keeps the row open action disabled and points to the Open WebShare button', async () => {
    const openRowButton = await loader.getHarness(
      MatButtonHarness.with({ selector: '[aria-label^="Use Open WebShare on the Sharing screen"]' }),
    );

    expect(await openRowButton.isDisabled()).toBe(true);
  });
});
