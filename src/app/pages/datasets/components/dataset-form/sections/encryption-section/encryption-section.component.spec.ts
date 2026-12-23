import { TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { DatasetEncryptionType } from 'app/enums/dataset.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { Dataset } from 'app/interfaces/dataset.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  DatasetFormTestbed, mockPropertiesParentDataset, setupDatasetForm,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';

describe('EncryptionSectionComponent', () => {
  let testbed: DatasetFormTestbed;

  const keyEncryptedDataset = {
    ...mockPropertiesParentDataset,
    encrypted: true,
    key_format: { value: EncryptionKeyFormat.Hex },
  } as Dataset;
  const passphraseEncryptedDataset = {
    ...mockPropertiesParentDataset,
    encrypted: true,
    key_format: { value: EncryptionKeyFormat.Passphrase },
  } as Dataset;

  const getCheckbox = (label: string | RegExp): Promise<TnCheckboxHarness> => {
    return testbed.loader.getHarness(TnCheckboxHarness.with({ ancestor: 'ix-encryption-section', label }));
  };
  const getField = (label: string): Promise<TnFormControlHarness> => {
    return testbed.loader.getHarness(TnFormControlHarness.with({ ancestor: 'ix-encryption-section', label }));
  };
  const hasField = (label: string): Promise<boolean> => {
    return testbed.loader.hasHarness(TnFormControlHarness.with({ ancestor: 'ix-encryption-section', label }));
  };

  async function setUp(parent: Dataset = mockPropertiesParentDataset): Promise<void> {
    testbed = await setupDatasetForm({ parent });
    await (await testbed.loader.getHarness(TnFormControlHarness.with({ label: 'Name' }))).setValue('new');
  }

  /** Unticks Inherit, whose label names the parent's encryption. */
  async function stopInheriting(): Promise<void> {
    await (await getCheckbox(/^Inherit/)).uncheck();
  }

  describe('inheriting encryption', () => {
    it('says the parent is not encrypted in the Inherit label', async () => {
      await setUp();
      expect(await (await getCheckbox('Inherit (non-encrypted)')).isChecked()).toBe(true);
    });

    it('says the parent is encrypted in the Inherit label', async () => {
      await setUp(keyEncryptedDataset);
      expect(await (await getCheckbox('Inherit (encrypted)')).isChecked()).toBe(true);
    });

    it('does not show other encryption fields when Inherit is true', async () => {
      await setUp();

      const checkboxes = await testbed.loader.getAllHarnesses(TnCheckboxHarness.with({ ancestor: 'ix-encryption-section' }));
      expect(checkboxes).toHaveLength(1);
      expect(await testbed.loader.getAllHarnesses(TnSelectHarness.with({ ancestor: 'ix-encryption-section' })))
        .toHaveLength(0);
    });

    it('is not shown in basic mode, but still part of the create', async () => {
      testbed = await setupDatasetForm({ advanced: false });

      expect(await testbed.loader.hasHarness(TnCheckboxHarness.with({ ancestor: 'ix-encryption-section' })))
        .toBe(false);
      expect(testbed.tree().encryption().hidden()).toBe(false);
    });

    it('is not part of an edit', async () => {
      testbed = await setupDatasetForm({ existing: { ...mockPropertiesParentDataset, id: 'root/parent/child' } as Dataset });

      expect(testbed.spectator.query('ix-encryption-section')).not.toExist();
      expect(testbed.tree().encryption().hidden()).toBe(true);
    });
  });

  describe('not inheriting encryption', () => {
    it('shows Encryption Type select when parent is key encrypted', async () => {
      await setUp(keyEncryptedDataset);
      await stopInheriting();

      expect(await (await getField('Encryption Type')).getValue()).toBe('Key');
    });

    it('switches to passphrase and hides Encryption Type when parent is passphrase encrypted', async () => {
      await setUp(passphraseEncryptedDataset);
      await stopInheriting();

      expect(await hasField('Encryption Type')).toBe(false);
      expect(testbed.model().encryption.encryption_type).toBe(DatasetEncryptionType.Passphrase);
      expect(await hasField('Passphrase')).toBe(true);
    });

    it('locks the Encryption checkbox when the parent is encrypted', async () => {
      await setUp(keyEncryptedDataset);
      await stopInheriting();

      expect(await (await getCheckbox('Encryption')).isDisabled()).toBe(true);
    });
  });

  describe('key encryption', () => {
    beforeEach(async () => {
      await setUp();
      await stopInheriting();
    });

    it('shows Key specific fields when Key encryption is used', async () => {
      expect(await (await getCheckbox('Encryption')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Generate Key')).isChecked()).toBe(true);
      expect(await (await getField('Encryption Type')).getValue()).toBe('Key');
      expect(await hasField('Key')).toBe(false);
    });

    it('shows Key field when Generate Key checkbox is unticked', async () => {
      await (await getCheckbox('Generate Key')).uncheck();

      expect(await (await getField('Key')).getValue()).toBe('');
    });

    it('requires a key of exactly 64 characters', async () => {
      await (await getCheckbox('Generate Key')).uncheck();
      await (await getField('Key')).setValue('short');

      expect(testbed.tree().encryption.key().errors()).toEqual([expect.objectContaining({ kind: 'exactLength' })]);
      expect(testbed.spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('passphrase encryption', () => {
    beforeEach(async () => {
      await setUp();
      await stopInheriting();
      await (await getField('Encryption Type')).setValue('Passphrase');
    });

    it('shows Passphrase specific fields when Passphrase encryption is used', async () => {
      expect(await (await getField('Passphrase')).getValue()).toBe('');
      expect(await (await getField('Confirm Passphrase')).getValue()).toBe('');
      expect(await (await getField('pbkdf2iters')).getValue()).toBe('1300000');
      expect(await hasField('Generate Key')).toBe(false);
    });

    it('requires the confirmation to match and the passphrase to be at least 8 characters', async () => {
      await (await getField('Passphrase')).setValue('1234');
      await (await getField('Confirm Passphrase')).setValue('4321');

      expect(testbed.tree().encryption.passphrase().errors()).toEqual([expect.objectContaining({ kind: 'minLength' })]);
      expect(testbed.tree().encryption.confirm_passphrase().errors()).toEqual([
        expect.objectContaining({ kind: 'matchOther', message: 'Confirm Passphrase value must match Passphrase' }),
      ]);
      expect(testbed.spectator.component.canSubmit()).toBe(false);
    });

    it('stops blocking Save on a bad passphrase once the user switches back to a key', async () => {
      await (await getField('Passphrase')).setValue('1234');
      expect(testbed.spectator.component.canSubmit()).toBe(false);

      await (await getField('Encryption Type')).setValue('Key');

      expect(testbed.spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('payload', () => {
    beforeEach(async () => {
      await setUp();
    });

    it('sends nothing about encryption when it is inherited', async () => {
      const payload = await testbed.save();

      expect(payload).not.toHaveProperty('encryption');
      expect(payload).not.toHaveProperty('encryption_options');
      expect(payload).not.toHaveProperty('inherit_encryption');
    });

    it('only disables encryption when Encryption checkbox is unticked', async () => {
      await stopInheriting();
      await (await getCheckbox('Encryption')).uncheck();

      const payload = await testbed.save();
      expect(payload).toEqual(expect.objectContaining({ encryption: false }));
      expect(payload).not.toHaveProperty('encryption_options');
    });

    it('sends encryption options without an algorithm when key is generated', async () => {
      await stopInheriting();

      expect(await testbed.save()).toEqual(expect.objectContaining({
        encryption: true,
        encryption_options: { generate_key: true },
        inherit_encryption: false,
      }));
    });

    it('sends the key entered by the user when Generate Key is unticked', async () => {
      const key = 'k'.repeat(64);
      await stopInheriting();
      await (await getCheckbox('Generate Key')).uncheck();
      await (await getField('Key')).setValue(key);

      expect(await testbed.save()).toEqual(expect.objectContaining({
        encryption: true,
        encryption_options: { key },
        inherit_encryption: false,
      }));
    });

    it('sends passphrase options when Passphrase encryption is used', async () => {
      await stopInheriting();
      await (await getField('Encryption Type')).setValue('Passphrase');
      await (await getField('Passphrase')).setValue('12345678');
      await (await getField('Confirm Passphrase')).setValue('12345678');

      expect(await testbed.save()).toEqual(expect.objectContaining({
        encryption: true,
        encryption_options: { passphrase: '12345678', pbkdf2iters: 1300000 },
        inherit_encryption: false,
      }));
    });
  });
});
