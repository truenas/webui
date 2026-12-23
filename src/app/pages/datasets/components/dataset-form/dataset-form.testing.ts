import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TranslateService } from '@ngx-translate/core';
import { CallResponse } from '@truenas/api-client';
import { map, of, OperatorFunction } from 'rxjs';
import { KiB } from 'app/constants/bytes.constant';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { AclMode } from 'app/enums/acl-type.enum';
import {
  DatasetAclType, DatasetCaseSensitivity, DatasetRecordSize, DatasetSnapdev, DatasetSnapdir, DatasetSync,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting } from 'app/enums/deduplication-setting.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { Dataset, DatasetCreate, DatasetUpdate } from 'app/interfaces/dataset.interface';
import { Option } from 'app/interfaces/option.interface';
import { ZfsProperty } from 'app/interfaces/zfs-property.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { DatasetFormComponent } from 'app/pages/datasets/components/dataset-form/dataset-form.component';
import { DatasetFormModel } from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import { DatasetFormService } from 'app/pages/datasets/components/dataset-form/utils/dataset-form.service';
import { SharingTierService } from 'app/pages/sharing/components/sharing-tier.service';
import { SmbValidationService } from 'app/pages/sharing/smb/smb-form/smb-validator.service';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ZfsResourceEntry } from 'app/services/dataset/zfs-resource.utils';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';

/**
 * The dataset form's sections render groups of one model the form owns, so their specs mount the whole form:
 * a section on its own has no tree to bind. This is the setup they share.
 */

/** A pool (`parent`) whose properties are all its own or the defaults, so children see Inherit everywhere. */
export const mockParentDataset = {
  id: 'parent',
  name: 'parent',
  pool: 'parent',
  mountpoint: '/mnt/parent',
  encrypted: false,
  key_format: { value: null, source: ZfsPropertySource.Default },
  children: [] as Dataset[],
  sync: { value: DatasetSync.Standard, source: ZfsPropertySource.Default },
  compression: { value: 'LZ4', source: ZfsPropertySource.Local },
  atime: { value: OnOff.Off, source: ZfsPropertySource.Local },
  deduplication: { value: DeduplicationSetting.Off, source: ZfsPropertySource.Default },
  checksum: { value: 'ON', source: ZfsPropertySource.Default },
  readonly: { value: OnOff.Off, source: ZfsPropertySource.Default },
  exec: { value: OnOff.On, source: ZfsPropertySource.Default },
  snapdir: { value: DatasetSnapdir.Hidden, source: ZfsPropertySource.Default },
  snapdev: { value: DatasetSnapdev.Hidden, source: ZfsPropertySource.Default },
  copies: { value: '1', parsed: 1, source: ZfsPropertySource.Default },
  recordsize: { value: '128K', parsed: 128 * KiB, source: ZfsPropertySource.Default },
  acltype: { value: DatasetAclType.Posix, source: ZfsPropertySource.Local },
  aclmode: { value: AclMode.Discard, source: ZfsPropertySource.Local },
  casesensitivity: { value: DatasetCaseSensitivity.Sensitive, source: ZfsPropertySource.None },
  special_small_block_size: { value: '0', source: ZfsPropertySource.Default },
} as Dataset;

/** `parent/child`, inheriting everything from {@link mockParentDataset} but its comment and ACL settings. */
export const mockChildDataset = {
  ...mockParentDataset,
  id: 'parent/child',
  name: 'parent/child',
  mountpoint: '/mnt/parent/child',
  children: undefined,
  user_properties: {
    comments: {
      value: 'Child comment', rawvalue: 'Child comment', parsed: 'Child comment', source: ZfsPropertySource.Local,
    },
  },
  compression: { value: 'LZ4', source: ZfsPropertySource.Inherited },
  atime: { value: OnOff.Off, source: ZfsPropertySource.Inherited },
  acltype: { value: DatasetAclType.Nfsv4, source: ZfsPropertySource.Local },
  aclmode: { value: AclMode.Passthrough, source: ZfsPropertySource.Local },
} as Dataset;

