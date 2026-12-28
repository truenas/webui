import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { DetailsDisk } from 'app/interfaces/disk.interface';
import { PoolManagerTopologyCategory } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';

@Pipe({
  name: 'ixTopologyCategoryDescription',
})
export class TopologyCategoryDescriptionPipe implements PipeTransform {
  private translate = inject(TranslateService);

  transform(category: PoolManagerTopologyCategory, notLimitedToOneLayout = true): string {
    if (category.vdevs.length === 0) {
      return this.translate.instant('None');
    }

    // Disks picked by hand are not described by the wizard's size/width/count fields,
    // so describe the vdevs that were actually built.
    if (category.hasCustomDiskSelection || category.diskSize === null || category.diskType === null
      || category.width === null) {
      return this.describeManualLayout(category, notLimitedToOneLayout);
    }

    const layoutTypeData = notLimitedToOneLayout ? `${category.vdevsNumber} × ${category.layout} | ` : '';

    const diskSize = buildNormalizedFileSize(Number(category.diskSize || 0));
    return `${layoutTypeData}${category.width} × ${diskSize} (${category.diskType})`;
  }

  /**
   * Groups vdevs that are made of the same disks, e.g.
   * `Manual layout | 1 × MIRROR | 2 × 10 GiB (SSD), 1 × MIRROR | 3 × 10 GiB (SSD)`.
   */
  private describeManualLayout(category: PoolManagerTopologyCategory, notLimitedToOneLayout: boolean): string {
    const manualLayout = this.translate.instant('Manual layout');

    // Spare and cache disks are not grouped into vdevs with a layout, so describe all of them together.
    if (!notLimitedToOneLayout || !category.layout) {
      return `${manualLayout} | ${this.describeVdevDisks(category.vdevs.flat())}`;
    }

    const vdevCounts = new Map<string, number>();
    category.vdevs.forEach((vdev) => {
      const disks = this.describeVdevDisks(vdev);
      vdevCounts.set(disks, (vdevCounts.get(disks) ?? 0) + 1);
    });

    const groups = [...vdevCounts.entries()].map(([disks, count]) => `${count} × ${category.layout} | ${disks}`);
    return `${manualLayout} | ${groups.join(', ')}`;
  }

  /**
   * Describes the disks of one vdev, e.g. `2 × 10 GiB (SSD)` or `1 × 10 GiB (SSD) + 1 × 20 GiB (HDD)`.
   */
  private describeVdevDisks(vdev: (DetailsDisk | undefined)[]): string {
    const diskCounts = new Map<string, number>();
    vdev.forEach((disk) => {
      // An existing pool can list a disk that is missing from the disk inventory.
      const diskDescription = disk
        ? `${buildNormalizedFileSize(disk.size)} (${disk.type})`
        : this.translate.instant('Unknown');
      diskCounts.set(diskDescription, (diskCounts.get(diskDescription) ?? 0) + 1);
    });

    return [...diskCounts.entries()]
      .map(([diskDescription, count]) => `${count} × ${diskDescription}`)
      .join(' + ');
  }
}
