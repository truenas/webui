import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { fakeAsync, tick } from '@angular/core/testing';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnBannerHarness, TnSpriteLoaderService } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudsyncTransferSetting } from 'app/enums/cloudsync-transfer-setting.enum';
import { CloudBackup } from 'app/interfaces/cloud-backup.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  CloudCredentialsSelectComponent,
} from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { addNewIxSelectValue } from 'app/modules/forms/ix-forms/components/ix-select/ix-select-with-new-option.directive';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  CloudBackupFormComponent,
} from 'app/pages/data-protection/cloud-backup/cloud-backup-form/cloud-backup-form.component';
import {
  googlePhotosCreds,
  googlePhotosProvider,
  storjProvider,
} from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.testing.utils';
import {
  TransferModeExplanationComponent,
} from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { DocsUrlService } from 'app/services/docs-url.service';
import { FilesystemService } from 'app/services/filesystem.service';

describe('CloudBackupFormComponent', () => {
  const storjCreds = {
    id: 2,
    name: 'Storj',
    provider: {
      type: CloudSyncProviderName.Storj,
      client_id: 'test-client-id',
      client_secret: 'test-client-secret',
      token: 'test-token',
    },
  };

  const existingTask = {
    id: 1,
    description: 'sdf',
    path: '/mnt/my pool',
    cache_path: null,
    attributes: {
      folder: '/My Folder',
      chunk_size: 48,
    },
    pre_script: '',
    post_script: '',
    snapshot: false,
    absolute_paths: true,
    include: [],
    exclude: [],
    transfer_setting: CloudsyncTransferSetting.Performance,
    args: '',
    enabled: true,
    job: null,
    password: '1234',
    keep_last: 2,
    rate_limit: null,
    credentials: storjCreds,
    schedule: {
      minute: '0',
      hour: '0',
      dom: '*',
      month: '*',
      dow: 'sun',
    },
    locked: false,
  } as CloudBackup;

  let loader: HarnessLoader;
  let spectator: Spectator<CloudBackupFormComponent>;
  const getData = jest.fn(() => existingTask);
  const slideInRef: SlideInRef<CloudBackup | undefined, unknown> = {
    close: jest.fn(),
    requireConfirmationWhen: jest.fn(),
    getData: jest.fn((): undefined => undefined),
    swap: jest.fn(),
  };
  const createComponent = createComponentFactory({
    component: CloudBackupFormComponent,
    imports: [
      CloudCredentialsSelectComponent,
      ReactiveFormsModule,
      TransferModeExplanationComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockAuth(),
      mockProvider(DialogService),
      mockApi([
        mockCall('cloud_backup.create', existingTask),
        mockCall('cloud_backup.update', existingTask),
        mockCall('cloudsync.create_bucket'),
        mockCall('cloud_backup.transfer_setting_choices', [
          CloudsyncTransferSetting.Default,
          CloudsyncTransferSetting.Performance,
          CloudsyncTransferSetting.FastStorage,
        ]),
      ]),
      mockProvider(SlideIn, {
        open: jest.fn(() => of()),
      }),
      mockProvider(CloudCredentialService, {
        getCloudSyncCredentials: jest.fn(() => of([googlePhotosCreds, storjCreds])),
        getProviders: jest.fn(() => of([storjProvider, googlePhotosProvider])),
        getBuckets: jest.fn(() => of([{ Name: 'bucket1', Path: 'path_to_bucket1', Enabled: true }])),
      }),
      mockProvider(FilesystemService),
      mockProvider(DocsUrlService, { versioned: jest.fn((url: string) => url) }),
      mockProvider(SlideInRef, slideInRef),
      mockProvider(TnSpriteLoaderService, {
        ensureSpriteLoaded: jest.fn(() => Promise.resolve(true)),
        getIconUrl: jest.fn(),
        getSafeIconUrl: jest.fn(),
        isSpriteLoaded: jest.fn(() => true),
        getSpriteConfig: jest.fn(),
      }),
    ],
  });

  describe('adds a new cloud backup', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('disables absolute paths when snapshot is enabled and resets to false', async () => {
      const form = await loader.getHarness(IxFormHarness);
      await form.fillForm({
        'Use Absolute Paths': true,
      });

      await form.fillForm({
        'Use Snapshot': true,
      });

      const useAbsolutePathsControl = await form.getControl('Use Absolute Paths');

      expect(await useAbsolutePathsControl.isDisabled()).toBe(true);
      expect(await useAbsolutePathsControl.getValue()).toBe(false);
    });

    it('does not call getBuckets when credentials value is ADD_NEW', fakeAsync(() => {
      const cloudCredentialService = spectator.inject(CloudCredentialService);
      cloudCredentialService.getBuckets = jest.fn(() => of([]));

      spectator.component.form.controls.credentials.setValue(addNewIxSelectValue as unknown as number);
      tick();

      expect(cloudCredentialService.getBuckets).not.toHaveBeenCalled();
    }));

    it('adds a new cloud backup task and creates a new bucket', async () => {
      const form = await loader.getHarness(IxFormHarness);
      await form.fillForm({
        'Source Path': '/mnt/my pool 2',
        'Cache Path': '/mnt/path',
        Name: 'Cloud Backup Task With New Bucket',
        Password: 'qwerty',
        Credentials: 'Storj (Storj)',
        'Keep Last': 5,
        'Rate Limit': 1000,
        Folder: '/',
        Bucket: 'Add new',
        'New Bucket Name': 'brand-new-bucket',
      });

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloud_backup.create', [{
        args: '',
        attributes: { folder: '/', bucket: 'brand-new-bucket' },
        credentials: 2,
        cache_path: '/mnt/path',
        description: 'Cloud Backup Task With New Bucket',
        enabled: true,
        exclude: [],
        include: [],
        keep_last: 5,
        rate_limit: 1000,
        password: 'qwerty',
        path: '/mnt/my pool 2',
        post_script: '',
        pre_script: '',
        schedule: {
          dom: '*',
          dow: '*',
          hour: '0',
          minute: '0',
          month: '*',
        },
        snapshot: false,
        absolute_paths: false,
        transfer_setting: CloudsyncTransferSetting.Default,
      }]);
      expect(slideInRef.close).toHaveBeenCalledWith({ response: existingTask });
    });

    it('adds a new cloud backup task when new form is saved', async () => {
      const form = await loader.getHarness(IxFormHarness);

      await form.fillForm({
        'Source Path': '/mnt/my pool 2',
        Name: 'New Cloud Backup Task',
        Password: 'qwerty',
        Credentials: 'Storj (Storj)',
        'Keep Last': 3,
        'Rate Limit': 500,
        Folder: '/',
        Enabled: false,
        Bucket: 'bucket1',
        'Use Snapshot': false,
        'Use Absolute Paths': true,
        Exclude: ['/test'],
        'Transfer Setting': 'Fast Storage',
      });

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloud_backup.create', [{
        args: '',
        attributes: { folder: '/', bucket: 'path_to_bucket1' },
        credentials: 2,
        cache_path: null,
        description: 'New Cloud Backup Task',
        enabled: false,
        exclude: ['/test'],
        include: [],
        keep_last: 3,
        rate_limit: 500,
        password: 'qwerty',
        path: '/mnt/my pool 2',
        post_script: '',
        pre_script: '',
        schedule: {
          dom: '*',
          dow: '*',
          hour: '0',
          minute: '0',
          month: '*',
        },
        snapshot: false,
        absolute_paths: true,
        transfer_setting: CloudsyncTransferSetting.FastStorage,
      }]);
      expect(slideInRef.close).toHaveBeenCalledWith({ response: existingTask });
    });
  });

  describe('edits an existing cloud backup', () => {
    beforeEach(() => {
      spectator = createComponent({
        providers: [
          mockProvider(SlideInRef, {
            ...slideInRef,
            getData,
          }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('does not show the getting started banner when editing', async () => {
      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });

    it('shows values for an existing cloud backup task when it is open for edit', async () => {
      const form = await loader.getHarness(IxFormHarness);
      expect(await form.getValues()).toEqual({
        Bucket: '',
        'Cache Path': '',
        Credentials: 'Storj (Storj)',
        Enabled: true,
        Exclude: [],
        Name: 'sdf',
        Folder: '/My Folder',
        'Keep Last': '2',
        'Rate Limit': '',
        Password: '1234',
        'Post-script': '',
        'Pre-script': '',
        Schedule: 'Weekly On Sundays at 00:00',
        'Source Path': '/mnt/my pool',
        'Use Snapshot': false,
        'Use Absolute Paths': true,
        'Transfer Setting': 'Performance',
      });
    });

    it('saves updated cloud backup task when form opened for edit is saved', async () => {
      const form = await loader.getHarness(IxFormHarness);
      await form.fillForm({
        Name: 'Edited description',
        Password: 'qwerty123',
        Bucket: 'bucket1',
        'Source Path': '/mnt/path1',
      });

      const useAbsolutePathsControl = await form.getControl('Use Absolute Paths');

      expect(await useAbsolutePathsControl.isDisabled()).toBe(true);
      expect(await useAbsolutePathsControl.getValue()).toBe(true);

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloud_backup.update', [1, {
        args: '',
        attributes: {
          folder: '/My Folder',
          bucket: 'path_to_bucket1',
        },
        credentials: 2,
        cache_path: null,
        description: 'Edited description',
        enabled: true,
        exclude: [],
        include: [],
        keep_last: 2,
        rate_limit: null,
        password: 'qwerty123',
        path: '/mnt/path1',
        post_script: '',
        pre_script: '',
        schedule: {
          dom: '*',
          dow: 'sun',
          hour: '0',
          minute: '0',
          month: '*',
        },
        snapshot: false,
        transfer_setting: CloudsyncTransferSetting.Performance,
      }]);
      expect(slideInRef.close).toHaveBeenCalledWith({ response: existingTask });
    });
  });
});
