import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, signal, inject, input, output, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, min, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnBannerActionDirective,
  TnBannerComponent,
  TnCheckboxComponent,
  TnChipInputComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import {
  Observable, debounceTime, distinctUntilChanged, filter, map, of, skip,
} from 'rxjs';
import { slashRootNode } from 'app/constants/basic-root-nodes.constant';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudsyncTransferSetting, cloudsyncTransferSettingLabels } from 'app/enums/cloudsync-transfer-setting.enum';
import { ExplorerNodeType } from 'app/enums/explorer-type.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextCloudBackup } from 'app/helptext/data-protection/cloud-backup/cloud-backup';
import { CloudBackup, CloudBackupUpdate, toCloudBackup } from 'app/interfaces/cloud-backup.interface';
import { toCloudSyncDirectoryListing } from 'app/interfaces/cloud-sync-task.interface';
import { SelectOption, newOption } from 'app/interfaces/option.interface';
import { ExplorerNodeData, TreeNode } from 'app/interfaces/tree-node.interface';
import { CloudCredentialsSelectComponent } from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { addNewSelectOptionValueType } from 'app/modules/forms/custom-selects/ix-select-with-new-option.directive';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { DocsUrlService } from 'app/services/docs-url.service';
import { FilesystemService } from 'app/services/filesystem.service';

interface CloudBackupFormModel {
  path: string;
  cache_path: string | null;
  credentials: number | null;
  schedule: string;
  exclude: string[];
  pre_script: string;
  post_script: string;
  description: string;
  snapshot: boolean;
  absolute_paths: boolean;
  transfer_setting: CloudsyncTransferSetting;
  args: string;
  enabled: boolean;
  password: string;
  keep_last: number | null;
  rate_limit: number | null;

  folder: string;
  bucket: string;
  bucket_input: string;
}

const defaultModel: CloudBackupFormModel = {
  path: '',
  cache_path: null,
  credentials: null,
  schedule: CronPresetValue.Daily,
  exclude: [],
  pre_script: '',
  post_script: '',
  description: '',
  snapshot: false,
  absolute_paths: false,
  transfer_setting: CloudsyncTransferSetting.Default,
  args: '',
  enabled: true,
  password: '',
  keep_last: null,
  rate_limit: null,

  folder: '',
  bucket: '',
  bucket_input: '',
};

