// cspell:ignore ngneat cloudsync bwlimit
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { WritableSignal } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import {
  byRole, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { Direction } from 'app/enums/direction.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { TaskState } from 'app/enums/task-state.enum';
import { TransferMode } from 'app/enums/transfer-mode.enum';
import { CloudSyncTaskUi } from 'app/interfaces/cloud-sync-task.interface';
import { CloudSyncCredential, CloudSyncCredentialEntry } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  CloudCredentialsSelectComponent,
} from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { LocaleService } from 'app/modules/language/locale.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import {
  TransferModeExplanationComponent,
} from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { FilesystemService } from 'app/services/filesystem.service';

describe('CloudSyncFormComponent', () => {
  const existingTask = {
    id: 1,
    description: 'New Cloud Sync Task',
    direction: Direction.Push,
    path: '/mnt/my pool',
    attributes: { folder: '/test/' } as Record<string, string>,
    enabled: false,
    transfer_mode: TransferMode.Copy,
    encryption: true,
    filename_encryption: true,
    encryption_password: 'password',
    encryption_salt: 'salt',
    args: '',
    post_script: 'test post-script',
    pre_script: 'test pre-script',
    snapshot: false,
    bwlimit: [
      { time: '13:00', bandwidth: 1024 },
      { time: '15:00' },
    ],
    include: [] as string[],
    exclude: [] as string[],
    transfers: 2,
    create_empty_src_dirs: true,
    follow_symlinks: true,
    credentials: {
      id: 2,
      name: 'test2',
      provider: {
        type: CloudSyncProviderName.Mega,
        user: 'login',
        pass: 'password',
      },
    } as CloudSyncCredential,
    schedule: {
      minute: '0',
      hour: '0',
      dom: '*',
      month: '*',
      dow: '0',
    },
    locked: false,
    job: null,
    credential: 'test2',
    next_run_time: 'Disabled',
    next_run: 'Disabled',
    state: { state: TaskState.Pending },
  } as CloudSyncTaskUi;

  const existingTask2 = {
    id: 1,
    description: 'test3',
    path: '/mnt/dozer',
    attributes: {
      folder: '/',
      bucket: 'test3',
      fast_list: false,
    },
    next_run: 'Disabled',
    pre_script: '',
    post_script: '',
    snapshot: false,
    include: [],
    exclude: [],
    args: '',
    enabled: true,
    job: null,
    direction: 'PULL',
    transfer_mode: 'COPY',
    bwlimit: [],
    transfers: 4,
    encryption: false,
    filename_encryption: false,
    encryption_password: '',
    encryption_salt: '',
    create_empty_src_dirs: false,
    follow_symlinks: false,
    credentials: {
      id: 1,
      name: 'Storj',
      provider: {
        type: 'STORJ_IX',
        access_key_id: 'julzdrlwyv37oixflnbyysbumg3q',
        secret_access_key: 'jyncyw7oup4ad2fv3tectsaksdag73oi7633arrzdlj77gmmywmvo',
      },
    },
    schedule: {
      minute: '0',
      hour: '0',
      dom: '*',
      month: '*',
      dow: '*',
    },
    locked: false,
    credential: 'Storj',
    next_run_time: '2025-01-08T08:00:00.000Z',
    state: {
      state: 'PENDING',
    },
    last_run: 'Disabled',
  } as unknown as CloudSyncTaskUi;

  let loader: HarnessLoader;
  let spectator: Spectator<CloudSyncFormComponent>;
  let closedSpy: jest.SpyInstance;
  const createComponent = createComponentFactory({
    component: CloudSyncFormComponent,
    imports: [
      CloudCredentialsSelectComponent,
      TransferModeExplanationComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockAuth(),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: jest.fn(() => of(true)),
        })),
        confirm: jest.fn(() => of(true)),
      }),
      mockApi([
        mockCall('cloudsync.path_compatibility_checks', {}),
        mockQuery('cloudsync.credentials.query', [
          {
            id: 1,
            name: 'test1',
            provider: {
              type: CloudSyncProviderName.Http,
              url: 'http',
            },
          },
          {
            id: 2,
            name: 'test2',
            provider: {
              type: CloudSyncProviderName.Mega,
              user: 'login',
              pass: 'password',
            },
          },
          {
            id: 3,
            name: 'test3',
            provider: { type: CloudSyncProviderName.AmazonS3 },
          },
        ] as CloudSyncCredentialEntry[]),
        mockCall('cloudsync.providers', [{
          name: CloudSyncProviderName.Http,
          title: 'Http',
          buckets: false,
          bucket_title: 'Bucket',
          task_schema: [],
          credentials_schema: [],
          credentials_oauth: null,
        },
        {
          name: CloudSyncProviderName.Mega,
          title: 'Mega',
          buckets: false,
          bucket_title: 'Bucket',
          task_schema: [],
          credentials_schema: [],
          credentials_oauth: null,
        },
        {
          name: CloudSyncProviderName.AmazonS3,
          title: 'Amazon S3',
          buckets: true,
          bucket_title: 'Bucket',
          task_schema: [],
          credentials_schema: [],
          credentials_oauth: null,
        }] as CloudSyncProvider[]),
        mockCall('cloudsync.list_buckets', [{ Name: 'my-bucket', Path: 'my-bucket', Enabled: true }]),
        mockCall('cloudsync.create', existingTask as unknown as CallResponse<WebUiApiDirectory, 'cloudsync.create'>),
        mockCall('cloudsync.update', existingTask as unknown as CallResponse<WebUiApiDirectory, 'cloudsync.update'>),
      ]),
      ...ixFormTestingProviders(),
      mockProvider(FilesystemService),
    ],
  });

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );

  /** The form's own state, for what a spec has no reason to enter through the controls. */
  interface FormInternals {
    model: WritableSignal<Record<string, unknown>>;
    form: FieldTree<Record<string, unknown>>;
    bucketMode: WritableSignal<string>;
  }
  const internals = (): FormInternals => spectator.component as unknown as FormInternals;

  const patchModel = (values: Record<string, unknown>): void => {
    internals().model.update((model) => ({ ...model, ...values }));
  };

  describe('adds a new cloudsync', () => {
    beforeEach(async () => {
      spectator = createComponent();
      // The typed client answers the credential and provider loads on a microtask; let them land.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('adds a new cloudsync task when new form is saved', async () => {
      patchModel({
        description: 'New Cloud Sync Task',
        credentials: 1,
      });

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      // The typed client answers on a microtask: let the loads land, then let change detection
      // carry the host's `isLoading()` into `<ix-form>`'s `externalLoading` input.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloudsync.create', [{
        attributes: { folder: '/' },
        bwlimit: [],
        create_empty_src_dirs: false,
        credentials: 1,
        description: 'New Cloud Sync Task',
        direction: Direction.Pull,
        enabled: true,
        encryption: false,
        exclude: [],
        include: [],
        follow_symlinks: false,
        path: mntPath,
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
        transfer_mode: TransferMode.Copy,
        transfers: 4,
      }, { force_path_conflicts: false }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('sends the bucket root as the folder when a push task is saved with an empty Folder', async () => {
      patchModel({
        description: 'New Cloud Sync Task',
        credentials: 1,
        direction: Direction.Push,
      });

      await spectator.fixture.whenStable();
      spectator.detectChanges();
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloudsync.create', [
        expect.objectContaining({
          direction: Direction.Push,
          attributes: { folder: '/' },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('keeps Folder disabled until a bucket is selected for a provider with buckets', async () => {
      const credentialsSelect = await loader.getHarness(
        TnSelectHarness.with({ ancestor: 'ix-cloud-credentials-select' }),
      );
      await credentialsSelect.selectOption('test3 (Amazon S3)');
      await (await getField('Direction')).setValue('PUSH');
      await spectator.fixture.whenStable();

      expect(await (await getField('Folder')).isDisabled()).toBe(true);

      await (await getField('Bucket')).setValue('my-bucket');

      expect(await (await getField('Folder')).isDisabled()).toBe(false);
    });

    it('sends the bucket root as the folder when a pull task with no bucket is saved', async () => {
      const credentialsSelect = await loader.getHarness(
        TnSelectHarness.with({ ancestor: 'ix-cloud-credentials-select' }),
      );
      await credentialsSelect.selectOption('test3 (Amazon S3)');
      await (await getField('Description')).setValue('New Cloud Sync Task');
      await spectator.fixture.whenStable();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloudsync.create', [
        expect.objectContaining({
          credentials: 3,
          direction: Direction.Pull,
          attributes: { folder: '/' },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('shows a Manage Credentials link to Backup Credentials beside the Credential field', () => {
      const link = spectator.query(byRole('link', { name: /Manage Credentials/ }));

      expect(link).toHaveAttribute('href', '/credentials/backup-credentials');

      const field = spectator.query('.credentials-field');
      expect(field.contains(link)).toBe(true);
      expect(field.contains(spectator.query('ix-cloud-credentials-select'))).toBe(true);
    });
  });

  describe('edits a new cloudsync', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { taskToEdit: existingTask } });
      // The typed client answers the credential and provider loads on a microtask; let them land.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows values for an existing cloudsync task when it is open for edit', () => {
      // Only the fields that apply to this task: a push through a credential with no buckets.
      expect(activeValue(internals().form)).toEqual({
        bwlimit: ['13:00, 1 KiB/s', '15:00, off'],
        cloudsync_picker: '0 0 * * 0',
        create_empty_src_dirs: true,
        credentials: 2,
        description: 'New Cloud Sync Task',
        direction: Direction.Push,
        enabled: false,
        encryption: true,
        encryption_password: 'password',
        encryption_salt: 'salt',
        exclude: [],
        filename_encryption: true,
        folder_destination: '/test/',
        follow_symlinks: true,
        path_source: ['/mnt/my pool'],
        post_script: 'test post-script',
        pre_script: 'test pre-script',
        transfer_mode: TransferMode.Copy,
        snapshot: false,
        transfers: 2,
      });
    });

    it('saves updated cloudsync task when form opened for edit is saved', async () => {
      // TODO: Rewrite to interact with controls instead of setting form directly.
      patchModel({
        description: 'Edited description',
        direction: Direction.Pull,
        folder_source: ['/mnt/path1', '/mnt/path2'],
        encryption: false,
        transfers: 10,
        bwlimit: ['9:00', '12:30, 2048'],
      });

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      // The typed client answers on a microtask: let the loads land, then let change detection
      // carry the host's `isLoading()` into `<ix-form>`'s `externalLoading` input.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloudsync.update', [1, {
        attributes: { folder: mntPath },
        bwlimit: [
          { bandwidth: null, time: '9:00' },
          { bandwidth: 2048, time: '12:30' },
        ],
        create_empty_src_dirs: true,
        credentials: 2,
        description: 'Edited description',
        direction: Direction.Pull,
        enabled: false,
        encryption: false,
        exclude: [],
        follow_symlinks: true,
        include: ['/path1/**', '/path2/**'],
        path: mntPath,
        post_script: 'test post-script',
        pre_script: 'test pre-script',
        schedule: {
          dom: '*',
          dow: '0',
          hour: '0',
          minute: '0',
          month: '*',
        },
        snapshot: false,
        transfer_mode: TransferMode.Copy,
        transfers: 10,
      }, { force_path_conflicts: false }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('checks payload when use invalid s3 credentials', async () => {
      // What a failed `cloudsync.list_buckets` leaves the form in: the bucket is typed in.
      internals().bucketMode.set('input');
      spectator.detectChanges();

      const bucketInput = await getField('Bucket');
      await bucketInput.setValue('selected');

      expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
        attributes: expect.objectContaining({
          bucket: 'selected',
        }),
      }));

      await bucketInput.setValue('test-bucket');
      expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
        attributes: expect.objectContaining({
          bucket: 'test-bucket',
        }),
      }));
    });

    it('throws an error if `getPayload` is called when invalid values are present', () => {
      const bwlimitStr = '9:00, abc';
      patchModel({
        bwlimit: [bwlimitStr],
      });

      expect(() => spectator.component.getPayload()).toThrow(`Specified bandwidth limit ${bwlimitStr} is invalid`);
    });

    it('throws an error if `getPayload` is called with a typo value (i.e. "1o0")', () => {
      const bwlimitStr = '12:00, 1o0';
      patchModel({
        bwlimit: [bwlimitStr],
      });

      expect(() => spectator.component.getPayload()).toThrow(`Specified bandwidth limit ${bwlimitStr} is invalid`);
    });
  });

  describe('host-driven submit', () => {
    beforeEach(async () => {
      spectator = createComponent({
        props: {
          taskToEdit: existingTask,
        },
      });
      // The typed client answers the credential and provider loads on a microtask; let them land.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('emits closed and updates when saved via the host submit() entry point', async () => {
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');

      // The typed client answers on a microtask: let the loads land, then let change detection
      // carry the host's `isLoading()` into `<ix-form>`'s `externalLoading` input.
      await spectator.fixture.whenStable();
      spectator.detectChanges();
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'cloudsync.update',
        [1, expect.anything(), { force_path_conflicts: false }],
      );
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });

  describe('doesnt load buckets when user doesnt has roles', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: { taskToEdit: existingTask2 },
        providers: [
          mockProvider(CloudCredentialService, {
            getProviders: jest.fn(() => {
              return of([{
                name: CloudSyncProviderName.Http,
                title: 'Http',
                buckets: false,
                bucket_title: 'Bucket',
                task_schema: [],
                credentials_schema: [],
                credentials_oauth: null,
              },
              {
                name: CloudSyncProviderName.Mega,
                title: 'Mega',
                buckets: false,
                bucket_title: 'Bucket',
                task_schema: [],
                credentials_schema: [],
                credentials_oauth: null,
              },
              {
                name: CloudSyncProviderName.Storj,
                title: 'Storj',
                credentials_oauth: null,
                credentials_schema: [],
                buckets: true,
                bucket_title: 'Bucket',
                task_schema: [
                  {
                    property: 'fast_list',
                    schema: {
                      type: 'boolean',
                      _name_: 'fast_list',
                      title: 'Use --fast-list',
                      description: 'Use fewer transactions in exchange for more RAM. This may also speed up or slow down your\ntransfer. See [rclone documentation](https://rclone.org/docs/#fast-list) for more details.',
                      default: false,
                      _required_: false,
                    },
                  },
                ],
              }]);
              closedSpy = jest.spyOn(spectator.component.closed, 'emit');
            }),
            getCloudSyncCredentials: jest.fn(() => {
              return of([
                {
                  id: 1,
                  name: 'Storj',
                  provider: {
                    type: CloudSyncProviderName.Storj,
                    url: '',
                    access_key_id: 'julzdrlwyv37oixflnbyysbumg3q',
                    secret_access_key: 'jyncyw7oup4ad2fv3tectsaksdag73oi7633arrzdlj77gmmywmvo',
                  },
                },
              ]);
            }),
          }),
          mockProvider(AuthService, {
            hasRole: jest.fn(() => of(false)),
          }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.detectChanges();
    });

    it('doesnt load buckets', async () => {
      const buckets = await loader.getHarness(TnSelectHarness.with({ displayText: 'test3' }));
      await buckets.open();
      const options = await buckets.getOptions();
      expect(options).toEqual(['test3']);
    });
  });
});