/**
 * A child of {@link mockPropertiesParentDataset} with a mix of local and inherited properties, for the section
 * specs that check how each property loads.
 */
export const mockPropertiesChildDataset = {
  id: 'root/parent/child',
  name: 'root/parent/child',
  mountpoint: '/mnt/root/parent/child',
  user_properties: {
    comments: {
      parsed: 'comments', rawvalue: 'comments', value: 'comments', source: ZfsPropertySource.Inherited,
    },
  } as Record<string, ZfsProperty<string>>,
  sync: { parsed: 'standard', source: ZfsPropertySource.Inherited, value: DatasetSync.Standard },
  compression: { parsed: 'lzjb', value: 'LZJB', source: ZfsPropertySource.Local },
  atime: { parsed: false, value: OnOff.Off, source: ZfsPropertySource.Inherited },
  deduplication: { value: DeduplicationSetting.On, source: ZfsPropertySource.Inherited },
  checksum: { value: 'SHA256', source: ZfsPropertySource.Local },
  readonly: { value: OnOff.Off, source: ZfsPropertySource.Local },
  exec: { value: OnOff.On, source: ZfsPropertySource.Inherited },
  snapdir: { value: DatasetSnapdir.Disabled, source: ZfsPropertySource.Inherited },
  snapdev: { value: DatasetSnapdev.Hidden, source: ZfsPropertySource.Local },
  copies: { value: '1', parsed: 1, source: ZfsPropertySource.Inherited },
  recordsize: { value: '1K', parsed: KiB, source: ZfsPropertySource.Inherited },
  acltype: { value: DatasetAclType.Posix, source: ZfsPropertySource.Local },
  aclmode: { value: AclMode.Discard, source: ZfsPropertySource.Local },
  casesensitivity: { value: DatasetCaseSensitivity.Sensitive, source: ZfsPropertySource.Inherited },
  special_small_block_size: { value: '0', source: ZfsPropertySource.Default },
} as Dataset;

/** The parent {@link mockPropertiesChildDataset} and the section specs' new datasets sit under. */
export const mockPropertiesParentDataset = {
  id: 'root/parent',
  name: 'root/parent',
  encrypted: false,
  children: [],
  user_properties: {
    comments: {
      parsed: 'comments', rawvalue: 'comments', value: 'comments', source: ZfsPropertySource.Local,
    },
  } as Record<string, ZfsProperty<string>>,
  sync: { parsed: 'standard', source: ZfsPropertySource.Default, value: DatasetSync.Standard },
  compression: { parsed: 'lzjb', value: 'LZJB', source: ZfsPropertySource.Local },
  atime: { parsed: false, value: OnOff.Off, source: ZfsPropertySource.Local },
  deduplication: { value: DeduplicationSetting.Off, source: ZfsPropertySource.Default },
  checksum: { value: 'ON', source: ZfsPropertySource.Default },
  readonly: { value: OnOff.Off, source: ZfsPropertySource.Default },
  exec: { value: OnOff.On, source: ZfsPropertySource.Local },
  snapdir: { value: DatasetSnapdir.Hidden, source: ZfsPropertySource.Default },
  snapdev: { value: DatasetSnapdev.Hidden, source: ZfsPropertySource.Local },
  copies: { value: '1', parsed: 1, source: ZfsPropertySource.Default },
  recordsize: { value: '128K', parsed: 128 * KiB, source: ZfsPropertySource.Default },
  acltype: { value: DatasetAclType.Posix, source: ZfsPropertySource.Inherited },
  aclmode: { value: AclMode.Discard, source: ZfsPropertySource.Inherited },
  casesensitivity: { value: DatasetCaseSensitivity.Sensitive, source: ZfsPropertySource.None },
  special_small_block_size: { value: '0', source: ZfsPropertySource.Default },
} as Dataset;

/** What `zfs.resource.list` answers when the form reads the saved dataset back. */
export function savedDatasetRow(path: string): ZfsResourceEntry {
  return {
    name: path,
    pool: 'parent',
    type: 'FILESYSTEM',
    properties: { mountpoint: { raw: `/mnt/${path}`, value: `/mnt/${path}`, source: null } },
    user_properties: {},
    children: null,
  } as ZfsResourceEntry;
}

