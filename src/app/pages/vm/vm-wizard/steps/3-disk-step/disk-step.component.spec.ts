import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnBannerHarness, TnStepperComponent } from '@truenas/ui-components';
import { GiB, TiB } from 'app/constants/bytes.constant';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { DatasetType } from 'app/enums/dataset.enum';
import { NewOrExisting } from 'app/enums/new-or-existing.enum';
import { VmDeviceType, VmDiskMode } from 'app/enums/vm.enum';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  DiskStepComponent, diskStepSchema, ImageConversionError,
} from 'app/pages/vm/vm-wizard/steps/3-disk-step/disk-step.component';
import { newVmWizardModel, VmWizardDiskModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { FilesystemService } from 'app/services/filesystem.service';

describe('DiskStepComponent', () => {
  let spectator: Spectator<DiskStepComponent>;
  let loader: HarnessLoader;
  let diskForm: FieldTree<VmWizardDiskModel>;
  const conversionError = signal<ImageConversionError | null>(null);

  const createComponent = createComponentFactory({
    component: DiskStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockCall('pool.filesystem_choices', [
          'poolio',
          'poolio/files',
        ]),
        mockCall('vm.device.disk_choices', {
          '/dev/zvol/poolio/test-327brn': 'poolio/test-327brn',
        }),
        mockQuery('vm.device.query', [
          { vm: 1, attributes: { dtype: VmDeviceType.Disk, path: '/dev/zvol/poolio/test-327brn' } },
        ] as WebUiQueryEntity<'vm.device.query'>[]),
        mockQuery('vm.query', [
          { id: 1, name: 'existing-vm' },
        ] as WebUiQueryEntity<'vm.query'>[]),
        mockCall('filesystem.statfs', {
          free_bytes: 1 * TiB,
        } as CallResponse<WebUiApiDirectory, 'filesystem.statfs'>),
        mockCall('vm.device.virtual_size', 30 * GiB),
        mockQuery('pool.dataset.query', [
          { type: DatasetType.Volume, volsize: { parsed: 20 * GiB } },
        ] as WebUiQueryEntity<'pool.dataset.query'>[]),
      ]),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(() => jest.fn()),
      }),
    ],
  });

  function setup(disk: Partial<VmWizardDiskModel> = {}): void {
    conversionError.set(null);
    diskForm = TestBed.runInInjectionContext(() => {
      return form(
        signal({ ...newVmWizardModel().disk, ...disk }),
        (path) => diskStepSchema(path, { conversionError: () => conversionError() }),
      );
    });
    spectator = createComponent({ props: { form: diskForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  function getField(label: string): Promise<TnFormControlHarness> {
    return loader.getHarness(TnFormControlHarness.with({ label }));
  }

  async function hasField(label: string): Promise<boolean> {
    return loader.hasHarness(TnFormControlHarness.with({ label }));
  }

  /** Runs every debounce and lookup the step has queued, so the async checks have their verdicts. */
  async function settleChecks(): Promise<void> {
    for (let i = 0; i < 50 && jest.getTimerCount() > 0; i++) {
      await jest.advanceTimersByTimeAsync(100);
    }
    await spectator.fixture.whenStable();
    spectator.detectChanges();
  }

  describe('create new disk image', () => {
    beforeEach(async () => {
      setup();
      await (await getField('Select Disk Type')).setValue('AHCI');
      await (await getField('Zvol Location')).setValue('poolio');
      await (await getField('Size')).setValue('20 GiB');
    });

    it('shows the new zvol fields and writes them into the form', async () => {
      expect(await hasField('Select Existing Zvol')).toBe(false);
      expect(await hasField('Image Source')).toBe(false);
      expect(diskForm().value()).toEqual({
        newOrExisting: NewOrExisting.New,
        hdd_type: VmDiskMode.Ahci,
        datastore: 'poolio',
        hdd_path: '',
        volsize: 20 * GiB,
        import_image: false,
        image_source: '',
      });
      expect(diskForm().valid()).toBe(true);
    });

    it('returns summary when getSummary is used', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Disk',
          value: 'Create new disk image',
        },
        {
          label: 'Disk Description',
          value: '20 GiB AHCI at poolio',
        },
      ]);
    });
  });

  it('requires Zvol Location and Size for a new disk', () => {
    setup();

    expect(diskForm.datastore().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    expect(diskForm.volsize().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    expect(diskForm.hdd_path().errors()).toEqual([]);
    expect(diskForm().valid()).toBe(false);
  });

  describe('use existing disk image', () => {
    beforeEach(async () => {
      setup();
      await (await getField('Disk')).setValue('Use existing disk image');
    });

    it('hides the new zvol fields and requires an existing zvol', async () => {
      expect(await hasField('Zvol Location')).toBe(false);
      expect(await hasField('Size')).toBe(false);
      expect(diskForm.hdd_path().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
      expect(diskForm().valid()).toBe(false);

      await (await getField('Select Disk Type')).setValue('VirtIO');
      await (await getField('Select Existing Zvol')).setValue('poolio/test-327brn');

      expect(diskForm().value()).toMatchObject({
        newOrExisting: NewOrExisting.Existing,
        hdd_path: '/dev/zvol/poolio/test-327brn',
        hdd_type: VmDiskMode.Virtio,
      });
      expect(diskForm().valid()).toBe(true);
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Disk',
          value: 'Use existing disk image',
        },
        {
          label: 'Disk Description',
          value: 'VIRTIO at /dev/zvol/poolio/test-327brn',
        },
      ]);
    });

    it('warns when the picked zvol is already used by another VM', async () => {
      expect(await loader.hasHarness(TnBannerHarness)).toBe(false);

      await (await getField('Select Existing Zvol')).setValue('poolio/test-327brn');

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('This zvol is already in use by existing-vm.');
    });
  });

  it('flags a size that does not fit the free space of the location, without Size being touched', async () => {
    setup({ volsize: 2 * TiB });

    await (await getField('Zvol Location')).setValue('poolio');
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    expect(await (await getField('Size')).getErrorMessage()).toBe('Not enough free space. Maximum available: 1 TiB');
    expect(diskForm().valid()).toBe(false);
  });

  describe('import disk image', () => {
    beforeEach(async () => {
      setup();
      await (await getField('Import Image')).setValue(true);
    });

    it('shows a required Image Source when Import Image is ticked', async () => {
      expect(await hasField('Image Source')).toBe(true);
      expect(diskForm.image_source().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    });

    it('refuses files that are not a supported image format', async () => {
      const source = await getField('Image Source');
      await source.setValue('/mnt/pool/invalid.txt');

      const message = await source.getErrorMessage();
      expect(message).toContain('.qcow2');
      expect(message).toContain('.vmdk');

      ['.qcow2', '.qed', '.raw', '.vdi', '.vhdx', '.vmdk'].forEach((format) => {
        diskForm.image_source().value.set(`/mnt/pool/image${format}`);
        expect(diskForm.image_source().errors()).toEqual([]);
      });
    });

    it('includes import information in summary when image is selected', async () => {
      await (await getField('Select Disk Type')).setValue('AHCI');
      await (await getField('Zvol Location')).setValue('poolio');
      await (await getField('Size')).setValue('20 GiB');
      await (await getField('Image Source')).setValue('/mnt/pool/ubuntu.qcow2');

      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Disk',
          value: 'Create new disk image',
        },
        {
          label: 'Disk Description',
          value: '20 GiB AHCI at poolio',
        },
        {
          label: 'Import Image',
          value: 'Yes, from /mnt/pool/ubuntu.qcow2',
        },
      ]);
    });

    it('shows a failed conversion under Image Source until the source changes', async () => {
      const source = await getField('Image Source');
      await source.setValue('/mnt/pool/broken.qcow2');

      conversionError.set({ source: '/mnt/pool/broken.qcow2', message: 'Image conversion failed: corrupt image' });
      spectator.detectChanges();
      expect(await source.getErrorMessage()).toBe('Image conversion failed: corrupt image');

      await source.setValue('/mnt/pool/fixed.qcow2');
      expect(diskForm.image_source().errors()).toEqual([]);
      expect(await source.hasError()).toBe(false);
    });
  });

  /**
   * The image checks wait out a debounce under fake timers. A harness waits for the fixture to be stable, which a
   * faked pending timer never is, so values are typed through the field here and the timers are real again
   * before a harness reads the result.
   */
  describe('image size checks', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    async function enter(field: FieldTree<unknown>, value: unknown): Promise<void> {
      field().value.set(value);
      field().markAsTouched();
      await settleChecks();
    }

    it('refuses a new zvol smaller than the image', async () => {
      setup({ datastore: 'poolio', import_image: true, image_source: '/mnt/pool/big.qcow2' });

      await enter(diskForm.volsize, 20 * GiB);
      expect(diskForm.volsize().errors()).toEqual([expect.objectContaining({ kind: 'insufficientSize' })]);
      expect(diskForm().valid()).toBe(false);

      jest.useRealTimers();
      expect(await (await getField('Size')).getErrorMessage())
        .toBe('Disk size must be at least 30 GiB to accommodate the imported image');
      jest.useFakeTimers();

      await enter(diskForm.volsize, 30 * GiB);
      expect(diskForm.volsize().errors()).toEqual([]);
      expect(diskForm().valid()).toBe(true);
    });

    it('refuses an existing zvol smaller than the image', async () => {
      setup({
        newOrExisting: NewOrExisting.Existing,
        import_image: true,
        image_source: '/mnt/pool/big.qcow2',
      });

      await enter(diskForm.hdd_path, '/dev/zvol/poolio/test-327brn');
      expect(diskForm().valid()).toBe(false);

      jest.useRealTimers();
      expect(await (await getField('Select Existing Zvol')).getErrorMessage())
        .toBe('Selected zvol (20 GiB) is too small for the imported image (requires 30 GiB)');
    });

    it('does not check the size while Import Image is off', async () => {
      setup({ datastore: 'poolio', image_source: '/mnt/pool/big.qcow2' });

      await enter(diskForm.volsize, 20 * GiB);

      expect(diskForm.volsize().errors()).toEqual([]);
      expect(diskForm().valid()).toBe(true);
    });
  });
});
