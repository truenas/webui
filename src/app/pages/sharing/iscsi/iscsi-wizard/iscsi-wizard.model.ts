import {
  IscsiExtentType, IscsiExtentUsefor, IscsiTargetMode,
} from 'app/enums/iscsi.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { newOption } from 'app/interfaces/option.interface';
import { FcPortRow } from 'app/pages/sharing/iscsi/fibre-channel-ports/fc-port-item-controls/fc-port-item-controls.component';

/** Step 1: an existing target, or `newOption` to create one in `mode`. */
export interface IscsiWizardTargetModel {
  target: typeof newOption | number;
  mode: IscsiTargetMode;
}

/** Step 2: the extent. `disk` is a device, a zvol snapshot or `newOption` for a new zvol (`dataset` + `volsize`). */
export interface IscsiWizardExtentModel {
  name: string;
  type: IscsiExtentType;
  path: string;
  filesize: number;
  disk: string | null;
  dataset: string;
  volsize: number | null;
  usefor: IscsiExtentUsefor;
  ro: boolean;
}

/** One listen address of a new portal. A row is an object so its touched state and errors leave with it. */
export interface IscsiWizardListenRow {
  ip: string;
}

/** Step 3, only for a new target: a portal and initiators in iSCSI mode, Fibre Channel ports otherwise. */
export interface IscsiWizardOptionsModel {
  portal: typeof newOption | number | null;
  listen: IscsiWizardListenRow[];
  initiators: string[];
  fcPorts: FcPortRow[];
}

export interface IscsiWizardModel {
  target: IscsiWizardTargetModel;
  extent: IscsiWizardExtentModel;
  options: IscsiWizardOptionsModel;
}

export function newIscsiWizardModel(): IscsiWizardModel {
  return {
    target: {
      target: newOption,
      mode: IscsiTargetMode.Iscsi,
    },
    extent: {
      name: '',
      type: IscsiExtentType.Disk,
      path: mntPath,
      filesize: 0,
      disk: null,
      dataset: '',
      volsize: null,
      usefor: IscsiExtentUsefor.Vmware,
      ro: false,
    },
    options: {
      portal: null,
      listen: [],
      initiators: [],
      fcPorts: [],
    },
  };
}

/** A zvol snapshot (`zvol/tank/vol@snap`), which an extent can only read. */
export function isSnapshotDisk(disk: string | null | undefined): boolean {
  return Boolean(disk?.includes('@'));
}
