import { GiB, MiB } from 'app/constants/bytes.constant';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import {
  VmBootloader, VmCpuMode, VmDiskMode, VmNicType, VmOs, VmTime,
} from 'app/enums/vm.enum';
import { helptextVmWizard } from 'app/helptext/vm/vm-wizard/vm-wizard';

/** Step 1. Bind and Password are hidden, and left out of the display device, while Enable Display is off. */
export interface VmWizardOsModel {
  os: VmOs | null;
  hyperv_enlightenments: boolean;
  name: string;
  description: string;
  time: VmTime;
  bootloader: VmBootloader;
  enable_secure_boot: boolean;
  trusted_platform_module: boolean;
  shutdown_timeout: number | null;
  autostart: boolean;
  enable_vnc: boolean;
  vnc_bind: string;
  vnc_password: string;
}

/** Step 2. `memory` and `min_memory` are bytes here; the wizard sends MiB. */
export interface VmWizardCpuAndMemoryModel {
  vcpus: number | null;
  cores: number | null;
  threads: number | null;
  cpuset: string;
  pin_vcpus: boolean;
  cpu_mode: VmCpuMode;
  cpu_model: string;
  memory: number | null;
  min_memory: number | null;
  nodeset: string;
}

/** Step 3: a new zvol under `datastore`, or the existing `hdd_path`, optionally with an image converted into it. */
export interface VmWizardDiskModel {
  newOrExisting: NewOrExisting;
  hdd_type: VmDiskMode;
  datastore: string;
  volsize: number | null;
  hdd_path: string;
  import_image: boolean;
  image_source: string;
}

/** Step 4. */
export interface VmWizardNicModel {
  nic_type: VmNicType;
  nic_mac: string;
  nic_attach: string;
  trust_guest_rx_filters: boolean;
}

/** Step 5. An empty path adds no CD-ROM. */
export interface VmWizardMediaModel {
  iso_path: string;
}

/** Step 6. `gpus` holds PCI slots. */
export interface VmWizardGpuModel {
  hide_from_msr: boolean;
  ensure_display_device: boolean;
  gpus: string[];
}

export interface VmWizardModel {
  os: VmWizardOsModel;
  cpuAndMemory: VmWizardCpuAndMemoryModel;
  disk: VmWizardDiskModel;
  nic: VmWizardNicModel;
  media: VmWizardMediaModel;
  gpu: VmWizardGpuModel;
}

export function newVmWizardModel(): VmWizardModel {
  return {
    os: {
      os: null,
      hyperv_enlightenments: false,
      name: '',
      description: '',
      time: VmTime.Local,
      bootloader: VmBootloader.Uefi,
      enable_secure_boot: false,
      trusted_platform_module: false,
      shutdown_timeout: 90,
      autostart: true,
      enable_vnc: true,
      vnc_bind: '0.0.0.0',
      vnc_password: '',
    },
    cpuAndMemory: {
      vcpus: 1,
      cores: 1,
      threads: 1,
      cpuset: '',
      pin_vcpus: false,
      cpu_mode: VmCpuMode.Custom,
      cpu_model: '',
      memory: 512 * MiB,
      min_memory: null,
      nodeset: '',
    },
    disk: {
      newOrExisting: NewOrExisting.New,
      hdd_type: VmDiskMode.Ahci,
      datastore: '',
      volsize: null,
      hdd_path: '',
      import_image: false,
      image_source: '',
    },
    nic: {
      nic_type: VmNicType.Virtio,
      nic_mac: helptextVmWizard.NIC_mac_value,
      nic_attach: '',
      trust_guest_rx_filters: false,
    },
    media: {
      iso_path: '',
    },
    gpu: {
      hide_from_msr: false,
      ensure_display_device: true,
      gpus: [],
    },
  };
}

/** What picking a guest OS resets the CPU, memory and disk size to. */
export function vmDefaultsForOs(os: VmOs | null): {
  cpuAndMemory: Pick<VmWizardCpuAndMemoryModel, 'vcpus' | 'cores' | 'threads' | 'memory'>;
  volsize: number;
} {
  if (os === VmOs.Windows) {
    return {
      cpuAndMemory: {
        vcpus: 2, cores: 1, threads: 1, memory: 4 * GiB,
      },
      volsize: 40 * GiB,
    };
  }
  return {
    cpuAndMemory: {
      vcpus: 1, cores: 1, threads: 1, memory: 512 * MiB,
    },
    volsize: 10 * GiB,
  };
}
