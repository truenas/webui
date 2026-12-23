import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness, TnFormFieldHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { DatasetCaseSensitivity, DatasetPreset } from 'app/enums/dataset.enum';
import { Dataset, DatasetCreate } from 'app/interfaces/dataset.interface';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { DatasetFormComponent } from 'app/pages/datasets/components/dataset-form/dataset-form.component';
import {
  datasetFormFactory, mockChildDataset, mockDatasetFormService, mockParentDataset,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';
import { SmbValidationService } from 'app/pages/sharing/smb/smb-form/smb-validator.service';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';

describe('NameAndOptionsSectionComponent', () => {
  let spectator: Spectator<DatasetFormComponent>;
  let loader: HarnessLoader;

  const create = (params: { datasetId: string; isNew: boolean }, providers: unknown[] = []): void => {
    spectator = datasetFormFactory({ props: { params }, providers });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  };

  const field = (label: string): Promise<TnFormControlHarness> => {
    return loader.getHarness(TnFormControlHarness.with({ label }));
  };
  const nameError = async (): Promise<string | null> => {
    return (await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }))).getErrorMessage();
  };
  /** The SMB name check is debounced; let it run, then let the form settle. */
  const waitForSmbNameCheck = async (): Promise<void> => {
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    await spectator.fixture.whenStable();
  };
  const save = async (): Promise<DatasetCreate> => {
    jest.spyOn(spectator.inject(DatasetApiService), 'createDataset');
    spectator.component.submit();
    await spectator.fixture.whenStable();
    return jest.mocked(spectator.inject(DatasetApiService).createDataset).mock.calls[0][0];
  };

  describe('new dataset', () => {
    beforeEach(() => create({ datasetId: 'parent', isNew: true }));

    it('shows the parent path, an empty name and the Generic preset', async () => {
      const details = await (await loader.getHarness(DetailsTableHarness)).getValues();
      expect(details).toEqual({ 'Parent Path:': 'parent' });

      expect(await (await field('Name')).getValue()).toBe('');
      expect(await (await field('Dataset Preset')).getValue()).toBe('Generic');
    });

    it('sends the full path and the preset', async () => {
      await (await field('Name')).setValue('new-dataset');
      await (await field('Dataset Preset')).setValue('Apps');

      expect(await save()).toMatchObject({
        name: 'parent/new-dataset',
        share_type: DatasetPreset.Apps,
      });
    });

    it('does not show the required error as soon as the form opens', async () => {
      expect(spectator.component.form.nameAndOptions.name().invalid()).toBe(true);
      expect(await nameError()).toBeNull();
    });

    it.each(['my data', 'a,b', '.'])('says which characters a name may use for %s', async (name) => {
      await (await field('Name')).setValue(name);

      expect(await nameError()).toBe('Use only letters (a–z, A–Z), digits, and _ . : - The name cannot be . or ..');
    });

    it('fills SMB Name with the dataset name when a preset will create an SMB share, and clears it after', async () => {
      await (await field('Name')).setValue('media');
      await (await field('Dataset Preset')).setValue('SMB');
      await waitForSmbNameCheck();

      expect(await (await field('SMB Name')).getValue()).toBe('media');
      expect(spectator.inject(SmbValidationService).checkName).toHaveBeenCalledWith('media');

      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Create SMB Share' }))).uncheck();
      await waitForSmbNameCheck();

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'SMB Name' }))).toBeNull();
      expect(spectator.component.form.preset.smb_name().value()).toBe('');
    });

    it('offers the NFS share only for the Multiprotocol preset', async () => {
      await (await field('Dataset Preset')).setValue('SMB');
      expect(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Create NFS Share' }))).toBeNull();

      await (await field('Dataset Preset')).setValue('Multiprotocol');
      expect(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Create NFS Share' }))).not.toBeNull();
    });
  });

  describe('SMB name check', () => {
    it('shows the share precheck error and blocks Save', async () => {
      create({ datasetId: 'parent', isNew: true });
      jest.mocked(spectator.inject(SmbValidationService).checkName).mockReturnValue(of({
        customValidator: { message: 'Share with this name already exists' },
      }));

      await (await field('Name')).setValue('media');
      await (await field('Dataset Preset')).setValue('SMB');
      await waitForSmbNameCheck();

      const smbName = await loader.getHarness(TnFormFieldHarness.with({ label: 'SMB Name' }));
      expect(await smbName.getErrorMessage()).toBe('Share with this name already exists');
      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('name in use', () => {
    const parentWithChild = (casesensitivity: DatasetCaseSensitivity): Dataset => ({
      ...mockParentDataset,
      casesensitivity: { ...mockParentDataset.casesensitivity, value: casesensitivity },
      children: [{ name: 'parent/In-Use' }] as Dataset[],
    });

    it('refuses the name of a sibling', async () => {
      create({ datasetId: 'parent', isNew: true }, [
        mockDatasetFormService([parentWithChild(DatasetCaseSensitivity.Sensitive)]),
      ]);

      await (await field('Name')).setValue('In-Use');
      expect(await nameError()).toBe('The name "In-Use" is already in use.');

      await (await field('Name')).setValue('in-use');
      expect(await nameError()).toBeNull();
    });

    it('compares names regardless of case under a case-insensitive parent', async () => {
      create({ datasetId: 'parent', isNew: true }, [
        mockDatasetFormService([parentWithChild(DatasetCaseSensitivity.Insensitive)]),
      ]);

      await (await field('Name')).setValue('in-use');

      expect(await nameError()).toBe('The name "In-Use" is already in use.');
    });
  });

  describe('existing dataset', () => {
    it('shows the name of an existing child dataset, locked, and sends nothing of this section', async () => {
      create({ datasetId: 'parent/child', isNew: false });
      jest.spyOn(spectator.inject(DatasetApiService), 'updateDataset');

      expect(await loader.getHarnessOrNull(DetailsTableHarness)).toBeNull();
      expect(await (await field('Name')).getValue()).toBe('parent/child');
      expect(await (await field('Name')).isDisabled()).toBe(true);
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Dataset Preset' }))).toBeNull();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const [, payload] = jest.mocked(spectator.inject(DatasetApiService).updateDataset).mock.calls[0];
      expect(payload).not.toHaveProperty('name');
      expect(payload).not.toHaveProperty('share_type');
    });

    it('shows the name of an existing root dataset', async () => {
      create({ datasetId: 'parent', isNew: false }, [mockDatasetFormService([mockParentDataset, mockChildDataset])]);

      expect(await (await field('Name')).getValue()).toBe('parent');
    });
  });
});