@Component({
  selector: 'ix-cloud-backup-form',
  templateUrl: './cloud-backup-form.component.html',
  styleUrls: ['./cloud-backup-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    AsyncPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    CloudCredentialsSelectComponent,
    SchedulerComponent,
    TnTestIdDirective,
    TranslateModule,
    TnBannerComponent,
    TnBannerActionDirective,
  ],
  providers: [SignalFormErrors],
})
export class CloudBackupFormComponent implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private filesystemService = inject(FilesystemService);
  private cloudCredentialService = inject(CloudCredentialService);
  private destroyRef = inject(DestroyRef);
  private docsUrl = inject(DocsUrlService);

  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly backupToEdit = input<CloudBackup | undefined>(undefined);

  // This form hosts `<ix-form>` directly and forwards its submit()/canSubmit()/isBusy()/closed, so it
  // follows the ix-form dual-host recipe rather than extending `SidePanelForm` (whose `submit()` drives a
  // subclass-owned form group + `canSubmit` signal — incompatible with delegating to the inner ix-form).
  /**
   * Fired on a successful submit when hosted in a `<tn-side-panel>`, carrying the saved record
   * (forwarded from `<ix-form>`, which shapes it with the submit's `closeWith`).
   */
  readonly closed = output<CloudBackup>();

  /** The inner `<ix-form>`, used to expose the host-facing dual-host surface. */
  private readonly ixForm = viewChild(IxFormComponent);

  get isNew(): boolean {
    return !this.backupToEdit();
  }

  protected readonly slashRootNode = [slashRootNode];

  protected readonly InputType = InputType;

  protected readonly newBucketOption = {
    label: this.translate.instant('Add new'),
    value: newOption,
    disabled: false,
  };

  private readonly model = signal<CloudBackupFormModel>({ ...defaultModel });

  private readonly credentials = computed(() => this.model().credentials);
  private readonly bucket = computed(() => this.model().bucket);
  private readonly bucketInput = computed(() => this.model().bucket_input);
  private readonly snapshot = computed(() => this.model().snapshot);

  /**
   * False on a new form until a credential is picked for the first time. Until then Bucket, New Bucket Name and
   * Folder all show, as they did while the Reactive form had not disabled any of them yet.
   */
  private readonly credentialsPicked = signal(false);

  private readonly hasNoCredentials = computed(() => this.credentialsPicked() && !this.credentials());

  protected readonly isNewBucketOptionSelected = computed(() => {
    return !this.hasNoCredentials() && this.bucket() === newOption;
  });

  /**
   * Fields that do not apply are hidden or disabled rather than removed: they skip validation, so a required
   * field the user cannot fill cannot block Save, and `activeValue()` leaves them out of the payload.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.path);
    required(path.credentials);
    required(path.schedule);
    required(path.description);
    required(path.password);
    required(path.keep_last);
    min(path.rate_limit, 1);

    hidden(path.bucket, { when: () => this.hasNoCredentials() });
    required(path.bucket);

    hidden(path.bucket_input, { when: () => this.credentialsPicked() && !this.isNewBucketOptionSelected() });
    required(path.bucket_input);

    hidden(path.folder, { when: () => this.hasNoCredentials() });
    required(path.folder);

    // Fixed once the task exists, and always off for a new task that backs up a snapshot.
    disabled(path.absolute_paths, { when: () => !this.isNew || this.snapshot() });

    this.serverErrors.apply(path);
  });

  protected isLoading = signal(false);

  bucketOptions$ = of<SelectOption[]>([]);
  transferSettings$ = this.api.call('cloud_backup.transfer_setting_choices').pipe(
    map((availableSettings) => {
      const allOptions = mapToOptions(cloudsyncTransferSettingLabels, this.translate);
      return allOptions.filter((option) => availableSettings.includes(option.value as CloudsyncTransferSetting));
    }),
  );

  fileNodeProvider: TreeNodeProvider;
  directoriesNodeProvider: TreeNodeProvider;
  protected readonly bucketNodeProvider = signal<TreeNodeProvider | undefined>(undefined);

  readonly newOption = newOption;
  readonly requiredRoles = [Role.CloudBackupWrite];
  protected readonly CloudSyncProviderName = CloudSyncProviderName;

  readonly helptext = helptextCloudBackup;
  readonly storjAccountUrl = 'https://www.storj.io/get-started';
  protected readonly documentationUrl = computed(() => {
    return this.docsUrl.versioned('https://www.truenas.com/docs/scale/dataprotection/truecloud/truecloudtasks/');
  });

  /** Host entry point (`<tn-side-panel>` footer Save) to trigger submission. */
  submit(): void {
    this.ixForm()?.submit();
  }

  /** Whether the form may be submitted right now; the `<tn-side-panel>` host reads this for its Save action. */
  canSubmit(): boolean {
    return this.ixForm()?.canSubmit() ?? false;
  }

  /** Whether the form is currently submitting; the host shows a progress bar while true. */
  isBusy(): boolean {
    return this.ixForm()?.isLoading() ?? false;
  }

  /** Host hook (`<tn-side-panel>` closeGuard) to confirm before discarding unsaved edits. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  constructor() {
    // Each of these skips the value the form opens with: loading a task is not a change.
    toObservable(this.credentials).pipe(
      filter((credentialId) => credentialId?.toString() !== addNewSelectOptionValueType),
      // A new form opens with no credential; an edited task's credential still has its buckets to load.
      filter((credentialId, index) => index > 0 || credentialId !== null),
      takeUntilDestroyed(),
    ).subscribe((credentialId) => this.onCredentialsChange(credentialId));

    toObservable(this.bucket).pipe(skip(1), takeUntilDestroyed()).subscribe((bucket) => {
      if (bucket === newOption) {
        this.form.bucket_input().value.set('');
      }
      this.setBucketNodeProvider();
    });

    toObservable(this.bucketInput).pipe(
      skip(1),
      debounceTime(300),
      distinctUntilChanged(),
      takeUntilDestroyed(),
    ).subscribe(() => this.setBucketNodeProvider());

    toObservable(this.snapshot).pipe(skip(1), filter(Boolean), takeUntilDestroyed()).subscribe(() => {
      if (this.isNew) {
        this.form.absolute_paths().value.set(false);
      }
    });
  }

  ngOnInit(): void {
    this.setFileNodeProvider();
    this.setDirectoriesNodeProvider();
    this.setBucketNodeProvider();

    const task = this.backupToEdit();
    if (task) {
      this.setTaskForEdit(task);
    }
  }

  loadBucketOptions(credentialId: number): void {
    this.isLoading.set(true);
    this.cloudCredentialService.getBuckets(credentialId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (buckets) => {
          const bucketOptions = buckets.map((bucket) => ({
            label: bucket.Name,
            value: bucket.Path,
            disabled: !bucket.Enabled,
          }));
          bucketOptions.unshift(this.newBucketOption);
          this.bucketOptions$ = of(bucketOptions);
          this.isLoading.set(false);
        },
        error: (error: unknown) => {
          this.serverErrors.handleValidationErrors(error);
          this.bucketOptions$ = of([this.newBucketOption]);
          this.isLoading.set(false);
        },
      });
  }

  getBucketsNodeProvider(): TreeNodeProvider {
    return (node: TreeNode<ExplorerNodeData>) => {
      const active = activeValue(this.form);
      let bucket = '';
      if (active.bucket !== undefined && active.bucket !== newOption) {
        bucket = active.bucket;
      } else if (active.bucket_input !== undefined) {
        bucket = active.bucket_input;
      }

      const data = {
        credentials: this.model().credentials,
        attributes: {
          bucket,
          folder: node.data.path,
        },
        args: '',
      };

      if (bucket === '') {
        delete data.attributes.bucket;
      }

      return this.api.call('cloudsync.list_directory', [data]).pipe(
        map((listing) => {
          const nodes: ExplorerNodeData[] = [];

          listing.map(toCloudSyncDirectoryListing).forEach((file) => {
            if (file.IsDir) {
              nodes.push({
                path: `${data.attributes.folder}/${file.Name}`.replace(/\/+/g, '/'),
                name: file.Decrypted ? file.Decrypted : file.Name,
                type: ExplorerNodeType.Directory,
                hasChildren: true,
              });
            }
          });

          return nodes;
        }),
      );
    };
  }

  setTaskForEdit(editingTask: CloudBackup): void {
    this.credentialsPicked.set(true);
    this.model.set(patchModelValue({ ...defaultModel }, toFormModel({
      ...editingTask,
      schedule: scheduleToCrontab(editingTask.schedule),
      cache_path: editingTask.cache_path ?? null,
      keep_last: editingTask.keep_last ?? null,
      rate_limit: editingTask.rate_limit ?? null,
      credentials: editingTask.credentials.id,
      folder: editingTask.attributes.folder as string,
      bucket: editingTask.attributes.bucket === newOption ? '' : editingTask.attributes.bucket as string || '',
    })));
  }

  protected handleSubmit = (): SubmitResult<CloudBackup, CloudBackup> => {
    const payload = this.prepareData();
    const task = this.backupToEdit();
    const request$: Observable<CloudBackup> = task
      ? this.api.call('cloud_backup.update', [task.id, payload]).pipe(map(toCloudBackup))
      : this.api.call('cloud_backup.create', [payload]).pipe(map(toCloudBackup));

    return {
      request$,
      successMessage: this.isNew
        ? this.translate.instant('Task created')
        : this.translate.instant('Task updated'),
      // Both hosts' listeners expect the saved record (slide-in close payload / panel `closed`).
      closeWith: (response) => response,
    };
  };

  private onCredentialsChange(credentialId: number | null): void {
    this.credentialsPicked.set(true);

    if (credentialId !== (this.backupToEdit()?.credentials?.id || null)) {
      this.form.bucket().value.set('');
    }

    if (credentialId) {
      this.loadBucketOptions(credentialId);
    }
  }

  private prepareData(): CloudBackupUpdate {
    // `folder`, `bucket`, `bucket_input` and `absolute_paths` can be hidden or disabled, and `activeValue()`
    // leaves one out while it is. The rest always apply.
    const active = activeValue(this.form);
    const attributes: CloudBackupUpdate['attributes'] = {
      folder: active.folder,
      bucket: active.bucket_input && active.bucket === newOption
        ? active.bucket_input
        : active.bucket,
    };

    const alwaysEnabled = omit(this.model(), ['folder', 'bucket', 'bucket_input', 'absolute_paths', 'schedule']);

    return {
      ...alwaysEnabled,
      ...('absolute_paths' in active ? { absolute_paths: active.absolute_paths } : {}),
      attributes,
      include: [],
      schedule: crontabToSchedule(this.model().schedule),
    };
  }

  private setFileNodeProvider(): void {
    this.fileNodeProvider = this.filesystemService.getFilesystemNodeProvider({
      datasetsAndZvols: true,
    });
  }

  private setDirectoriesNodeProvider(): void {
    this.directoriesNodeProvider = this.filesystemService.getFilesystemNodeProvider({
      directoriesOnly: true,
    });
  }

  private setBucketNodeProvider(): void {
    this.bucketNodeProvider.set(this.getBucketsNodeProvider());
  }
}
