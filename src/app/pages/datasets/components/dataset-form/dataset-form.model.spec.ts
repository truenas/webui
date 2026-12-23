import { AclMode } from 'app/enums/acl-type.enum';
import { DatasetAclType } from 'app/enums/dataset.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { ZfsPropertySource } from 'app/enums/zfs-property-source.enum';
import { Dataset } from 'app/interfaces/dataset.interface';
import {
  datasetFormFieldsMap, editDatasetFormModel, newDatasetFormModel,
} from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import {
  mockPropertiesChildDataset, mockPropertiesParentDataset,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';

describe('dataset form model', () => {
  const toBytes = (size: string): number => Number(size);

  describe('editDatasetFormModel', () => {
    it('loads the name and the properties, with Inherit for those not set locally', () => {
      const model = editDatasetFormModel(
        newDatasetFormModel(),
        mockPropertiesChildDataset,
        mockPropertiesParentDataset,
        toBytes,
      );

      expect(model.nameAndOptions.name).toBe('root/parent/child');
      expect(model.otherOptions).toEqual(expect.objectContaining({
        comments: '',
        sync: inherit,
        compression: 'LZJB',
        checksum: 'SHA256',
        copies: inherit,
        acltype: DatasetAclType.Posix,
        aclmode: AclMode.Discard,
        special_small_block_size: inherit,
        special_small_block_size_custom: null,
      }));
    });

    it('takes every value as it is for a pool\'s root dataset, which has no parent', () => {
      const model = editDatasetFormModel(newDatasetFormModel(), mockPropertiesChildDataset, undefined, toBytes);

      expect(model.otherOptions.sync).toBe(mockPropertiesChildDataset.sync.value);
      expect(model.otherOptions.copies).toBe(1);
    });

    it('reads a local special small block size as Off (0) or On with its threshold', () => {
      const withSpecial = (value: string): Dataset => ({
        ...mockPropertiesChildDataset,
        special_small_block_size: { value, source: ZfsPropertySource.Local },
      } as Dataset);

      const load = (value: string): ReturnType<typeof newDatasetFormModel>['otherOptions'] => {
        const parent = mockPropertiesParentDataset;
        const model = editDatasetFormModel(newDatasetFormModel(), withSpecial(value), parent, toBytes);
        return model.otherOptions;
      };

      expect(load('0')).toEqual(expect.objectContaining({
        special_small_block_size: OnOff.Off,
        special_small_block_size_custom: null,
      }));
      expect(load('4096')).toEqual(expect.objectContaining({
        special_small_block_size: OnOff.On,
        special_small_block_size_custom: 4096,
      }));
    });

    it('leaves the create-only groups as they were', () => {
      const start = newDatasetFormModel();
      const model = editDatasetFormModel(start, mockPropertiesChildDataset, mockPropertiesParentDataset, toBytes);

      expect(model.quotas).toEqual(start.quotas);
      expect(model.encryption).toEqual(start.encryption);
      expect(model.preset).toEqual(start.preset);
    });
  });

  describe('datasetFormFieldsMap', () => {
    it('maps each backend field to its place in the model', () => {
      expect(datasetFormFieldsMap).toEqual(expect.objectContaining({
        name: 'nameAndOptions.name',
        quota: 'quotas.quota',
        passphrase: 'encryption.passphrase',
        compression: 'otherOptions.compression',
      }));
    });

    it('maps the names zfs.resource uses to the same places', () => {
      expect(datasetFormFieldsMap).toEqual(expect.objectContaining({
        dedup: 'otherOptions.deduplication',
        'freenas:description': 'otherOptions.comments',
        'freenas:quota_warning': 'quotas.quota_warning',
        create: 'nameAndOptions.name',
      }));
    });
  });
});
