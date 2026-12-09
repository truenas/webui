import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnButtonHarness, TnIconButtonHarness, TnMenuHarness, TnTableHarness,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { map } from 'rxjs/operators';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { LinkState, NetworkInterfaceAliasType, NetworkInterfaceType } from 'app/enums/network-interface.enum';
import { helptextInterfaces } from 'app/helptext/network/interfaces/interfaces-list';
import { AllNetworkInterfacesUpdate, NetworkInterfaceReport } from 'app/interfaces/reporting.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { BasicSearchHarness } from 'app/modules/forms/search-input/components/basic-search/basic-search.harness';
import {
  InterfaceStatusIconComponent,
} from 'app/modules/interface-status-icon/interface-status-icon.component';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { InterfaceFormComponent } from 'app/pages/system/network/components/interface-form/interface-form.component';
import { InterfacesCardComponent } from 'app/pages/system/network/components/interfaces-card/interfaces-card.component';
import {
  IpAddressesCellComponent,
} from 'app/pages/system/network/components/interfaces-card/ip-addresses-cell/ip-addresses-cell.component';
import { InterfacesStore } from 'app/pages/system/network/stores/interfaces.store';
import { NetworkService } from 'app/services/network.service';

describe('InterfacesCardComponent', () => {
  let spectator: Spectator<InterfacesCardComponent>;
  let loader: HarnessLoader;
  const interfaces = [
    {
      id: 'eno1',
      name: 'eno1',
      type: NetworkInterfaceType.Physical,
      aliases: [
        { address: '84.23.23.1', netmask: 24, type: NetworkInterfaceAliasType.Inet },
      ],
      state: {
        link_state: LinkState.Up,
      },
    },
    {
      id: 'eno2',
      name: 'eno2',
      description: 'Main NIC',
      type: NetworkInterfaceType.Physical,
      aliases: [] as string[],
      state: {
        link_state: LinkState.Down,
        permanent_link_address: 'ac:1f:6b:ca:32:24',
      },
    },
    {
      id: 'vlan1',
      name: 'vlan1',
      type: NetworkInterfaceType.Vlan,
      aliases: [],
      state: {
        link_state: LinkState.Unknown,
      },
    },
  ];
  const failoverConfig$ = new BehaviorSubject({ disabled: true });
  const storeInterfaces = signal(interfaces);

  const updateSubject$ = new Subject<AllNetworkInterfacesUpdate>();

  const createComponent = createComponentFactory({
    component: InterfacesCardComponent,
    declarations: [
      IpAddressesCellComponent,
      MockComponent(InterfaceStatusIconComponent),
    ],
    providers: [
      mockProvider(InterfacesStore, {
        loadInterfaces: jest.fn(),
        interfaces: storeInterfaces,
        isLoading: signal(false),
      }),
      mockProvider(ApiService, {
        call: jest.fn((method) => {
          if (method === 'failover.config') {
            return failoverConfig$;
          }
          return of({});
        }),
      }),
      mockProvider(NetworkService, {
        subscribeToInOutUpdates: jest.fn(() => updateSubject$),
        getIsHaEnabled: jest.fn(() => failoverConfig$.pipe(map((config) => !config.disabled))),
      }),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.success(true)),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        confirmDelete: jest.fn((options: ConfirmDeleteCallOptions) => options.call()),
      }),
      mockAuth(),
    ],
  });

  // Rows render in the order the interfaces are returned: eno1, eno2, vlan1.
  const eno1Row = 0;
  const vlan1Row = 2;

  function openRowMenu(rowIndex: number): Promise<TnMenuHarness> {
    return openRowActionsMenu(spectator.fixture, rowIndex);
  }

  beforeEach(() => {
    storeInterfaces.set(interfaces);
    spectator = createComponent();
    jest.spyOn(spectator.component.interfacesUpdated, 'emit');
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('loads network interfaces on init', () => {
    expect(spectator.inject(InterfacesStore).loadInterfaces).toHaveBeenCalled();
  });

  it('shows table with network interfaces', async () => {
    const table = await loader.getHarness(TnTableHarness);
    // The link-state column's header is still blank on screen; its label is visually hidden, which the harness skips.
    expect(await table.getHeaderTexts()).toEqual(['Name', 'IP Addresses', 'MAC Address']);
    expect(await table.getAllRowTexts()).toEqual([
      ['', 'eno1', '84.23.23.1/24', ''],
      ['', 'eno2 (Main NIC)', '', 'ac:1f:6b:ca:32:24'],
      ['', 'vlan1', '', ''],
    ]);
  });

  it('renders row actions in the table\'s pinned row-actions cell, not in a data column', async () => {
    const inActionsCell = await loader.getAllHarnesses(
      TnIconButtonHarness.with({ name: 'dots-vertical', ancestor: 'tn-table .tn-table__actions-cell' }),
    );
    const inDataColumn = await loader.getAllHarnesses(
      TnIconButtonHarness.with({ name: 'dots-vertical', ancestor: 'tn-table [data-column]' }),
    );

    expect(inActionsCell).toHaveLength(interfaces.length);
    expect(inDataColumn).toHaveLength(0);
  });

  it('sorts interfaces by name when the Name header is clicked', async () => {
    const table = await loader.getHarness(TnTableHarness);
    expect(await table.isSortable('name')).toBe(true);

    await table.clickSortHeader('name'); // ascending
    await table.clickSortHeader('name'); // descending

    expect(await table.getAllRowTexts()).toEqual([
      ['', 'vlan1', '', ''],
      ['', 'eno2 (Main NIC)', '', 'ac:1f:6b:ca:32:24'],
      ['', 'eno1', '84.23.23.1/24', ''],
    ]);
  });

  it('shows form to add new interface when Add button is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(InterfaceFormComponent, {
      title: 'Add Interface',
      inputs: { interfacesList: interfaces },
    });
    expect(spectator.component.interfacesUpdated.emit).toHaveBeenCalled();
    expect(spectator.inject(InterfacesStore).loadInterfaces).toHaveBeenCalledTimes(2);
  });

  it('shows form to edit an existing interface when Edit icon is pressed', async () => {
    const menu = await openRowMenu(eno1Row);
    await menu.clickItem({ label: 'Edit' });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(InterfaceFormComponent, {
      title: 'Edit Interface',
      inputs: { editInterface: interfaces[0], interfacesList: interfaces },
    });
    expect(spectator.component.interfacesUpdated.emit).toHaveBeenCalled();
    expect(spectator.inject(InterfacesStore).loadInterfaces).toHaveBeenCalledTimes(2);
  });

  it('deletes a network interface with confirmation when Delete icon is pressed', async () => {
    const menu = await openRowMenu(vlan1Row);
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: 'Delete Interface',
      message: expect.any(String),
      call: expect.any(Function),
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('interface.delete', ['vlan1']);
    expect(spectator.component.interfacesUpdated.emit).toHaveBeenCalled();
    expect(spectator.inject(InterfacesStore).loadInterfaces).toHaveBeenCalledTimes(2);
  });

  it('resets a network interface when Reset icon is pressed on a physical interface', async () => {
    const menu = await openRowMenu(eno1Row);
    await menu.clickItem({ label: 'Reset configuration' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Reset Configuration',
    }));
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('interface.delete', ['eno1']);
    expect(spectator.component.interfacesUpdated.emit).toHaveBeenCalled();
    expect(spectator.inject(InterfacesStore).loadInterfaces).toHaveBeenCalledTimes(2);
  });

  it('disables Add and Delete buttons on HA systems', async () => {
    failoverConfig$.next({ disabled: false });
    spectator.detectChanges();

    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    expect(await addButton.isDisabled()).toBe(true);

    const menu = await openRowMenu(vlan1Row);
    expect(await menu.isItemDisabled({ label: helptextInterfaces.haEnabledDeleteMessage })).toBe(true);
  });

  it('keeps Reset visible but disabled with an explanatory tooltip on HA systems', async () => {
    failoverConfig$.next({ disabled: false });
    spectator.detectChanges();

    const menu = await openRowMenu(eno1Row);
    expect(await menu.isItemDisabled({ label: helptextInterfaces.haEnabledResetMessage })).toBe(true);
  });

  it('subscribes to updates and shows interface status in first column', () => {
    const someUpdate = {} as NetworkInterfaceReport;

    updateSubject$.next({
      eno1: someUpdate,
    });
    spectator.detectChanges();

    const statusIcons = spectator.queryAll(InterfaceStatusIconComponent);
    expect(statusIcons).toHaveLength(3);
    expect(statusIcons[0].update).toEqual(someUpdate);
  });

  describe('search', () => {
    async function search(query: string): Promise<string[]> {
      const searchInput = await loader.getHarness(BasicSearchHarness);
      await searchInput.setValue(query);
      return rowNames();
    }

    async function rowNames(): Promise<string[]> {
      const table = await loader.getHarness(TnTableHarness);
      return (await table.getAllRowTexts()).map((row) => row[1]);
    }

    it('filters rows by part of the name or description, ignoring case', async () => {
      expect(await search('VLAN')).toEqual(['vlan1']);
      expect(await search('main nic')).toEqual(['eno2 (Main NIC)']);
    });

    it('filters rows by part of an IP address, including one assigned by DHCP', async () => {
      storeInterfaces.set([
        ...interfaces,
        {
          id: 'eno3',
          name: 'eno3',
          type: NetworkInterfaceType.Physical,
          ipv4_dhcp: true,
          aliases: [],
          state: {
            link_state: LinkState.Up,
            aliases: [{ address: '10.20.30.40', netmask: 24, type: NetworkInterfaceAliasType.Inet }],
          },
        },
      ] as typeof interfaces);

      expect(await search('84.23')).toEqual(['eno1']);
      expect(await search('10.20.30')).toEqual(['eno3']);
    });

    it('filters rows by part of the MAC address', async () => {
      expect(await search('CA:32')).toEqual(['eno2 (Main NIC)']);
    });

    it('shows every row again when the search is cleared', async () => {
      await search('vlan');

      const searchInput = await loader.getHarness(BasicSearchHarness);
      await searchInput.clearInput();

      expect(await rowNames()).toEqual(['eno1', 'eno2 (Main NIC)', 'vlan1']);
    });

    it('keeps the filter applied when the interface list reloads', async () => {
      await search('eno');

      storeInterfaces.set([
        ...interfaces,
        {
          id: 'vlan2',
          name: 'vlan2',
          type: NetworkInterfaceType.Vlan,
          aliases: [],
          state: { link_state: LinkState.Up },
        },
      ]);

      expect(await rowNames()).toEqual(['eno1', 'eno2 (Main NIC)']);
    });

    it('does not take focus when the card renders', () => {
      expect(document.activeElement).not.toBe(spectator.query('ix-basic-search input'));
    });
  });

  it('subscribes to traffic updates once, however often the interface list reloads', () => {
    storeInterfaces.set([...interfaces]);
    spectator.detectChanges();
    storeInterfaces.set([...interfaces]);
    spectator.detectChanges();

    expect(spectator.inject(NetworkService).subscribeToInOutUpdates).toHaveBeenCalledTimes(1);
  });
});
