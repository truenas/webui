import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { KiB } from 'app/constants/bytes.constant';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { IscsiExtentRpm, IscsiExtentType } from 'app/enums/iscsi.enum';
import { Choices } from 'app/interfaces/choices.interface';
import { IscsiExtent } from 'app/interfaces/iscsi.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { ExtentFormComponent } from 'app/pages/sharing/iscsi/extent/extent-form/extent-form.component';
import { StorageService } from 'app/services/storage.service';

describe('ExtentFormComponent', () => {
  let spectator: Spectator<ExtentFormComponent>;
  let loader: HarnessLoader;

  const existingExtent = {
    id: 123,
    name: 'test_name',
    comment: 'test_comment',
    enabled: false,
    type: IscsiExtentType.File,
    disk: 'key_device_2',
    path: '/mnt/opt',
    filesize: 512 * KiB,
    serial: 'serial_number',
    product_id: 'test_product',
    blocksize: 1024,
    pblocksize: true,
    avail_threshold: 50,
    insecure_tpc: false,
    xen: true,
    rpm: IscsiExtentRpm.Rpm5400,
    ro: true,
  } as IscsiExtent;

  const labels = {
    name: 'Name',
    comment: 'Description',
    type: 'Extent Type',
    disk: 'Device',
    serial: 'Serial',
    product_id: 'Product ID',
    filesize: 'Filesize',
    blocksize: 'Logical Block Size',
    rpm: 'LUN RPM',
    enabled: 'Enabled',
    insecure_tpc: 'Enable TPC',
    xen: 'Xen initiator compat mode',
    ro: 'Read-only',
    pblocksize: 'Disable Physical Block Size Reporting',
  };

  /** An input or select, read and filled through its field's label. */
  const getField = (name: keyof typeof labels): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );
  const getTnCheckbox = (name: keyof typeof labels): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: labels[name] }),
  );

  const createComponent = createComponentFactory({
    component: ExtentFormComponent,
    providers: [
      mockAuth(),
      mockProvider(StorageService),
      mockProvider(DialogService),
      mockApi([
        mockCall('iscsi.extent.disk_choices', {
          key_device_1: 'value_device_1',
          key_device_2: 'value_device_2',
          key_device_3: 'value_device_3',
        } as Choices),
        mockCall('iscsi.extent.create', null),
        mockCall('iscsi.extent.update', null),
      ]),
      ...ixFormTestingProviders(),
    ],
  });

  describe('adds new extent', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing extent when form is opened for add', async () => {
      expect(await (await getField('name')).getValue()).toBe('');
      expect(await (await getField('comment')).getValue()).toBe('');
      expect(await (await getTnCheckbox('enabled')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('insecure_tpc')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('xen')).isChecked()).toBe(false);
      expect(await (await getTnCheckbox('ro')).isChecked()).toBe(false);
      expect(await (await getTnCheckbox('pblocksize')).isChecked()).toBe(false);
      expect(await (await getField('type')).getValue()).toBe('Device');
      expect(await (await getField('rpm')).getValue()).toBe('SSD');
      expect(await (await getField('blocksize')).getValue()).toBe('512');
      expect(await (await getField('product_id')).getValue()).toBe('');
    });

    it('add new extent when form is submitted', async () => {
      await (await getField('name')).setValue('new_name');
      await (await getField('comment')).setValue('new_comment');
      await (await getTnCheckbox('enabled')).uncheck();
      await (await getTnCheckbox('insecure_tpc')).uncheck();
      await (await getTnCheckbox('xen')).check();
      await (await getTnCheckbox('pblocksize')).check();
      await (await getField('type')).setValue('Device');
      await (await getField('disk')).setValue('value_device_2');
      await (await getField('rpm')).setValue('5400');
      await (await getField('blocksize')).setValue('1024');
      await (await getTnCheckbox('ro')).check();

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('iscsi.extent.create', [{
        avail_threshold: null,
        blocksize: 1024,
        comment: 'new_comment',
        disk: 'key_device_2',
        enabled: false,
        insecure_tpc: false,
        name: 'new_name',
        path: 'key_device_2',
        pblocksize: true,
        product_id: null,
        ro: true,
        rpm: '5400',
        serial: '',
        type: IscsiExtentType.Disk,
        xen: true,
      }]);
      expect(closed).toHaveBeenCalledWith(true);
    });
  });

  describe('edits extent', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          extentData: existingExtent,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing extent when form is opened for edit', async () => {
      expect(await (await getField('name')).getValue()).toBe('test_name');
      expect(await (await getField('comment')).getValue()).toBe('test_comment');
      expect(await (await getTnCheckbox('enabled')).isChecked()).toBe(false);
      expect(await (await getTnCheckbox('insecure_tpc')).isChecked()).toBe(false);
      expect(await (await getTnCheckbox('xen')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('ro')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('pblocksize')).isChecked()).toBe(true);
      expect(await (await getField('type')).getValue()).toBe('File');
      expect(await (await getField('rpm')).getValue()).toBe('5400');
      expect(await (await getField('blocksize')).getValue()).toBe('1024');
      expect(await (await getField('serial')).getValue()).toBe('serial_number');
      expect(await (await getField('product_id')).getValue()).toBe('test_product');
      expect(await (await getField('filesize')).getValue()).toBe('512 KiB');
    });

    it('edits existing extent when form opened for edit is submitted', async () => {
      await (await getField('name')).setValue('test_name');
      await (await getField('comment')).setValue('test_comment');
      await (await getField('filesize')).setValue('2049 KiB');
      await (await getField('blocksize')).setValue('512');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('iscsi.extent.update', [
        123,
        {
          avail_threshold: 50,
          blocksize: 512,
          comment: 'test_comment',
          enabled: false,
          filesize: 2049 * KiB + (512 - 2049 * KiB % 512),
          insecure_tpc: false,
          name: 'test_name',
          path: '/mnt/opt',
          pblocksize: true,
          product_id: 'test_product',
          ro: true,
          rpm: '5400',
          serial: 'serial_number',
          type: IscsiExtentType.File,
          xen: true,
        },
      ]);
      expect(closed).toHaveBeenCalledWith(true);
    });

    it('sends product_id as null when field is empty', async () => {
      await (await getField('name')).setValue('test_name');
      await (await getField('comment')).setValue('test_comment');
      await (await getField('filesize')).setValue('2049 KiB');
      await (await getField('blocksize')).setValue('512');
      spectator.component.form.product_id().value.set('');
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('iscsi.extent.update', [
        123,
        expect.objectContaining({
          product_id: null,
        }),
      ]);
    });
  });

  describe('snapshot readonly behavior - user perspective', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('should show readonly checkbox as enabled and unchecked by default', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      expect(await roCheckbox.isDisabled()).toBe(false);
      expect(await roCheckbox.isChecked()).toBe(false);
    });

    it('should disable and check readonly checkbox when snapshot device is selected', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      // Simulate user selecting Device extent type
      await (await getField('type')).setValue('Device');

      // Simulate backend returning snapshot device and user selecting it
      // Note: We can't use harness here because extent-form doesn't have snapshots in mock
      // This simulates the backend returning a snapshot in the device list
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      // Verify readonly is checked and disabled (user can see this)
      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(true);
    });

    it('should show snapshot info banner when snapshot is selected', async () => {
      // Initially no banner visible
      let banner = spectator.query('.snapshot-info-box');
      expect(banner).toBeFalsy();

      // User selects Device type and snapshot
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      // User should now see banner
      banner = spectator.query('.snapshot-info-box');
      expect(banner).toBeTruthy();
      expect(banner?.textContent).toContain('Snapshot Selected');
      expect(banner?.textContent).toContain('Snapshots preserve data at a specific point in time');
    });

    it('should hide snapshot banner when switching to regular device', async () => {
      // Start with snapshot selected
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      let banner = spectator.query('.snapshot-info-box');
      expect(banner).toBeTruthy();

      // User switches to regular device
      spectator.component.form.disk().value.set('zvol/tank/regular-vol');
      spectator.detectChanges();

      // Banner should disappear from view
      banner = spectator.query('.snapshot-info-box');
      expect(banner).toBeFalsy();
    });

    it('should re-enable readonly checkbox when switching from snapshot to regular device', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      // Start with snapshot
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      expect(await roCheckbox.isDisabled()).toBe(true);

      // User switches to regular device
      spectator.component.form.disk().value.set('zvol/tank/regular-vol');
      spectator.detectChanges();

      // User can now interact with checkbox again
      expect(await roCheckbox.isDisabled()).toBe(false);
    });

    it('should allow user to manually check readonly for regular devices', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/regular-vol');
      spectator.detectChanges();

      // User checks readonly
      await roCheckbox.check();

      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(false);
    });

    it('should preserve user readonly selection when switching between regular devices', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      // User selects first device and checks readonly
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/vol1');
      await roCheckbox.check();
      spectator.detectChanges();

      expect(await roCheckbox.isChecked()).toBe(true);

      // User switches to another regular device
      spectator.component.form.disk().value.set('zvol/tank/vol2');
      spectator.detectChanges();

      // Readonly choice is preserved
      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(false);
    });

    it('should force readonly when switching from regular device to snapshot', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      // User selects regular device and unchecks readonly
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/regular-vol');
      await roCheckbox.uncheck();
      spectator.detectChanges();

      expect(await roCheckbox.isChecked()).toBe(false);

      // User switches to snapshot
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      // User sees readonly is now forced checked and disabled
      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(true);
    });

    it('should keep readonly disabled when switching between different snapshots', async () => {
      const roCheckbox = await getTnCheckbox('ro');

      // User selects first snapshot
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(true);

      // User switches to different snapshot
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot2');
      spectator.detectChanges();

      // Should remain checked and disabled
      expect(await roCheckbox.isChecked()).toBe(true);
      expect(await roCheckbox.isDisabled()).toBe(true);
    });

    it('sends the disabled ro field when a snapshot is selected', async () => {
      await (await getField('name')).setValue('snapshot_extent');
      // Select snapshot (ro becomes disabled)
      await (await getField('type')).setValue('Device');
      spectator.component.form.disk().value.set('zvol/tank/myvol@snapshot1');
      spectator.detectChanges();

      expect(spectator.component.form.ro().disabled()).toBe(true);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('iscsi.extent.create', [
        expect.objectContaining({ ro: true }),
      ]);
    });
  });
});