/** Puts `Inherit (<parent value>)` first, as `DatasetFormService.addInheritOption` does (without title-casing). */
function addInheritOption(parentValue: string): OperatorFunction<Option[], Option[]> {
  return map((options) => [{ label: `Inherit (${parentValue})`, value: inherit }, ...options]);
}

/** A `DatasetFormService` that loads datasets from `datasets` by id and offers an Inherit option. */
export function mockDatasetFormService(
  datasets: Dataset[] = [mockParentDataset, mockChildDataset],
  overrides: Partial<Record<'checkAndWarnForLengthAndDepth' | 'loadDataset', jest.Mock>> = {},
): ReturnType<typeof mockProvider> {
  return mockProvider(DatasetFormService, {
    checkAndWarnForLengthAndDepth: jest.fn(() => of(true)),
    loadDataset: jest.fn((id: string) => of(datasets.find((dataset) => dataset.id === id))),
    ...overrides,
    addInheritOption: jest.fn(addInheritOption),
  });
}

export const datasetFormProviders = [
  ...ixFormTestingProviders(),
  mockAuth(),
  mockApi([
    mockCall('sharing.smb.path_compatibility_checks', {}),
    mockCall('sharing.nfs.path_compatibility_checks', {}),
    mockCall('zfs.resource.checksum_choices', { on: 'on', sha256: 'sha256', sha512: 'sha512' }),
    mockCall('zfs.resource.compression_choices', { lz4: 'lz4', lzjb: 'lzjb', off: 'off' }),
    mockCall('zfs.resource.recordsize_choices', ['1K', '16K', '64K', '128K', '1M']),
    // Above 64K, so picking 64K raises the recordsize warning.
    mockCall('zfs.resource.recommended_zvol_blocksize', '256K' as DatasetRecordSize),
    mockCall('zfs.resource.create', {} as CallResponse<WebUiApiDirectory, 'zfs.resource.create'>),
    mockCall('zfs.resource.set', {} as CallResponse<WebUiApiDirectory, 'zfs.resource.set'>),
    mockCall('zfs.resource.destroy', null),
    mockCall('zfs.resource.list', ([query]) => [savedDatasetRow(query?.paths?.[0] ?? '')]),
    mockCall('filesystem.stat', { acl: true } as CallResponse<WebUiApiDirectory, 'filesystem.stat'>),
    mockCall('sharing.smb.create', null),
    mockCall('sharing.nfs.create', null),
  ]),
  mockDatasetFormService(),
  mockProvider(SmbValidationService, { checkName: jest.fn(() => of(null)) }),
  mockProvider(SharingTierService, { getTierConfig: () => of({ enabled: false }) }),
  mockProvider(EntitlementsService, { entitled$: () => of(false) }),
  mockProvider(DialogService, { confirm: jest.fn(() => of(true)) }),
  mockProvider(FilesystemService),
  mockProvider(Router),
  provideMockStore(),
  provideTnFormFieldErrors(),
];

export const datasetFormFactory = createComponentFactory({
  component: DatasetFormComponent,
  providers: datasetFormProviders,
});

/** What the specs can change about the environment the form opens in. */
interface DatasetFormEnvironment {
  tierEnabled: boolean;
  dedupEntitled: boolean;
}

const environment: DatasetFormEnvironment = { tierEnabled: false, dedupEntitled: true };

/** Datasets `DatasetApiService.loadDataset` answers with, by id. */
const datasets = new Map<string, Dataset>();

/**
 * `Inherit ({value})` interpolated, every other key as it is: enough for option labels like
 * `Inherit (Standard)` without loading translations.
 */
const translateStub = {
  instant: jest.fn((key: string, params?: Record<string, unknown>) => {
    return Object.entries(params ?? {}).reduce((text, [name, value]) => {
      return text.replace(`{${name}}`, String(value));
    }, key);
  }),
  get: jest.fn((key: string) => of(key)),
  stream: jest.fn((key: string) => of(key)),
  onTranslationChange: of(),
  onLangChange: of(),
  onDefaultLangChange: of(),
};

