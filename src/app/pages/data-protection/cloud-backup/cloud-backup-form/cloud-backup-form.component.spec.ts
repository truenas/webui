import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnBannerHarness,
  TnCheckboxHarness,
  TnChipInputHarness,
  TnSelectHarness,
  TnSpriteLoaderService,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudsyncTransferSetting } from 'app/enums/cloudsync-transfer-setting.enum';
import { CloudBackup } from 'app/interfaces/cloud-backup.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  CloudCredentialsSelectComponent,
} from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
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
  let closedSpy: jest.SpyInstance;
  const createComponent = createComponentFactory({
    component: CloudBackupFormComponent,
    imports: [
      CloudCredentialsSelectComponent,
      TransferModeExplanationComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockAuth(),
      mockProvider(DialogService),
      mockApi([
        mockCall('cloud_backup.create', existingTask as unknown as CallResponse<WebUiApiDirectory, 'cloud_backup.create'>),
        mockCall('cloud_backup.update', existingTask as unknown as CallResponse<WebUiApiDirectory, 'cloud_backup.update'>),
        mockCall('cloudsync.create_bucket', null),
        mockCall('cloud_backup.transfer_setting_choices', [
          CloudsyncTransferSetting.Default,
          CloudsyncTransferSetting.Performance,
          CloudsyncTransferSetting.FastStorage,
        ]),
      ]),
      ...ixFormTestingProviders(),
      // ix-cloud-credentials-select's "Add New" option opens the credential form in a side panel.
      mockProvider(FormSidePanelService, { open: jest.fn(() => SlideInResult.cancel()) }),
      mockProvider(CloudCredentialService, {
        getCloudSyncCredentials: jest.fn(() => of([googlePhotosCreds, storjCreds])),
        getProviders: jest.fn(() => of([storjProvider, googlePhotosProvider])),
        getBuckets: jest.fn(() => of([{ Name: 'bucket1', Path: 'path_to_bucket1', Enabled: true }])),
      }),
      mockProvider(FilesystemService),
      mockProvider(DocsUrlService, { versioned: jest.fn((url: string) => url) }),
      mockProvider(TnSpriteLoaderService, {
        ensureSpriteLoaded: jest.fn(() => Promise.resolve(true)),
        getIconUrl: jest.fn(),
        getSafeIconUrl: jest.fn(),
        isSpriteLoaded: jest.fn(() => true),
        getSpriteConfig: jest.fn(),
      }),
    ],
  });

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const selectCredentials = async (label: string): Promise<void> => {
    await (await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-cloud-credentials-select' }))).selectOption(label);
  };

  describe('adds a new cloud backup', () => {
    beforeEach(() => {
      spectator = createComponent();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows an info banner with getting started guidance', async () => {
      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Getting Started with TrueCloud Backup');
    });

    it('disables absolute paths when snapshot is enabled and resets to false', async () => {
      await (await getCheckbox('Use Absolute Paths')).check();
      await (await getCheckbox('Use Snapshot')).check();

      const useAbsolutePathsControl = await getCheckbox('Use Absolute Paths');

      expect(await useAbsolutePathsControl.isDisabled()).toBe(true);
      expect(await useAbsolutePathsControl.isChecked()).toBe(false);
    });

    it('does not load buckets when Add New is chosen in the credentials select', async () => {
      await selectCredentials('Add New');

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalled();
      expect(spectator.inject(CloudCredentialService).getBuckets).not.toHaveBeenCalled();
    });

    it('adds a new cloud backup task and creates a new bucket', async () => {
      await selectCredentials('Storj (Storj)');

      await (await getField('Source Path')).setValue('/mnt/my pool 2');
      await (await getField('Cache Path')).setValue('/mnt/path');
      await (await getField('Folder')).setValue('/');

      await (await getField('Name')).setValue('Cloud Backup Task With New Bucket');
      await (await getField('Password')).setValue('qwerty');
      await (await getField('Keep Last')).setValue('5');
      await (await getField('Rate Limit')).setValue('1000');
      await (await getField('Bucket')).setValue('Add new');
      await (await getField('New Bucket Name')).setValue('brand-new-bucket');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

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
      expect(closedSpy).toHaveBeenCalledWith(existingTask);
    });

    it('adds a new cloud backup task when new form is saved', async () => {
      await selectCredentials('Storj (Storj)');

      await (await getField('Source Path')).setValue('/mnt/my pool 2');
      await (await getField('Folder')).setValue('/');

      await (await getField('Name')).setValue('New Cloud Backup Task');
      await (await getField('Password')).setValue('qwerty');
      await (await getField('Keep Last')).setValue('3');
      await (await getField('Rate Limit')).setValue('500');
      await (await getCheckbox('Enabled')).uncheck();
      await (await getField('Bucket')).setValue('bucket1');
      await (await getCheckbox('Use Snapshot')).uncheck();
      await (await getCheckbox('Use Absolute Paths')).check();
      await (await loader.getHarness(TnChipInputHarness)).addChip('/test');
      await (await getField('Transfer Setting')).setValue('Fast Storage');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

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
      expect(closedSpy).toHaveBeenCalledWith(existingTask);
    });
  });

  describe('edits an existing cloud backup', () => {
    beforeEach(() => {
      spectator = createComponent({ props: { backupToEdit: existingTask } });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('does not show the getting started banner when editing', async () => {
      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });

    it('shows values for an existing cloud backup task when it is open for edit', async () => {
      expect(await (await getField('Name')).getValue()).toBe('sdf');
      expect(await (await getField('Password')).getValue()).toBe('1234');
      expect(await (await getField('Keep Last')).getValue()).toBe('2');
      expect(await (await getField('Rate Limit')).getValue()).toBe('');
      expect(await (await getField('Pre-script')).getValue()).toBe('');
      expect(await (await getField('Post-script')).getValue()).toBe('');
      expect(await (await getCheckbox('Enabled')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Use Snapshot')).isChecked()).toBe(false);
      expect(await (await getField('Transfer Setting')).getValue()).toBe('Performance');

      expect(await (await getField('Source Path')).getValue()).toBe('/mnt/my pool');
    });

    it('saves updated cloud backup task when form opened for edit is saved', async () => {
      await (await getField('Source Path')).setValue('/mnt/path1');

      await (await getField('Name')).setValue('Edited description');
      await (await getField('Password')).setValue('qwerty123');
      await (await getField('Bucket')).setValue('bucket1');

      const useAbsolutePathsControl = await getCheckbox('Use Absolute Paths');
      expect(await useAbsolutePathsControl.isDisabled()).toBe(true);
      expect(await useAbsolutePathsControl.isChecked()).toBe(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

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
      expect(closedSpy).toHaveBeenCalledWith(existingTask);
    });
  });

  describe('host-driven submit', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: {
          backupToEdit: existingTask,
        },
      });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('emits the saved record through closed when saved via the host submit() entry point', async () => {
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');

      await (await getField('Bucket')).setValue('bucket1');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloud_backup.update', [1, expect.anything()]);
      expect(closedSpy).toHaveBeenCalledWith(existingTask);
    });
  });
});
