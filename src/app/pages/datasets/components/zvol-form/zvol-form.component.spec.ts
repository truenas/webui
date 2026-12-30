// cspell:ignore ngneat snapshottask zvol volsize volblocksize pbkdf
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Provider } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonToggleHarness, TnCheckboxHarness, TnInputHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { tap } from 'rxjs/operators';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import {
  DatasetCaseSensitivity, DatasetRecordSize, DatasetSnapdev, DatasetSync, DatasetType,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting } from 'app/enums/deduplication-setting.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { EntitlementReason } from 'app/enums/entitlement-reason.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { ProductType } from 'app/enums/product-type.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { Dataset } from 'app/interfaces/dataset.interface';
import { EntitlementFacts } from 'app/interfaces/entitlement.interface';
import { SystemInfo } from 'app/interfaces/system-info.interface';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ZvolFormComponent } from 'app/pages/datasets/components/zvol-form/zvol-form.component';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ApiCallError } from 'app/services/errors/error.classes';
import { selectEntitlements } from 'app/store/entitlements/entitlements.selectors';
import { selectProductType } from 'app/store/system-info/system-info.selectors';

async function setTnInput(loader: HarnessLoader, label: string, value: string): Promise<void> {
  const control = await loader.getHarness(TnFormControlHarness.with({ label }));
  await control.setValue(value);
}

async function setTnCheckbox(loader: HarnessLoader, label: string, checked: boolean): Promise<void> {
  const checkbox = await loader.getHarness(TnCheckboxHarness.with({ label }));
  if (checked) {
    await checkbox.check();
  } else {
    await checkbox.uncheck();
  }
}

/** Opens a details-row editable and picks an option in its bare `tn-select`. */
async function setEditableSelect(details: DetailsTableHarness, label: string, option: string): Promise<void> {
  await (await details.getHarnessForItem(label, EditableHarness)).open();
  await (await details.getHarnessForItem(label, TnSelectHarness)).selectOption(option);
}

async function getSizeInput(loader: HarnessLoader): Promise<TnFormControlHarness> {
  return loader.getHarness(TnFormControlHarness.with({ label: 'Size' }));
}

/** What `zfs.resource.compression_choices` lists; the form shows the keys upper-cased. */
const compressionChoices = {
  off: 'off',
  lz4: 'lz4',
  gzip: 'gzip',
  zstd: 'zstd',
};

/**
 * The form reads the zvol and its parent through `DatasetApiService`, which is tested on its own; here it answers
 * each path with the rows `rowsFor` gives and hands back the saved record.
 */
function mockDatasetApi(
  rowsFor: (path: string) => Dataset[],
  saved: { created?: Partial<Dataset> | null; updated?: Partial<Dataset> | null } = {},
): Provider {
  return mockProvider(DatasetApiService, {
    loadDatasets: jest.fn((paths: string[]) => of(rowsFor(paths[0]))),
    createDataset: jest.fn(() => of(saved.created ?? null)),
    updateDataset: jest.fn(() => of(saved.updated ?? null)),
  });
}