/**
 * What {@link setupDatasetForm} changes in {@link datasetFormProviders}: the real `DatasetFormService` (its
 * Inherit labels), a mocked `DatasetApiService` serving the datasets set up for the spec, and the
 * environment switches.
 */
const setupProviders = [
  { provide: DatasetFormService, useClass: DatasetFormService },
  mockProvider(DatasetApiService, {
    loadDataset: jest.fn((id: string) => of(datasets.get(id))),
    createDataset: jest.fn((payload: DatasetCreate) => of({ ...mockPropertiesChildDataset, id: payload.name })),
    updateDataset: jest.fn((id: string) => of({ ...mockPropertiesChildDataset, id })),
  }),
  mockProvider(SharingTierService, {
    getTierConfig: jest.fn(() => of({ enabled: environment.tierEnabled })),
  }),
  mockProvider(EntitlementsService, {
    entitled$: jest.fn(() => of(environment.dedupEntitled)),
  }),
  mockProvider(DialogService, {
    confirm: jest.fn(() => of(true)),
    warn: jest.fn(() => of(true)),
  }),
  mockProvider(ErrorHandlerService),
  { provide: TranslateService, useValue: translateStub },
];

export interface DatasetFormTestbed {
  spectator: Spectator<DatasetFormComponent>;
  loader: HarnessLoader;
  /** The form's field tree, for the field state (disabled, hidden) a harness cannot read. */
  tree: () => FieldTree<DatasetFormModel>;
  model: () => DatasetFormModel;
  /** Shows the advanced sections, as the panel footer's toggle does. */
  toggleAdvanced: () => Promise<void>;
  /** Saves through the form and returns what was sent to `createDataset` / `updateDataset`. */
  save: () => Promise<DatasetCreate | DatasetUpdate>;
}

export interface DatasetFormSetup {
  /** Edit this dataset; without it the form creates a dataset under `parent`. */
  existing?: Dataset;
  /** The parent; `null` for a pool's root dataset. Defaults to {@link mockPropertiesParentDataset}. */
  parent?: Dataset | null;
  /** Open in advanced mode (create only: edit always opens advanced). Defaults to true. */
  advanced?: boolean;
  tierEnabled?: boolean;
  dedupEntitled?: boolean;
}

export async function setupDatasetForm(setup: DatasetFormSetup = {}): Promise<DatasetFormTestbed> {
  environment.tierEnabled = setup.tierEnabled ?? false;
  environment.dedupEntitled = setup.dedupEntitled ?? true;

  const parent = setup.parent === undefined ? mockPropertiesParentDataset : setup.parent;
  datasets.clear();
  if (parent) {
    datasets.set(parent.id, parent);
  }
  let datasetId: string;
  if (setup.existing) {
    datasetId = parent ? `${parent.id}/child` : 'root';
    datasets.set(datasetId, setup.existing);
  } else {
    datasetId = parent?.id ?? 'root';
  }

  const spectator = datasetFormFactory({
    props: { params: { datasetId, isNew: !setup.existing } },
    providers: setupProviders,
  });
  const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  await spectator.fixture.whenStable();

  const tree = (): FieldTree<DatasetFormModel> => {
    return (spectator.component as unknown as { form: FieldTree<DatasetFormModel> }).form;
  };

  const toggleAdvanced = async (): Promise<void> => {
    spectator.component.footerActions.find((action) => action.testId === 'toggle-advanced')?.onClick();
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };

  if (!setup.existing && (setup.advanced ?? true)) {
    await toggleAdvanced();
  }

  return {
    spectator,
    loader,
    tree,
    model: () => tree()().value(),
    toggleAdvanced,
    save: async () => {
      const datasetApi = spectator.inject(DatasetApiService);
      spectator.component.submit();
      await spectator.fixture.whenStable();
      const call = setup.existing
        ? (datasetApi.updateDataset as jest.Mock).mock.lastCall?.[1]
        : (datasetApi.createDataset as jest.Mock).mock.lastCall?.[0];
      return JSON.parse(JSON.stringify(call)) as DatasetCreate | DatasetUpdate;
    },
  };
}
