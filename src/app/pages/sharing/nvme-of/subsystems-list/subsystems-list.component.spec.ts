import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnIconButtonHarness, TnTableHarness, TnTableTesting } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import {
  NvmeOfHost,
  NvmeOfNamespace, NvmeOfPort,
  NvmeOfSubsystemDetails,
} from 'app/interfaces/nvme-of.interface';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { ArrayDataProvider } from 'app/modules/tn-table/classes/array-data-provider/array-data-provider';
import { NvmeOfStore } from 'app/pages/sharing/nvme-of/services/nvme-of.store';
import { SubsystemsListComponent } from 'app/pages/sharing/nvme-of/subsystems-list/subsystems-list.component';

const mockSubsystems: NvmeOfSubsystemDetails[] = [
  {
    allow_any_host: true,
    id: 1,
    name: 'subsys-1',
    ieee_oui: 'ieee_oui-1',
    ana: false,
    pi_enable: true,
    qid_max: 4,
    serial: 'serial-1',
    subnqn: 'subnqn-1',
    hosts: [{ id: 1 }, { id: 2 }, { id: 3 }] as NvmeOfHost[],
    ports: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] as NvmeOfPort[],
    namespaces: [{ id: 1 }, { id: 2 }] as NvmeOfNamespace[],
  },
  {
    allow_any_host: true,
    id: 2,
    name: 'subsys-2',
    ieee_oui: 'ieee_oui-2',
    ana: false,
    pi_enable: true,
    qid_max: 4,
    serial: 'serial-2',
    subnqn: 'subnqn-2',
    hosts: [{ id: 1 }, { id: 2 }, { id: 3 }] as NvmeOfHost[],
    ports: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] as NvmeOfPort[],
    namespaces: [{ id: 1 }, { id: 2 }] as NvmeOfNamespace[],
  },
];

describe('SubsystemsListComponent', () => {
  let spectator: Spectator<SubsystemsListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const createComponent = createComponentFactory({
    component: SubsystemsListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
      BasicSearchComponent,
    ],
    providers: [
      mockProvider(EmptyService),
      mockProvider(NvmeOfStore, {
        initialize: jest.fn(),
      }),
      mockAuth(),
    ],
  });

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    const mockSubsystemsDataProvicer = new ArrayDataProvider<NvmeOfSubsystemDetails>();
    mockSubsystemsDataProvicer.setRows(mockSubsystems);
    spectator = createComponent({
      props: {
        dataProvider: mockSubsystemsDataProvicer,
      },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('shows table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual(['Name', 'Namespaces', 'Ports', 'Hosts']);
    expect(await table.getRowTexts(0)).toEqual(['subsys-1', '2', '4', '3']);
    expect(await table.getRowTexts(1)).toEqual(['subsys-2', '2', '4', '3']);
  });

  it('expands the row once when its View Details chevron is pressed', async () => {
    jest.spyOn(spectator.component.toggleShowMobileDetails, 'emit');

    // Row chevrons render before the pager's chevron buttons, so [0] is the first row.
    const chevron = (await loader.getAllHarnesses(TnIconButtonHarness.with({ name: 'chevron-right' })))[0];
    await chevron.click();

    // The chevron stops propagation, so the clickable row underneath must not
    // receive the same click and toggle the expansion straight back off.
    expect(spectator.component.dataProvider().expandedRow).toBe(mockSubsystems[0]);
    expect(spectator.component.toggleShowMobileDetails.emit).toHaveBeenCalledTimes(1);
    expect(spectator.component.toggleShowMobileDetails.emit).toHaveBeenCalledWith(true);
  });

  it('shows each subsystem as a card that opens its details in a narrow container', async () => {
    jest.spyOn(spectator.component.toggleShowMobileDetails, 'emit');
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(2);
    expect(await table.getCardTitle(0)).toBe('subsys-1');
    expect(await table.getCardFieldValue(0, 'ports')).toBe('4');

    await table.clickCard(1);
    expect(spectator.component.dataProvider().expandedRow).toBe(mockSubsystems[1]);
    expect(await table.isRowActive(1)).toBe(true);

    const chevron = (await loader.getAllHarnesses(
      TnIconButtonHarness.with({ name: 'chevron-right', ancestor: 'tn-table' }),
    ))[0];
    await chevron.click();
    expect(spectator.component.dataProvider().expandedRow).toBe(mockSubsystems[0]);
    expect(spectator.component.toggleShowMobileDetails.emit).toHaveBeenLastCalledWith(true);
  });
});
