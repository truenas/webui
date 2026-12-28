import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { GiB } from 'app/constants/bytes.constant';
import { DiskType } from 'app/enums/disk-type.enum';
import { CreateVdevLayout } from 'app/enums/v-dev-type.enum';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import {
  TopologyCategoryDescriptionPipe,
} from 'app/pages/storage/modules/pool-manager/pipes/topology-category-description.pipe';
import { PoolManagerTopologyCategory } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';

const ssd = (devname: string): DetailsDisk => ({ devname, size: 10 * GiB, type: DiskType.Ssd } as DetailsDisk);

describe('TopologyCategoryDescriptionPipe', () => {
  let spectator: SpectatorService<TopologyCategoryDescriptionPipe>;
  const createPipe = createServiceFactory({
    service: TopologyCategoryDescriptionPipe,
  });

  beforeEach(() => {
    spectator = createPipe();
  });

  it('returns None when there are no vdevs in topology category', () => {
    expect(spectator.service.transform({
      vdevs: [] as DetailsDisk[][],
    } as PoolManagerTopologyCategory)).toBe('None');
  });

  it('describes the layout and disks of vdevs selected manually', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Mirror,
      vdevs: [[ssd('sdc'), ssd('sdd')]],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory)).toBe('Manual layout | 1 × MIRROR | 2 × 10 GiB (SSD)');
  });

  it('groups manually selected vdevs that are made of the same disks', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Mirror,
      vdevs: [
        [ssd('sdc'), ssd('sdd')],
        [ssd('sde'), ssd('sdf'), ssd('sdg')],
        [ssd('sdh'), ssd('sdi')],
      ],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory)).toBe(
      'Manual layout | 2 × MIRROR | 2 × 10 GiB (SSD), 1 × MIRROR | 3 × 10 GiB (SSD)',
    );
  });

  it('describes a manually selected vdev that mixes disks', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Mirror,
      vdevs: [[ssd('sdc'), { devname: 'sdd', size: 20 * GiB, type: DiskType.Hdd } as DetailsDisk]],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory)).toBe('Manual layout | 1 × MIRROR | 1 × 10 GiB (SSD) + 1 × 20 GiB (HDD)');
  });

  it('describes a disk missing from the inventory as unknown', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Mirror,
      vdevs: [[ssd('sdc'), undefined] as DetailsDisk[]],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory)).toBe('Manual layout | 1 × MIRROR | 1 × 10 GiB (SSD) + 1 × Unknown');
  });

  it('returns a string describing vdevs when automatic form is used', () => {
    expect(spectator.service.transform({
      diskSize: 2 * GiB,
      vdevsNumber: 2,
      layout: CreateVdevLayout.Stripe,
      width: 3,
      diskType: DiskType.Hdd,
      vdevs: [[{}], [{}]],
    } as PoolManagerTopologyCategory)).toBe('2 × STRIPE | 3 × 2 GiB (HDD)');
  });

  it('returns a string describing Typology which has layout limit', () => {
    expect(spectator.service.transform({
      diskSize: 2 * GiB,
      vdevsNumber: 2,
      layout: CreateVdevLayout.Stripe,
      width: 3,
      diskType: DiskType.Hdd,
      vdevs: [[{}], [{}]],
    } as PoolManagerTopologyCategory, false)).toBe('3 × 2 GiB (HDD)');
  });

  it('leaves out the layout of manually selected disks in a category limited to one layout', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Stripe,
      diskSize: null,
      diskType: null,
      width: null,
      vdevs: [[ssd('sde'), ssd('sdf')]],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory, false)).toBe('Manual layout | 2 × 10 GiB (SSD)');
  });

  it('counts every disk of a category limited to one layout, whichever vdev holds it', () => {
    expect(spectator.service.transform({
      layout: CreateVdevLayout.Stripe,
      vdevs: [[ssd('sde')], [ssd('sdf')]],
      hasCustomDiskSelection: true,
    } as PoolManagerTopologyCategory, false)).toBe('Manual layout | 2 × 10 GiB (SSD)');
  });
});
