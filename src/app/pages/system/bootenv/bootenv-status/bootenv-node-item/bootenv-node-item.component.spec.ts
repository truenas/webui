import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnMenuHarness, TnMenuTesting } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { PoolStatus } from 'app/enums/pool-status.enum';
import { TopologyItemType } from 'app/enums/v-dev-type.enum';
import { TopologyItemStatus } from 'app/enums/vdev-status.enum';
import { PoolInstance } from 'app/interfaces/pool.interface';
import { TopologyDisk, VDev } from 'app/interfaces/storage.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { BootPoolActionType } from 'app/pages/system/bootenv/bootenv-status/bootenv-status.component';
import { BootenvNodeItemComponent } from './bootenv-node-item.component';

describe('BootenvNodeItemComponent', () => {
  let spectator: Spectator<BootenvNodeItemComponent>;
  const topologyItem = {
    name: 'sda3',
    type: TopologyItemType.Disk,
    path: '/dev/sda3',
    guid: '1909089035164712918',
    status: TopologyItemStatus.Online,
    stats: {
      timestamp: 65023816157559,
      read_errors: 0,
      write_errors: 0,
      checksum_errors: 0,
      size: 20401094656,
      allocated: 5607686144,
      fragmentation: 4,
    },
    children: [] as TopologyDisk[],
  } as TopologyDisk;

  const poolInstance = {
    guid: 'boot-pool',
    name: 'boot-pool',
    path: '/',
    status: PoolStatus.Online,
    size: 20401094656,
    allocated: 16723320832,
    scan: {
      end_time: {
        $date: 1643309114000,
      },
    },
    topology: {
      data: [topologyItem],
    },
  } as PoolInstance;

  const createComponent = createComponentFactory({
    component: BootenvNodeItemComponent,
    providers: [
      mockAuth(),
    ],
    declarations: [],
  });

  // The role is read on first render, so it is set before the component is created.
  function setup(
    props: { node?: TopologyDisk; poolInstance?: PoolInstance; oneDisk?: boolean } = {},
    hasBootEnvWrite = true,
  ): void {
    spectator = createComponent({
      props: { node: topologyItem, poolInstance, ...props },
      detectChanges: false,
    });
    jest.spyOn(spectator.inject(AuthService), 'hasRole').mockReturnValue(of(hasBootEnvWrite));
    spectator.detectChanges();
  }

  it('shows boot pool name', () => {
    setup();
    expect(spectator.query('.cell-name')).toHaveText('sda3');
  });

  it('shows pool status', () => {
    setup();
    expect(spectator.query('.cell-status')).toHaveText('Online');
  });

  async function openActionsMenu(): Promise<TnMenuHarness> {
    spectator.click(spectator.query('button[aria-label="Actions"]')!);
    return TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
  }

  it('does not offer Detach on the disk of a single-disk boot pool', async () => {
    setup({ oneDisk: true });

    const menu = await openActionsMenu();
    expect(await menu.getItemLabels()).toEqual(['Replace', 'Attach']);
  });

  it('enables Replace and Attach for a user with the BootEnvWrite role', async () => {
    setup({ oneDisk: true });

    const menu = await openActionsMenu();
    expect(await menu.isItemDisabled({ label: 'Replace' })).toBe(false);
    expect(await menu.isItemDisabled({ label: 'Attach' })).toBe(false);
    expect(await menu.getItemSuffixIcon({ label: 'Replace' })).toBeNull();
    expect(await menu.getItemSuffixIcon({ label: 'Attach' })).toBeNull();
    expect(await menu.getItemTooltip({ label: 'Replace' })).toBeNull();
  });

  it('disables Replace and Attach for a user without the BootEnvWrite role', async () => {
    setup({ oneDisk: true }, false);

    const menu = await openActionsMenu();
    expect(await menu.isItemDisabled({ label: 'Replace' })).toBe(true);
    expect(await menu.isItemDisabled({ label: 'Attach' })).toBe(true);
    expect(await menu.getItemSuffixIcon({ label: 'Replace' })).toBe('mdi-lock');
    expect(await menu.getItemSuffixIcon({ label: 'Attach' })).toBe('mdi-lock');
    expect(await menu.getItemTooltip({ label: 'Replace' })).toBe('Missing permissions for this action');
  });

  describe('mirrored boot pool', () => {
    const member = {
      ...topologyItem,
      name: '/dev/vdb3',
      path: '/dev/vdb3',
      guid: '5513806441215632751',
    } as TopologyDisk;

    const mirror = {
      name: 'mirror-0',
      type: TopologyItemType.Mirror,
      guid: '8047127003581040126',
      status: TopologyItemStatus.Online,
      children: [topologyItem, member],
    } as VDev;

    const mirrorProps = {
      node: member,
      poolInstance: { ...poolInstance, topology: { data: [mirror] } } as PoolInstance,
      oneDisk: false,
    };

    it('disables Replace and Detach for a user without the BootEnvWrite role', async () => {
      setup(mirrorProps, false);

      const menu = await openActionsMenu();
      expect(await menu.isItemDisabled({ label: 'Replace' })).toBe(true);
      expect(await menu.isItemDisabled({ label: 'Detach' })).toBe(true);
      expect(await menu.getItemSuffixIcon({ label: 'Detach' })).toBe('mdi-lock');
    });

    it('offers Detach on a member disk of the mirror, and emits it for that disk', async () => {
      setup(mirrorProps);
      const emitted = jest.fn();
      spectator.output('invokeAction').subscribe(emitted);

      const menu = await openActionsMenu();
      expect(await menu.getItemLabels()).toEqual(['Replace', 'Detach']);

      await menu.clickItem({ label: 'Detach' });
      expect(emitted).toHaveBeenCalledWith({ action: BootPoolActionType.Detach, node: member });
    });
  });
});
