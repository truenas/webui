import { TnFormSectionHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { AclMode } from 'app/enums/acl-type.enum';
import {
  DatasetAclType, DatasetCaseSensitivity, DatasetChecksum, DatasetSnapdev,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting } from 'app/enums/deduplication-setting.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset } from 'app/interfaces/dataset.interface';
import { ZfsProperty } from 'app/interfaces/zfs-property.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  DatasetFormSetup, DatasetFormTestbed, mockPropertiesChildDataset, mockPropertiesParentDataset, setupDatasetForm,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';
import {
  OtherOptionsSectionComponent,
} from 'app/pages/datasets/components/dataset-form/sections/other-options-section/other-options-section.component';

describe('OtherOptionsSectionComponent', () => {
  let testbed: DatasetFormTestbed;

  const getField = (label: string): Promise<TnFormControlHarness> => {
    return testbed.loader.getHarness(TnFormControlHarness.with({ label }));
  };
  const hasField = (label: string): Promise<boolean> => {
    return testbed.loader.hasHarness(TnFormControlHarness.with({ label }));
  };
  const getValue = async (label: string): Promise<unknown> => (await getField(label)).getValue();
  const setValue = async (label: string, value: unknown): Promise<void> => {
    await (await getField(label)).setValue(value);
  };
  const otherOptions = (): DatasetFormTestbed['tree'] extends () => infer T ? T : never => testbed.tree();
  const dialog = (): DialogService => testbed.spectator.inject(DialogService);

  /** A new dataset under the parent, in advanced mode, with a name so it can be saved. */
  async function setUpCreate(setup: DatasetFormSetup = {}): Promise<void> {
    testbed = await setupDatasetForm(setup);
    await setValue('Name', 'new');
  }

  /** Unticks the shares a preset offers, so saving doesn't wait on the SMB name check. */
  async function skipShares(): Promise<void> {
    for (const label of ['Create SMB Share', 'Create NFS Share']) {
      if (await hasField(label)) {
        await setValue(label, false);
      }
    }
  }

  function editing(overrides: Partial<Dataset> = {}): Dataset {
    return { ...mockPropertiesChildDataset, ...overrides } as Dataset;
  }

  describe('basic options', () => {
    it('hides section in Basic mode', async () => {
      testbed = await setupDatasetForm({ advanced: false });

      expect(await testbed.loader.getAllHarnesses(TnFormSectionHarness.with({ ancestor: 'ix-other-options-section' })))
        .toHaveLength(0);
    });
  });

  describe('editing existing dataset', () => {
    it('shows form values when editing an existing dataset', async () => {
      testbed = await setupDatasetForm({ existing: editing() });

      expect(await getValue('Comments')).toBe('');
      expect(await getValue('Compression Level')).toBe('LZJB');
      expect(await getValue('Enable Atime')).toBe('Inherit (Off)');
      expect(await getValue('Sync')).toBe('Inherit (Standard)');
      expect(await getValue('ZFS Deduplication')).toBe('Inherit (Off)');
      expect(await getValue('Case Sensitivity')).toBe('Sensitive');
      expect(await getValue('Checksum')).toBe('SHA256');
      expect(await getValue('Read-only')).toBe('Off');
      expect(await getValue('Exec')).toBe('Inherit (On)');
      expect(await getValue('Snapshot Directory')).toBe('Inherit (Hidden)');
      expect(await getValue('Snapdev')).toBe('Hidden');
      expect(await getValue('Copies')).toBe('Inherit (1)');
      expect(await getValue('Record Size')).toBe('Inherit (128K)');
      expect(await getValue('ACL Type')).toBe('POSIX');
      expect(await getValue('ACL Mode')).toBe('Discard');
      expect(await getValue('Use Metadata (Special) VDEVs')).toBe('Inherit (0)');
    });

    it('locks Case Sensitivity, which cannot change after creation', async () => {
      testbed = await setupDatasetForm({ existing: editing() });

      expect(otherOptions().otherOptions.casesensitivity().disabled()).toBe(true);
    });

    it('sends the update payload, without Case Sensitivity', async () => {
      testbed = await setupDatasetForm({ existing: editing() });

      expect(await testbed.save()).toEqual({
        comments: '',
        atime: inherit,
        compression: 'LZJB',
        sync: inherit,
        checksum: 'SHA256',
        copies: inherit,
        deduplication: inherit,
        exec: inherit,
        readonly: OnOff.Off,
        recordsize: inherit,
        snapdev: DatasetSnapdev.Hidden,
        snapdir: inherit,
        special_small_block_size: inherit,
        aclmode: AclMode.Discard,
        acltype: DatasetAclType.Posix,
      });
    });

    it('sends a value picked for copies and snapdir, and Inherit when picked back', async () => {
      testbed = await setupDatasetForm({ existing: editing() });

      await setValue('Copies', '2');
      await setValue('Snapshot Directory', 'Visible');
      expect(await testbed.save()).toEqual(expect.objectContaining({ copies: 2, snapdir: 'VISIBLE' }));

      await setValue('Copies', 'Inherit (1)');
      await setValue('Snapshot Directory', 'Inherit (Hidden)');
      expect(await testbed.save()).toEqual(expect.objectContaining({ copies: inherit, snapdir: inherit }));
    });

    it('loads a local comment', async () => {
      testbed = await setupDatasetForm({
        existing: editing({
          user_properties: {
            comments: {
              parsed: 'mine', rawvalue: 'mine', value: 'mine', source: ZfsPropertySource.Local,
            },
          } as Record<string, ZfsProperty<string>>,
        }),
      });

      expect(await getValue('Comments')).toBe('mine');
    });

    it('takes copies as a number for a pool\'s root dataset, which has no parent', async () => {
      testbed = await setupDatasetForm({ existing: editing(), parent: null });

      expect(testbed.model().otherOptions.copies).toBe(1);
    });

    it('takes a locally set copies value as it is', async () => {
      testbed = await setupDatasetForm({
        existing: editing({ copies: { value: '2', parsed: 2, source: ZfsPropertySource.Local } as Dataset['copies'] }),
      });

      expect(testbed.model().otherOptions.copies).toBe(2);
    });

    it('locks ACL Type and ACL Mode on a pool\'s root dataset, and leaves them out of the payload', async () => {
      testbed = await setupDatasetForm({ existing: editing(), parent: null });

      expect(otherOptions().otherOptions.acltype().disabled()).toBe(true);
      expect(otherOptions().otherOptions.aclmode().disabled()).toBe(true);

      const payload = await testbed.save();
      expect(payload).not.toHaveProperty('acltype');
      expect(payload).not.toHaveProperty('aclmode');
    });

    it('switches a loaded deduplicated SHA256 checksum to SHA512, and says so', async () => {
      testbed = await setupDatasetForm({
        existing: editing({
          deduplication: { value: DeduplicationSetting.On, source: ZfsPropertySource.Local } as Dataset['deduplication'],
        }),
      });

      expect(testbed.model().otherOptions.checksum).toBe(DatasetChecksum.Sha512);
      expect(dialog().confirm).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Default Checksum Warning',
        message: helptextDatasetForm.deduplicationChecksumWarning,
      }));
    });
  });

  describe('creating a new dataset', () => {
    it('shows default values inherited from the parent', async () => {
      await setUpCreate();

      expect(await getValue('Comments')).toBe('');
      expect(await getValue('Sync')).toBe('Inherit (Standard)');
      expect(await getValue('Compression Level')).toBe('Inherit (LZJB)');
      expect(await getValue('Enable Atime')).toBe('Inherit (Off)');
      expect(await getValue('ZFS Deduplication')).toBe('Inherit (Off)');
      expect(await getValue('Case Sensitivity')).toBe('Sensitive');
      expect(await getValue('Checksum')).toBe('Inherit (On)');
      expect(await getValue('ACL Mode')).toBe('Inherit');
      expect(await getValue('ACL Type')).toBe('Inherit');
      expect(await getValue('Copies')).toBe('Inherit (1)');
      expect(await getValue('Exec')).toBe('Inherit (On)');
      expect(await getValue('Use Metadata (Special) VDEVs')).toBe('Inherit (0)');
      expect(await getValue('Read-only')).toBe('Inherit (Off)');
      expect(await getValue('Record Size')).toBe('Inherit (128K)');
      expect(await getValue('Snapdev')).toBe('Inherit (Hidden)');
      expect(await getValue('Snapshot Directory')).toBe('Inherit (Hidden)');
    });

    it('sends Inherit for ACL Mode while ACL Type inherits, and the rest as picked', async () => {
      await setUpCreate();

      expect(await testbed.save()).toEqual(expect.objectContaining({
        acltype: DatasetAclType.Inherit,
        aclmode: AclMode.Inherit,
        casesensitivity: DatasetCaseSensitivity.Sensitive,
        copies: inherit,
        snapdir: inherit,
        special_small_block_size: inherit,
      }));
    });

    it('preserves an explicit Case Sensitivity choice when the dataset preset is changed', async () => {
      await setUpCreate();
      await setValue('Dataset Preset', 'Apps');

      await setValue('Case Sensitivity', 'Insensitive');

      // Changing the preset must not silently discard the user's explicit choice.
      await setValue('Dataset Preset', 'Multiprotocol');

      expect(await getValue('Case Sensitivity')).toBe('Insensitive');
      await skipShares();
      expect(await testbed.save()).toEqual(expect.objectContaining({
        casesensitivity: DatasetCaseSensitivity.Insensitive,
      }));
    });

    it('applies the preset Case Sensitivity default when the user has not changed it', async () => {
      await setUpCreate();

      // SMB forces case-insensitive; switching to a non-SMB preset restores the Sensitive default.
      await setValue('Dataset Preset', 'SMB');
      expect(await getValue('Case Sensitivity')).toBe('Insensitive');
      expect(otherOptions().otherOptions.casesensitivity().disabled()).toBe(true);

      await setValue('Dataset Preset', 'Apps');
      expect(await getValue('Case Sensitivity')).toBe('Sensitive');
      expect(otherOptions().otherOptions.casesensitivity().disabled()).toBe(false);
    });

    it('preserves an explicit ACL Mode choice when the dataset preset is changed', async () => {
      await setUpCreate();
      await setValue('Dataset Preset', 'Apps');

      await setValue('ACL Mode', 'Restricted');

      // Changing the preset must not silently discard the user's explicit choice.
      await setValue('Dataset Preset', 'Multiprotocol');

      expect(await getValue('ACL Mode')).toBe('Restricted');
    });

    it('applies the preset ACL Mode default when the user has not changed it', async () => {
      await setUpCreate();

      // SMB forces Restricted; switching to a non-SMB preset restores the Passthrough default.
      await setValue('Dataset Preset', 'SMB');
      expect(await getValue('ACL Mode')).toBe('Restricted');
      expect(otherOptions().otherOptions.aclmode().disabled()).toBe(true);

      await setValue('Dataset Preset', 'Apps');
      expect(await getValue('ACL Mode')).toBe('Passthrough');
    });

    it('leaves the locked SMB preset fields out, so ACL Mode goes as Inherit with ACL Type', async () => {
      await setUpCreate();
      await setValue('Dataset Preset', 'SMB');
      await skipShares();

      const payload = await testbed.save();
      expect(payload).not.toHaveProperty('casesensitivity');
      expect(payload).toEqual(expect.objectContaining({ aclmode: AclMode.Inherit, acltype: DatasetAclType.Inherit }));
    });

    it('shows warning if user selects "Sync" as Disabled', async () => {
      await setUpCreate();

      await setValue('Sync', 'Disabled');

      expect(dialog().confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Warning',
          message: helptextDatasetForm.disabledSyncWarning,
        }),
      );
    });
  });

  describe('ACL type', () => {
    it('shows a warning the first time ACL type is changed', async () => {
      await setUpCreate();

      await setValue('ACL Type', 'SMB/NFSv4');
      await setValue('ACL Type', 'POSIX');

      expect(dialog().warn).toHaveBeenCalledTimes(1);
      expect(dialog().warn).toHaveBeenCalledWith(
        'ACL Types & ACL Modes',
        helptextDatasetForm.aclTypeChangeWarning,
      );
    });

    it('updates ACL mode when ACL type is changed', async () => {
      await setUpCreate();
      const aclMode = (): ReturnType<typeof testbed.tree>['otherOptions']['aclmode'] => testbed.tree().otherOptions.aclmode;

      await setValue('ACL Type', 'SMB/NFSv4');
      expect(await getValue('ACL Mode')).toBe('Passthrough');
      expect(aclMode()().disabled()).toBe(false);

      await setValue('ACL Type', 'POSIX');
      expect(await getValue('ACL Mode')).toBe('Discard');
      expect(aclMode()().disabled()).toBe(true);

      await setValue('ACL Type', 'Inherit');
      expect(await getValue('ACL Mode')).toBe('Inherit');
      expect(aclMode()().disabled()).toBe(true);
    });

    it('does not lock a mismatched ACL type & mode on edit, so the user can fix it', async () => {
      testbed = await setupDatasetForm({
        existing: editing({
          acltype: { value: DatasetAclType.Posix } as ZfsProperty<DatasetAclType, string>,
          aclmode: { value: AclMode.Passthrough } as ZfsProperty<AclMode, string>,
        }),
      });

      expect(await getValue('ACL Mode')).toBe('Passthrough');
      expect(testbed.tree().otherOptions.aclmode().disabled()).toBe(false);
      expect(await getValue('ACL Type')).toBe('POSIX');
      expect(testbed.tree().otherOptions.acltype().disabled()).toBe(false);
    });
  });

  describe('ZFS Deduplication', () => {
    it('shows a warning when deduplication is enabled', async () => {
      await setUpCreate();

      await setValue('ZFS Deduplication', 'On');

      expect(dialog().confirm).toHaveBeenCalledWith(
        expect.objectContaining({ message: helptextDatasetForm.deduplicationWarning }),
      );
      expect(testbed.model().otherOptions.deduplication).toBe(DeduplicationSetting.On);
    });

    it('goes back to Inherit when the warning is declined', async () => {
      await setUpCreate();
      jest.mocked(dialog().confirm).mockReturnValueOnce(of(false));

      await setValue('ZFS Deduplication', 'On');

      expect(testbed.model().otherOptions.deduplication).toBe(inherit);
    });

    it('switches a SHA256 checksum to SHA512 once deduplication is confirmed, and says so once', async () => {
      await setUpCreate();
      await setValue('Checksum', 'SHA256');

      await setValue('ZFS Deduplication', 'On');

      // SHA512 isn't among the mocked checksum choices, so read the model rather than the select.
      expect(testbed.model().otherOptions.checksum).toBe(DatasetChecksum.Sha512);
      expect(dialog().confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Default Checksum Warning' }));

      jest.mocked(dialog().confirm).mockClear();
      await setValue('Checksum', 'SHA256');
      await setValue('ZFS Deduplication', 'Verify');

      expect(dialog().confirm).not.toHaveBeenCalledWith(expect.objectContaining({ title: 'Default Checksum Warning' }));
      expect(testbed.spectator.query('ix-warning')).toExist();
    });

    it('shows the deduplication field when the system is entitled to DEDUP', async () => {
      await setUpCreate();

      expect(await hasField('ZFS Deduplication')).toBe(true);
    });

    it('hides the deduplication field when DEDUP is denied', async () => {
      await setUpCreate({ dedupEntitled: false });

      expect(await hasField('ZFS Deduplication')).toBe(false);
    });
  });

  describe('recordsize warning', () => {
    it('shows a recordsize warning and switches to advanced mode when selected recordsize is less than recommended', async () => {
      await setUpCreate();
      const section = testbed.spectator.query(OtherOptionsSectionComponent)!;
      jest.spyOn(section.advancedModeChange, 'emit');

      await setValue('Record Size', '64K');

      expect(testbed.spectator.query('.recordsize-warning')).toExist();
      expect(section.advancedModeChange.emit).toHaveBeenCalled();
    });
  });

  describe('Use Metadata (Special) VDEVs', () => {
    it('sends inherit when set to Inherit', async () => {
      await setUpCreate();

      expect(await testbed.save()).toEqual(expect.objectContaining({ special_small_block_size: inherit }));
    });

    it('sends 0 when set to Off', async () => {
      await setUpCreate();

      await setValue('Use Metadata (Special) VDEVs', 'Off');

      expect(await testbed.save()).toEqual(expect.objectContaining({ special_small_block_size: 0 }));
    });

    it('shows the threshold at 16 MiB when set to On, and sends it', async () => {
      await setUpCreate();

      await setValue('Use Metadata (Special) VDEVs', 'On');

      expect(await hasField('Threshold')).toBe(true);
      expect(testbed.model().otherOptions.special_small_block_size_custom).toBe(16777216);
      const payload = await testbed.save();
      expect(payload).toEqual(expect.objectContaining({ special_small_block_size: 16777216 }));
      expect(payload).not.toHaveProperty('special_small_block_size_custom');
    });

    it('sends custom value when specified', async () => {
      await setUpCreate();

      await setValue('Use Metadata (Special) VDEVs', 'On');
      await setValue('Threshold', '128 KiB');

      expect(await testbed.save()).toEqual(expect.objectContaining({ special_small_block_size: 131072 }));
    });

    it('rejects a threshold over 16 MiB', async () => {
      await setUpCreate();

      await setValue('Use Metadata (Special) VDEVs', 'On');
      await setValue('Threshold', '32 MiB');

      expect(testbed.tree().otherOptions.special_small_block_size_custom().errors())
        .toEqual([expect.objectContaining({ kind: 'max' })]);
      expect(testbed.spectator.component.canSubmit()).toBe(false);
    });

    describe('editing existing dataset', () => {
      const withSpecial = (value: string): Dataset => editing({
        special_small_block_size: { value, source: ZfsPropertySource.Local } as Dataset['special_small_block_size'],
      });

      it('shows Off when existing dataset has special_small_block_size set to 0', async () => {
        testbed = await setupDatasetForm({ existing: withSpecial('0') });

        expect(testbed.model().otherOptions.special_small_block_size).toBe(OnOff.Off);
      });

      it('shows On with custom value when existing dataset has special_small_block_size set to 128K', async () => {
        testbed = await setupDatasetForm({ existing: withSpecial('131072') });

        expect(testbed.model().otherOptions.special_small_block_size).toBe(OnOff.On);
        expect(testbed.model().otherOptions.special_small_block_size_custom).toBe(131072);
      });

      it('sends inherit when changing from local value to Inherit', async () => {
        testbed = await setupDatasetForm({ existing: withSpecial('131072') });

        await setValue('Use Metadata (Special) VDEVs', 'Inherit (0)');

        expect(await testbed.save()).toEqual(expect.objectContaining({ special_small_block_size: inherit }));
      });

      it('shows On when existing dataset has special_small_block_size = 16 MiB (default)', async () => {
        testbed = await setupDatasetForm({ existing: withSpecial(String(16 * 1024 * 1024)) });

        expect(testbed.model().otherOptions.special_small_block_size).toBe(OnOff.On);
        expect(testbed.model().otherOptions.special_small_block_size_custom).toBe(16777216);
      });
    });

    describe('when tiering is enabled', () => {
      it('hides the Use Metadata (Special) VDEVs field', async () => {
        await setUpCreate({ tierEnabled: true });

        expect(await hasField('Use Metadata (Special) VDEVs')).toBe(false);
      });

      it('omits special_small_block_size and special_small_block_size_custom from the payload', async () => {
        testbed = await setupDatasetForm({ existing: { ...mockPropertiesChildDataset } as Dataset, tierEnabled: true });

        const payload = await testbed.save();
        expect(payload).not.toHaveProperty('special_small_block_size');
        expect(payload).not.toHaveProperty('special_small_block_size_custom');
      });
    });
  });

  it('builds options with Inherit from the parent it is given', async () => {
    await setUpCreate({ parent: { ...mockPropertiesParentDataset, sync: { value: 'ALWAYS' } } as Dataset });

    expect(await getValue('Sync')).toBe('Inherit (Always)');
  });
});