describe('ZvolFormComponent', () => {
  let loader: HarnessLoader;
  let spectator: Spectator<ZvolFormComponent>;
  let mainDetails: DetailsTableHarness;

  const dataset = {
    id: 'test pool',
    type: DatasetType.Filesystem,
    name: 'test pool',
    pool: 'test pool',
    encrypted: false,
    children: [{ name: 'test pool/existing-child' }] as Dataset[],
    casesensitivity: { value: DatasetCaseSensitivity.Insensitive },
    deduplication: {
      parsed: 'off',
      rawvalue: 'off',
      value: 'OFF',
      source: ZfsPropertySource.Default,
    },
    sync: {
      parsed: 'standard',
      rawvalue: 'standard',
      value: 'STANDARD',
      source: ZfsPropertySource.Default,
    },
    compression: {
      parsed: 'lz4',
      rawvalue: 'lz4',
      value: 'LZ4',
      source: ZfsPropertySource.Local,
    },
    readonly: {
      parsed: false,
      rawvalue: 'off',
      value: 'OFF',
      source: ZfsPropertySource.Default,
    },
    key_format: {
      parsed: 'none',
      rawvalue: 'none',
      value: null,
      source: ZfsPropertySource.Default,
    },
    pbkdf2iters: {
      parsed: '0',
      rawvalue: '0',
      value: '0',
      source: ZfsPropertySource.Default,
    },
    snapdev: {
      parsed: 'hidden',
      rawvalue: 'hidden',
      value: 'HIDDEN',
      source: ZfsPropertySource.Default,
    },
    volblocksize: {
      parsed: 65536,
      rawvalue: '65536',
      value: '64K',
      source: ZfsPropertySource.Default,
    },
    volsize: {
      parsed: 65536,
      rawvalue: '65536',
      value: '64K',
      source: ZfsPropertySource.Default,
    },
  } as Dataset;

  const createComponent = createComponentFactory({
    component: ZvolFormComponent,
    providers: [
      mockApi([
        mockCall('zfs.resource.recommended_zvol_blocksize', '16K' as DatasetRecordSize),
        mockCall('zfs.resource.compression_choices', compressionChoices),
      ]),
      mockDatasetApi((path) => {
        if (path === 'parentId') {
          return [dataset];
        }

        return [{
          ...dataset,
          type: DatasetType.Volume,
        }];
      }, {
        created: { id: 'parentId/new zvol', name: 'parentId/new zvol' },
        updated: { id: 'zvolId', name: 'zvolId' },
      }),
      mockProvider(DialogService),
      ...ixFormTestingProviders(),
      mockAuth(),
      provideMockStore({
        initialState: {
          entitlements: { entitlements: {} },
          systemInfo: {
            // A new zvol waits for the edition; no license reads as Community.
            entitlementFacts: { license_type: null } as EntitlementFacts,
            systemInfo: {
              license: { features: [] },
            } as SystemInfo,
          },
        },
      }),
    ],
  });

  describe('adds a new zvol', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { params: { isNew: true, parentOrZvolId: 'parentId' } } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    });

    it('adds a new zvol when new form is saved', async () => {
      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '2 GiB');
      await setTnCheckbox(loader, 'Sparse', true);
      await setTnCheckbox(loader, 'Inherit (non-encrypted)', false);

      const passphraseToggle = await loader.getHarness(TnButtonToggleHarness.with({ label: 'Passphrase' }));
      await passphraseToggle.check();

      await setTnInput(loader, 'Passphrase', '12345678');
      await setTnInput(loader, 'Confirm Passphrase', '12345678');

      await (await mainDetails.getHarnessForItem('Comments', EditableHarness)).open();
      await (await mainDetails.getHarnessForItem('Comments', TnInputHarness)).setValue('comments text');
      await setEditableSelect(mainDetails, 'Sync', 'Standard');
      await setEditableSelect(mainDetails, 'Compression', 'LZ4');
      await setEditableSelect(mainDetails, 'ZFS Deduplication', 'Verify');
      await setEditableSelect(mainDetails, 'Read-only', 'On');
      await setEditableSelect(mainDetails, 'Snapdev', 'Visible');

      await setTnInput(loader, 'pbkdf2iters', '1400000');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).createDataset).toHaveBeenLastCalledWith({
        name: 'parentId/new zvol',
        comments: 'comments text',
        compression: 'LZ4',
        volsize: 2147483648,
        force_size: false,
        sync: DatasetSync.Standard,
        deduplication: DeduplicationSetting.Verify,
        sparse: true,
        volblocksize: '16K',
        readonly: OnOff.On,
        snapdev: DatasetSnapdev.Visible,
        inherit_encryption: false,
        encryption: true,
        encryption_options: {
          passphrase: '12345678',
          pbkdf2iters: 1400000,
        },
        type: DatasetType.Volume,
      });
      expect(closed).toHaveBeenCalledWith(expect.objectContaining({ id: 'parentId/new zvol' }));
    });

    it('creates a zvol encrypted with a key the user enters', async () => {
      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');
      await setTnCheckbox(loader, 'Inherit (non-encrypted)', false);

      // Key is the default type, and the key is generated unless the user unticks it.
      await setTnCheckbox(loader, 'Generate Key', false);
      expect(spectator.component.canSubmit()).toBe(false);
      await setTnInput(loader, 'Key', 'a'.repeat(64));

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).createDataset).toHaveBeenLastCalledWith(expect.objectContaining({
        inherit_encryption: false,
        encryption: true,
        encryption_options: {
          generate_key: false,
          key: 'a'.repeat(64),
        },
      }));
    });

    it('rejects a key that is not 64 characters long', async () => {
      await setTnCheckbox(loader, 'Inherit (non-encrypted)', false);
      await setTnCheckbox(loader, 'Generate Key', false);
      await setTnInput(loader, 'Key', 'short');

      expect(spectator.component.form.key().errors()).toEqual([expect.objectContaining({
        kind: 'exactLength',
        message: 'The length must be exactly 64 (current length: 5)',
      })]);
    });

    it('shows only the controls the chosen encryption needs', async () => {
      const labels = async (): Promise<string[]> => {
        const controls = await loader.getAllHarnesses(TnFormControlHarness);
        return Promise.all(controls.map((control) => control.getLabelText()));
      };
      expect(await labels()).not.toContain('Encryption');

      await setTnCheckbox(loader, 'Inherit (non-encrypted)', false);
      expect(await labels()).toEqual(expect.arrayContaining(['Encryption', 'Encryption Type', 'Generate Key']));
      expect(await labels()).not.toContain('Passphrase');

      await (await loader.getHarness(TnButtonToggleHarness.with({ label: 'Passphrase' }))).check();
      expect(await labels()).toEqual(expect.arrayContaining(['Passphrase', 'Confirm Passphrase', 'pbkdf2iters']));
      expect(await labels()).not.toContain('Generate Key');

      await setTnCheckbox(loader, 'Encryption', false);
      expect(await labels()).not.toContain('Encryption Type');
      expect(await labels()).not.toContain('Passphrase');
    });

    it('requires the passphrase confirmation to match', async () => {
      await setTnCheckbox(loader, 'Inherit (non-encrypted)', false);
      await (await loader.getHarness(TnButtonToggleHarness.with({ label: 'Passphrase' }))).check();
      await setTnInput(loader, 'Passphrase', '12345678');
      await setTnInput(loader, 'Confirm Passphrase', '87654321');

      expect(spectator.component.form.confirm_passphrase().errors()).toEqual([expect.objectContaining({
        kind: 'matchOther',
        message: 'Confirm Passphrase value must match Passphrase',
      })]);
    });

    it('still closes the panel when a save completes without a record', async () => {
      // `closed` is the only signal that tears the panel down, so an unexpected response must
      // still emit — falsy, which `FormSidePanelService` reads as a cancel — rather than leaving
      // the panel wedged open with no Save in flight.
      jest.spyOn(spectator.inject(DatasetApiService), 'createDataset').mockReturnValueOnce(of(undefined));

      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(closed).toHaveBeenCalledWith(undefined);
    });

    it('announces the created zvol – openers rely on the form for the success message', async () => {
      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Zvol «new zvol» created.');
    });

    it('does not allow creating zvol with existing name', async () => {
      await setTnInput(loader, 'Name', 'existing-child');
      await setTnInput(loader, 'Size', '1 GiB');

      expect(spectator.component.canSubmit()).toBe(false);
      expect(spectator.component.form.name().errors()).toEqual([
        expect.objectContaining({ kind: 'forbidden', message: 'The name "existing-child" is already in use.' }),
      ]);
    });

    it('does not allow creating zvol with existing name in different case on case-insensitive filesystem', async () => {
      await setTnInput(loader, 'Name', 'Existing-Child');
      await setTnInput(loader, 'Size', '1 GiB');

      expect(spectator.component.form.name().errors()).toEqual([
        expect.objectContaining({ kind: 'forbidden', message: 'The name "existing-child" is already in use.' }),
      ]);
    });

    it('does not allow creating zvol with zero size', async () => {
      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '0');

      expect(spectator.component.canSubmit()).toBe(false);
      expect(spectator.component.form().invalid()).toBe(true);
      expect(spectator.component.form.volsize().errors()).toEqual([
        expect.objectContaining({ kind: 'min', message: 'Minimum value is 1' }),
      ]);
    });
  });

  describe('deduplication visibility', () => {
    // overrideSelector mutates the module-singleton selectors, so reset them
    // afterwards to avoid leaking the enterprise/license state into other tests.
    afterEach(() => {
      spectator.inject(MockStore).resetSelectors();
    });

    async function setupVisibilityTest(isEntitled: boolean): Promise<void> {
      spectator = createComponent({ props: { params: { isNew: true, parentOrZvolId: 'parentId' } } });
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectEntitlements, isEntitled
        ? {}
        : {
            [EntitlementFeature.Dedup]: {
              entitled: false,
              reason: EntitlementReason.KeyMissing,
              message: "This system's license does not include the ZFS deduplication feature.",
            },
          });
      store$.refreshState();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    }

    it('shows deduplication when the system is entitled to DEDUP', async () => {
      await setupVisibilityTest(true);
      expect(Object.keys(await mainDetails.getValues())).toContain('ZFS Deduplication');
      expect(spectator.component.form.deduplication().required()).toBe(true);
    });

    it('hides deduplication when DEDUP is denied', async () => {
      await setupVisibilityTest(false);
      expect(Object.keys(await mainDetails.getValues())).not.toContain('ZFS Deduplication');
      // A hidden field skips its rules, so it never blocks submission.
      expect(spectator.component.form.deduplication().hidden()).toBe(true);
      expect(spectator.component.form.deduplication().valid()).toBe(true);
    });

    it('omits deduplication from the create payload when hidden', async () => {
      await setupVisibilityTest(false);
      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).createDataset).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ deduplication: expect.anything() }),
      );
    });
  });

  describe('sync default and warnings', () => {
    const syncProperty = (value: DatasetSync, source: ZfsPropertySource): Dataset['sync'] => ({
      parsed: value.toLowerCase(),
      rawvalue: value.toLowerCase(),
      value,
      source,
    });

    async function openForm(isNew: boolean, productType: ProductType, zvolSync?: Dataset['sync']): Promise<void> {
      spectator = createComponent({
        detectChanges: false,
        props: { params: { isNew, parentOrZvolId: isNew ? 'parentId' : 'pool/zvolId' } },
        providers: zvolSync
          ? [mockDatasetApi((path) => {
              if (path === 'pool') {
                return [dataset];
              }
              return [{
                ...dataset, id: 'pool/zvolId', name: 'pool/zvolId', type: DatasetType.Volume, sync: zvolSync,
              }];
            })]
          : [],
      });
      spectator.inject(MockStore).overrideSelector(selectProductType, productType);
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    }

    function answerSyncWarning(confirmed: boolean): jest.SpyInstance {
      return jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValue(of(confirmed));
    }

    const notAlwaysWarning = 'Writes may be faster, but a power or network failure can lose writes the client was told'
      + ' are saved. Always is recommended for VM and iSCSI storage.';
    const disabledWarning = expect.stringContaining('Disabled is not safe for production data.') as string;

    function getWarningIcon(): HTMLElement | null {
      return spectator.queryAll<HTMLButtonElement>('ix-details-item button')
        .find((button) => button.querySelector('tn-icon[name="alert"]')) ?? null;
    }

    afterEach(() => {
      spectator.inject(MockStore).resetSelectors();
    });

    it('pre-selects Always for a new zvol on Enterprise and sends it', async () => {
      await openForm(true, ProductType.Enterprise);
      expect((await mainDetails.getValues())['Sync']).toBe('Always');
      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();

      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).createDataset).toHaveBeenLastCalledWith(
        expect.objectContaining({ sync: DatasetSync.Always }),
      );
    });

    it('asks before Sync is moved off Always, more strongly for Disabled', async () => {
      await openForm(true, ProductType.Enterprise);
      const confirm = answerSyncWarning(true);

      await setEditableSelect(mainDetails, 'Sync', 'Inherit (standard)');
      expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({
        message: notAlwaysWarning, buttonText: 'Continue', buttonColor: 'primary',
      }));

      await setEditableSelect(mainDetails, 'Sync', 'Standard');
      expect(confirm).toHaveBeenCalledTimes(1);

      await setEditableSelect(mainDetails, 'Sync', 'Disabled');
      expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({
        message: disabledWarning, buttonText: 'Disable Sync', buttonColor: 'warn',
      }));

      await setEditableSelect(mainDetails, 'Sync', 'Always');
      expect(confirm).toHaveBeenCalledTimes(2);
    });

    it('puts the previous Sync back when the warning is cancelled', async () => {
      await openForm(true, ProductType.Enterprise);
      answerSyncWarning(false);

      await setEditableSelect(mainDetails, 'Sync', 'Disabled');
      await spectator.fixture.whenStable();

      expect(await (await mainDetails.getHarnessForItem('Sync', TnSelectHarness)).getDisplayText()).toBe('Always');
    });

    it('keeps Inherit for a new zvol outside Enterprise, and asks only for Disabled', async () => {
      await openForm(true, ProductType.CommunityEdition);
      expect((await mainDetails.getValues())['Sync']).toBe('Inherit (standard)');
      const confirm = answerSyncWarning(true);

      await setEditableSelect(mainDetails, 'Sync', 'Standard');
      expect(confirm).not.toHaveBeenCalled();

      await setEditableSelect(mainDetails, 'Sync', 'Disabled');
      expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ message: disabledWarning }));

      await setTnInput(loader, 'Name', 'new zvol');
      await setTnInput(loader, 'Size', '1 GiB');
      await setEditableSelect(mainDetails, 'Sync', 'Inherit (standard)');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).createDataset).toHaveBeenLastCalledWith(
        expect.not.objectContaining({ sync: expect.anything() }),
      );
    });

    it('leaves the sync of an existing zvol alone on Enterprise', async () => {
      await openForm(false, ProductType.Enterprise);
      expect((await mainDetails.getValues())['Sync']).toBe('Inherit (standard)');
      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
    });

    it('keeps a warning icon next to Sync while the choice is not the recommended one', async () => {
      await openForm(true, ProductType.Enterprise);
      answerSyncWarning(true);
      expect(getWarningIcon()).toBeNull();

      await setEditableSelect(mainDetails, 'Sync', 'Standard');
      expect(getWarningIcon()?.getAttribute('aria-label')).toBe(notAlwaysWarning);

      await setEditableSelect(mainDetails, 'Sync', 'Disabled');
      expect(getWarningIcon()?.getAttribute('aria-label')).toEqual(disabledWarning);

      await setEditableSelect(mainDetails, 'Sync', 'Always');
      expect(getWarningIcon()).toBeNull();
    });

    it('shows the warning icon for a zvol that already has Sync disabled, without asking', async () => {
      await openForm(false, ProductType.CommunityEdition, syncProperty(DatasetSync.Disabled, ZfsPropertySource.Local));

      expect(getWarningIcon()?.getAttribute('aria-label')).toEqual(disabledWarning);
      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
    });

    it('asks when an existing zvol is moved off Always', async () => {
      await openForm(false, ProductType.CommunityEdition, syncProperty(DatasetSync.Always, ZfsPropertySource.Local));
      expect((await mainDetails.getValues())['Sync']).toBe('Always');
      const confirm = answerSyncWarning(true);

      await setEditableSelect(mainDetails, 'Sync', 'Standard');
      expect(confirm).toHaveBeenLastCalledWith(expect.objectContaining({ message: notAlwaysWarning }));
    });
  });

  describe('adds a new zvol with encrypted parent', () => {
    let encryptedLoader: HarnessLoader;
    let encryptedSpectator: Spectator<ZvolFormComponent>;

    // Mock an encrypted parent dataset
    const encryptedParent = {
      ...dataset,
      encrypted: true,
      key_format: {
        value: EncryptionKeyFormat.Hex,
        parsed: 'hex',
        rawvalue: 'hex',
        source: ZfsPropertySource.Default,
      },
    } as Dataset;

    const createComponentWithEncryptedParent = createComponentFactory({
      component: ZvolFormComponent,
      providers: [
        mockApi([
          mockCall('zfs.resource.recommended_zvol_blocksize', '16K' as DatasetRecordSize),
          mockCall('zfs.resource.compression_choices', compressionChoices),
        ]),
        mockDatasetApi(() => [encryptedParent]),
        mockProvider(DialogService),
        ...ixFormTestingProviders(),
        mockAuth(),
      ],
    });

    beforeEach(async () => {
      encryptedSpectator = createComponentWithEncryptedParent({
        props: { params: { isNew: true, parentOrZvolId: 'parentId' } },
      });
      encryptedLoader = TestbedHarnessEnvironment.loader(encryptedSpectator.fixture);
      await encryptedSpectator.fixture.whenStable();
    });

    it('creates a zvol with inherited encryption when parent is encrypted', async () => {
      await setTnInput(encryptedLoader, 'Name', 'encrypted-zvol');
      await setTnInput(encryptedLoader, 'Size', '1 GiB');

      encryptedSpectator.component.submit();

      // Wait for the async operations to complete
      await encryptedSpectator.fixture.whenStable();

      const createCall = (encryptedSpectator.inject(DatasetApiService).createDataset as jest.Mock).mock.calls[0];

      expect(createCall).toBeDefined();
      expect(createCall[0]).toMatchObject({
        name: 'parentId/encrypted-zvol',
        type: DatasetType.Volume,
        inherit_encryption: true,
        // Should NOT include encryption field when inherit_encryption is true
      });
      expect(createCall[0].encryption).toBeUndefined(); // encryption should not be sent when inheriting
    });
  });

  describe('edits zvol', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { params: { isNew: false, parentOrZvolId: 'zvolId' } } });

      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    });

    it('shows values for the zvol when form opened for edit', async () => {
      const nameInput = await loader.getHarness(TnFormControlHarness.with({ label: 'Name' }));
      expect(await nameInput.getValue()).toBe('test pool');
      expect(await nameInput.isDisabled()).toBe(true);

      const forceSize = await loader.getHarness(TnCheckboxHarness.with({ label: 'Force size' }));
      expect(await forceSize.isChecked()).toBe(false);

      expect(await (await getSizeInput(loader)).getValue()).toBe('64 KiB');

      // An existing zvol's block size, sparseness and encryption are fixed, so they aren't offered.
      expect(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Sparse' }))).toBeNull();
      expect(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Inherit (non-encrypted)' }))).toBeNull();

      expect(await mainDetails.getValues()).toEqual({
        Comments: 'Not Set',
        Compression: 'LZ4',
        'Read-only': 'Inherit (off)',
        Snapdev: 'Inherit (hidden)',
        Sync: 'Inherit (standard)',
        'Use Metadata (Special) VDEVs': 'Inherit',
        'ZFS Deduplication': 'Inherit (off)',
      });
    });

    it('sends only changed properties when form opened for edit is saved', async () => {
      await setTnInput(loader, 'Size', '2 GiB');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).updateDataset).toHaveBeenLastCalledWith('zvolId', {
        volsize: 2147483648,
      });

      expect(closed).toHaveBeenCalledWith(expect.objectContaining({ id: 'zvolId' }));
    });

    it('announces the updated zvol – openers rely on the form for the success message', async () => {
      await setTnInput(loader, 'Size', '2 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Zvol «zvolId» updated.');
    });

    it('edits Comments on a single line and commits the edit on Enter', async () => {
      const editable = await mainDetails.getHarnessForItem('Comments', EditableHarness);
      await editable.open();

      // The API refuses a comment with a line break, so the editor must not be able to add one.
      expect(spectator.query('ix-editable textarea')).toBeNull();

      await (await mainDetails.getHarnessForItem('Comments', TnInputHarness)).setValue('a note');
      spectator.dispatchKeyboardEvent(spectator.query('ix-editable input')!, 'keydown', 'Enter');
      await spectator.fixture.whenStable();

      expect(await editable.isOpen()).toBe(false);
      expect(spectator.inject(DatasetApiService).updateDataset).not.toHaveBeenCalled();
    });

    function rejectUpdateWith(field: string, message: string): void {
      jest.spyOn(spectator.inject(DatasetApiService), 'updateDataset').mockReturnValueOnce(throwError(() => new ApiCallError({
        code: JsonRpcErrorCode.CallError,
        message: 'Validation error',
        data: {
          error: 11,
          errname: ApiErrorName.Validation,
          extra: [[field, message, 22]],
          trace: { class: 'ValidationErrors', formatted: '', repr: '' },
          reason: '',
        },
      } as ConstructorParameters<typeof ApiCallError>[0])));
    }

    it('shows the API error about Comments on the Comments field, not in a modal', async () => {
      rejectUpdateWith('data.user_properties.org.freenas:description', 'Value error, Line breaks are not allowed');
      const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal');

      await (await mainDetails.getHarnessForItem('Comments', EditableHarness)).open();
      await (await mainDetails.getHarnessForItem('Comments', TnInputHarness)).setValue('a note');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.component.form.comments().errors()).toEqual([
        expect.objectContaining({ message: 'Value error, Line breaks are not allowed' }),
      ]);
      expect(showErrorModal).not.toHaveBeenCalled();
    });

    // These fields can't show a pinned error (a bare select in `ix-editable`, Name disabled on edit).
    it.each([
      'data.properties.special_small_blocks',
      'data.properties.dedup',
      'data.path',
    ])('still shows an API error on %s in the error modal', async (field) => {
      rejectUpdateWith(field, 'Not allowed');
      const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal');

      await setTnInput(loader, 'Size', '2 GiB');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(showErrorModal).toHaveBeenCalledWith(new Error(`Validation errors:\n${field}: Not allowed`));
    });

    it('treats size change above 0.1% threshold as a change requiring alignment', async () => {
      // Set up a zvol with original size of 1 GiB (1073741824 bytes)
      (spectator.component as unknown as { originalVolsize: number }).originalVolsize = 1073741824;

      // Change size to 1.002 GiB (1075890585 bytes) - just above 0.1% threshold
      await setTnInput(loader, 'Size', '1.002 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const updateCall = (spectator.inject(DatasetApiService).updateDataset as jest.Mock).mock.calls[0];

      expect(updateCall).toBeDefined();
      // The size should be included in the payload and aligned to block size
      expect(updateCall[1].volsize).toBeDefined();
      // Should be aligned to 64K block size: 1075890585 + (65536 - 1075890585 % 65536) = 1075904512
      expect(updateCall[1].volsize).toBe(1075904512);
    });

    it('preserves original size when change is below 0.1% threshold', async () => {
      // Set up a zvol with original size of 1 GiB (1073741824 bytes)
      (spectator.component as unknown as { originalVolsize: number }).originalVolsize = 1073741824;

      // Change size to 1.0001 GiB (1073848893 bytes) - below 0.1% threshold
      // This simulates formatter precision causing small rounding
      await setTnInput(loader, 'Size', '1.0001 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const updateCall = (spectator.inject(DatasetApiService).updateDataset as jest.Mock).mock.calls[0];

      expect(updateCall).toBeDefined();
      // Should use original volsize to avoid precision loss
      expect(updateCall[1].volsize).toBe(1073741824);
    });
  });

  describe('Use Metadata (Special) VDEVs', () => {
    beforeEach(async () => {
      spectator = createComponent({
        props: { params: { isNew: true, parentOrZvolId: 'parentId' } },
        providers: [
          mockApi([
            mockCall('zfs.resource.recommended_zvol_blocksize', '16K'),
            mockCall('zfs.resource.compression_choices', compressionChoices),
          ]),
          mockDatasetApi(() => [dataset], { created: { id: 'parentId/zvol1' } }),
          mockProvider(DialogService),
          ...ixFormTestingProviders(),
          mockProvider(ErrorHandlerService, {
            withErrorHandler: () => tap(),
          }),
        ],
      });

      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    });

    it('does not send special_small_block_size when set to Inherit', async () => {
      await setTnInput(loader, 'Name', 'zvol1');
      await setTnInput(loader, 'Size', '1 GiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const callArgs = (spectator.inject(DatasetApiService).createDataset as jest.Mock).mock.calls[0];
      const payload = callArgs[0];

      expect(payload.special_small_block_size).toBeUndefined();
    });

    it('sends 0 when set to Off', async () => {
      await setTnInput(loader, 'Name', 'zvol1');
      await setTnInput(loader, 'Size', '1 GiB');

      await setEditableSelect(mainDetails, 'Use Metadata (Special) VDEVs', 'Off');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const callArgs = (spectator.inject(DatasetApiService).createDataset as jest.Mock).mock.calls[0];
      const payload = callArgs[0];

      expect(payload.special_small_block_size).toBe(0);
    });

    it('sends 16 MiB when set to On but not customized', async () => {
      await setTnInput(loader, 'Name', 'zvol1');
      await setTnInput(loader, 'Size', '1 GiB');

      await setEditableSelect(mainDetails, 'Use Metadata (Special) VDEVs', 'On');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const callArgs = (spectator.inject(DatasetApiService).createDataset as jest.Mock).mock.calls[0];
      const payload = callArgs[0];

      expect(payload.special_small_block_size).toBe(16777216); // 16 MiB in bytes
    });

    it('sends custom value when specified', async () => {
      await setTnInput(loader, 'Name', 'zvol1');
      await setTnInput(loader, 'Size', '1 GiB');

      await setEditableSelect(mainDetails, 'Use Metadata (Special) VDEVs', 'On');
      // Turning it on fills the threshold with the default, which the user then replaces.
      const threshold = await loader.getHarness(TnFormControlHarness.with({ label: 'Threshold' }));
      expect(await threshold.getValue()).toBe('16 MiB');
      await threshold.setValue('256 KiB');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const callArgs = (spectator.inject(DatasetApiService).createDataset as jest.Mock).mock.calls[0];
      const payload = callArgs[0];

      expect(payload.special_small_block_size).toBe(262144);
    });

    // Note: Editing zvol form value reading tests are not included here due to complexity
    // of mocking dual async API calls (zvol + parent dataset queries). The core logic for
    // reading special_small_block_size values is identical to dataset form and is fully
    // tested in other-options-section.component.spec.ts (see "editing existing dataset" tests).
    // The zvol payload generation is tested above in creation tests.
  });

  describe('readonly and volsize interaction', () => {
    const onOff = (value: OnOff, source: ZfsPropertySource): Dataset['readonly'] => ({
      parsed: value === OnOff.On,
      rawvalue: value === OnOff.On ? 'on' : 'off',
      value,
      source,
    });

    async function editZvol(zvolReadonly: Dataset['readonly'], parentReadonly: OnOff): Promise<void> {
      spectator = createComponent({
        props: { params: { isNew: false, parentOrZvolId: 'pool/zvolId' } },
        providers: [
          mockDatasetApi((path) => {
            if (path === 'pool') {
              return [{ ...dataset, readonly: onOff(parentReadonly, ZfsPropertySource.Local) }];
            }
            return [{
              ...dataset, id: 'pool/zvolId', name: 'pool/zvolId', type: DatasetType.Volume, readonly: zvolReadonly,
            }];
          }, { updated: { id: 'pool/zvolId', name: 'pool/zvolId' } }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
      mainDetails = await loader.getHarness(DetailsTableHarness);
    }

    async function isSizeDisabled(): Promise<boolean> {
      return await (await getSizeInput(loader)).isDisabled() as boolean;
    }

    function getWarning(): HTMLElement | null {
      return spectator.query('.volsize-warning');
    }

    it('locks size when the zvol is read-only, without a warning', async () => {
      await editZvol(onOff(OnOff.On, ZfsPropertySource.Local), OnOff.Off);

      expect(await isSizeDisabled()).toBe(true);
      expect(getWarning()).toBeNull();
    });

    it('leaves size editable when the zvol is not read-only', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Local), OnOff.Off);

      expect(await isSizeDisabled()).toBe(false);
    });

    it('locks size with a warning while read-only is toggled, and unlocks it when toggled back', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Local), OnOff.Off);

      await setEditableSelect(mainDetails, 'Read-only', 'On');
      expect(await isSizeDisabled()).toBe(true);
      expect(getWarning()).toHaveText('Size cannot be changed when read-only is toggled.');

      await setEditableSelect(mainDetails, 'Read-only', 'Off');
      expect(await isSizeDisabled()).toBe(false);
      expect(getWarning()).toBeNull();
    });

    it('does not send volsize in payload when readonly is toggled', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Local), OnOff.Off);
      await setTnInput(loader, 'Size', '2 GiB');
      await setEditableSelect(mainDetails, 'Read-only', 'On');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(DatasetApiService).updateDataset).toHaveBeenLastCalledWith('pool/zvolId', {
        readonly: OnOff.On,
      });
    });

    it('locks size without a warning when the zvol inherits read-only on', async () => {
      await editZvol(onOff(OnOff.On, ZfsPropertySource.Inherited), OnOff.On);

      expect(await isSizeDisabled()).toBe(true);
      expect(getWarning()).toBeNull();
    });

    it('leaves size editable when the zvol inherits read-only off', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Inherited), OnOff.Off);

      expect(await isSizeDisabled()).toBe(false);
    });

    it('does not lock size when changing from Off to Inherit (off)', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Local), OnOff.Off);

      await setEditableSelect(mainDetails, 'Read-only', 'Inherit (off)');

      expect(await isSizeDisabled()).toBe(false);
      expect(getWarning()).toBeNull();
    });

    it('keeps size locked without a warning when changing from On to Inherit (on)', async () => {
      await editZvol(onOff(OnOff.On, ZfsPropertySource.Local), OnOff.On);

      await setEditableSelect(mainDetails, 'Read-only', 'Inherit (on)');

      expect(await isSizeDisabled()).toBe(true);
      expect(getWarning()).toBeNull();
    });

    it('locks size with a warning when changing from Off to Inherit (on)', async () => {
      await editZvol(onOff(OnOff.Off, ZfsPropertySource.Local), OnOff.On);

      await setEditableSelect(mainDetails, 'Read-only', 'Inherit (on)');

      expect(await isSizeDisabled()).toBe(true);
      expect(getWarning()).toBeTruthy();
    });
  });
});
