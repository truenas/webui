import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnIconHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { NvmeOfTransportType } from 'app/enums/nvme-of.enum';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { NvmeOfPort } from 'app/interfaces/nvme-of.interface';
import { AddPortMenuComponent } from 'app/pages/sharing/nvme-of/ports/add-port-menu/add-port-menu.component';
import { PortDescriptionComponent } from 'app/pages/sharing/nvme-of/ports/port-description/port-description.component';
import { AddSubsystemPortsComponent } from './add-subsystem-ports.component';

describe('AddSubsystemPortsComponent', () => {
  let spectator: Spectator<AddSubsystemPortsComponent>;
  let loader: HarnessLoader;

  let portsField: FieldTree<NvmeOfPort[]>;

  const createComponent = createComponentFactory({
    component: AddSubsystemPortsComponent,
    imports: [
      MockComponent(AddPortMenuComponent),
      PortDescriptionComponent,
    ],
  });

  beforeEach(() => {
    const model = signal({ ports: [] as NvmeOfPort[] });
    portsField = runInInjectionContext(TestBed.inject(Injector), () => form(model)).ports;
    spectator = createComponent({
      props: {
        portsField,
      },
    });

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows empty state when no ports are added', () => {
    const prompt = spectator.query('.no-ports');
    expect(prompt).toBeVisible();
    expect(prompt.textContent).toContain(helptextNvmeOf.addPort);
  });

  it('shows a list of added ports', () => {
    const ports = [
      {
        id: 10,
        addr_trsvcid: 7000,
        addr_trtype: NvmeOfTransportType.Tcp,
        addr_traddr: '10.23.23.12',
      },
      {
        id: 11,
        addr_trsvcid: 6000,
        addr_trtype: NvmeOfTransportType.Rdma,
        addr_traddr: '192.168.1.5',
      },
    ] as NvmeOfPort[];

    portsField().value.set(ports);
    spectator.detectComponentChanges();

    const portItems = spectator.queryAll('.port-list li');
    expect(portItems).toHaveLength(2);
    expect(portItems[0]).toHaveText('TCP\n—\n10.23.23.12:7000');
    expect(portItems[1]).toHaveText('RDMA\n—\n192.168.1.5:6000');
  });

  it('adds a port when port is added via the menu', () => {
    // Ports come from the store, which freezes them in dev mode.
    const newPort = Object.freeze({
      id: 10,
      addr_trsvcid: 7000,
      addr_trtype: NvmeOfTransportType.Tcp,
      addr_traddr: '10.23.23.12',
    }) as NvmeOfPort;

    const addPortMenu = spectator.query(AddPortMenuComponent);
    addPortMenu.portSelected.emit(newPort);
    spectator.detectComponentChanges();

    expect(JSON.parse(JSON.stringify(portsField().value()))).toEqual([newPort]);
    expect(portsField().dirty()).toBe(true);

    const portItems = spectator.queryAll('.port-list li');
    expect(portItems).toHaveLength(1);
    expect(portItems[0]).toHaveText('TCP\n—\n10.23.23.12:7000');
  });

  it('removes a port when remove button is clicked', async () => {
    const ports = [
      {
        id: 10,
        addr_trsvcid: 7000,
        addr_trtype: NvmeOfTransportType.Tcp,
        addr_traddr: '10.23.23.12',
      },
      {
        id: 11,
        addr_trsvcid: 6000,
        addr_trtype: NvmeOfTransportType.Rdma,
        addr_traddr: '192.168.1.5',
      },
    ] as NvmeOfPort[];

    portsField().value.set(ports);
    spectator.detectComponentChanges();

    const removeButton = await loader.getHarness(TnIconHarness.with({ name: 'close' }));
    await removeButton.click();

    expect(portsField().value()).toEqual([ports[1]]);

    const portItems = spectator.queryAll('.port-list li');
    expect(portItems).toHaveLength(1);
    expect(portItems[0]).toHaveText('RDMA\n—\n192.168.1.5:6000');
  });
});
