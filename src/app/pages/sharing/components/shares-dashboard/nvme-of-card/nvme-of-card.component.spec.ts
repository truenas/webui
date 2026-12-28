import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnDialog, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { NvmeOfHost, NvmeOfNamespace, NvmeOfPort } from 'app/interfaces/nvme-of.interface';
import { Service } from 'app/interfaces/service.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { NvmeOfCardComponent } from 'app/pages/sharing/components/shares-dashboard/nvme-of-card/nvme-of-card.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { AddSubsystemComponent } from 'app/pages/sharing/nvme-of/add-subsystem/add-subsystem.component';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import { SubsystemDeleteDialogComponent } from 'app/pages/sharing/nvme-of/subsystem-details-header/subsystem-delete-dialog/subsystem-delete-dialog.component';
import { selectServices } from 'app/store/services/services.selectors';

describe('NvmeOfCardComponent', () => {
  let spectator: Spectator<NvmeOfCardComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const mockSubsystems = [
    {
      id: 1,
      name: 'subsys-1',
      hosts: [{ id: 1 }, { id: 2 }, { id: 3 }] as NvmeOfHost[],
      ports: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] as NvmeOfPort[],
      namespaces: [{ id: 1 }, { id: 2 }] as NvmeOfNamespace[],
    },
  ];

  const mockNvmeOfStore = {
    isLoading: signal(false),
    subsystems: signal(mockSubsystems),
    initialize: jest.fn(),
  };

  const createComponent = createComponentFactory({
    component: NvmeOfCardComponent,
    providers: [
      mockAuth(),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.empty()),
      }),
      mockProvider(NvmeOfStore, mockNvmeOfStore),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of({ confirmed: true, force: true }),
        })),
      }),
      mockApi([
        mockCall('nvmet.subsys.delete', true),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      provideMockStore({
        initialState: {
          alerts: {
            ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
          },
        },
        selectors: [
          {
            selector: selectServices,
            value: [{
              id: 4,
              service: ServiceName.NvmeOf,
              state: ServiceStatus.Stopped,
              enable: false,
            } as Service],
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
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  function openRowMenu(): Promise<TnMenuHarness> {
    return openRowActionsMenu(spectator.fixture);
  }

  it('should initialize store on init', () => {
    expect(mockNvmeOfStore.initialize).toHaveBeenCalled();
  });

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual(['Name', 'Namespaces', 'Ports', 'Hosts']);
    expect(await table.getAllRowTexts()).toEqual([
      ['subsys-1', '2', '4', '3'],
    ]);
  });

  it('shows confirmation to delete NVME-oF Share when Delete button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(SubsystemDeleteDialogComponent, expect.anything());
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('nvmet.subsys.delete', [1, { force: true }]);
  });

  it('opens the NVMe-oF form when the projected Add button is clicked', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(
      AddSubsystemComponent,
      expect.objectContaining({ title: 'Add Subsystem' }),
    );
  });

  it('toggles the NVMe-oF service when the projected header toggle is changed', async () => {
    const toggleState = jest.spyOn(spectator.inject(ServiceActionsMenuService), 'toggleServiceState')
      .mockImplementation(() => {});
    const toggle = await loader.getHarness(
      TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
    );
    await toggle.toggle();

    expect(toggleState).toHaveBeenCalledWith(expect.objectContaining({ service: ServiceName.NvmeOf }));
  });

  it('navigates to shares list when view is clicked', async () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'View' });

    expect(router.navigate).toHaveBeenCalledWith(['/sharing/nvme-of', 'subsys-1']);
  });

  it('shows each subsystem as a card in a narrow container', async () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('subsys-1');
    expect(await table.getCardFieldValue(0, 'ports')).toBe('4');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'View' });
    expect(router.navigate).toHaveBeenCalledWith(['/sharing/nvme-of', 'subsys-1']);
  });
});
