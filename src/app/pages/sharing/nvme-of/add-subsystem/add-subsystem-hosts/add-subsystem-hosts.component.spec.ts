import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnIconHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { helptextNvmeOf } from 'app/helptext/sharing/nvme-of/nvme-of';
import { NvmeOfHost } from 'app/interfaces/nvme-of.interface';
import { AddHostMenuComponent } from 'app/pages/sharing/nvme-of/hosts/add-host-menu/add-host-menu.component';
import { AddSubsystemHostsComponent } from './add-subsystem-hosts.component';

describe('AddSubsystemHostsComponent', () => {
  let spectator: Spectator<AddSubsystemHostsComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: AddSubsystemHostsComponent,
    imports: [
      MockComponent(AddHostMenuComponent),
    ],
  });

  let hostsField: FieldTree<NvmeOfHost[]>;

  function setHosts(hosts: NvmeOfHost[]): void {
    hostsField().value.set(hosts);
    spectator.detectComponentChanges();
  }

  beforeEach(() => {
    const model = signal({ hosts: [] as NvmeOfHost[] });
    hostsField = runInInjectionContext(TestBed.inject(Injector), () => form(model)).hosts;
    spectator = createComponent({
      props: {
        hostsField,
      },
    });

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows empty state when no hosts are added', () => {
    const prompt = spectator.query('.no-hosts');
    expect(prompt).toBeVisible();
    expect(prompt).toHaveText(helptextNvmeOf.addHost);
  });

  it('shows a list of added hosts', () => {
    const hosts = [
      { id: 1, hostnqn: 'nqn.2014-01.org' },
      { id: 2, hostnqn: 'nqn.2014-02.org', dhchap_key: 'key' },
    ] as NvmeOfHost[];
    setHosts(hosts);

    const hostItems = spectator.queryAll('.host-list li');
    expect(hostItems).toHaveLength(2);
    expect(hostItems[0]).toHaveText('nqn.2014-01.org');
    expect(hostItems[1]).toHaveText('nqn.2014-02.org');
    expect(hostItems[1]).toHaveDescendant('tn-icon[name="key"]');
  });

  it('adds a host when host is added via the menu is called', () => {
    // Hosts come from the store, which freezes them in dev mode.
    const newHost = Object.freeze({ id: 1, hostnqn: 'nqn.2014-01.org' }) as NvmeOfHost;
    const addHostMenu = spectator.query(AddHostMenuComponent);
    addHostMenu.hostSelected.emit(newHost);
    spectator.detectComponentChanges();

    expect(JSON.parse(JSON.stringify(hostsField().value()))).toEqual([newHost]);
    expect(hostsField().dirty()).toBe(true);

    const hostItems = spectator.queryAll('.host-list li');

    expect(hostItems).toHaveLength(1);
    expect(hostItems[0]).toHaveText('nqn.2014-01.org');
  });

  it('removes a host when remove button is clicked', async () => {
    const hosts = [
      { id: 1, hostnqn: 'nqn.2014-01.org' },
      { id: 2, hostnqn: 'nqn.2014-02.org' },
    ] as NvmeOfHost[];
    setHosts(hosts);

    const removeButton = await loader.getHarness(TnIconHarness.with({ name: 'close' }));
    await removeButton.click();

    expect(hostsField().value()).toEqual([hosts[1]]);
    expect(hostsField().dirty()).toBe(true);

    const hostItems = spectator.queryAll('.host-list li');
    expect(hostItems).toHaveLength(1);
    expect(hostItems[0]).toHaveText('nqn.2014-02.org');
  });
});
