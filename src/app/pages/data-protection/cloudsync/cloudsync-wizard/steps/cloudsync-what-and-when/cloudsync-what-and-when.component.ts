import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, Type,
  computed, effect, input, output, inject, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, min, required,
} from '@angular/forms/signals';
import { NavigationExtras, Router } from '@angular/router';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnDialog, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
  TnStepperPreviousDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { find, omit } from 'lodash-es';
import {
  EMPTY,
  catchError, combineLatest, filter, map, merge, of, skip, switchMap, tap,
} from 'rxjs';
import { slashRootNode } from 'app/constants/basic-root-nodes.constant';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { Direction, directionNames } from 'app/enums/direction.enum';
import { ExplorerNodeType } from 'app/enums/explorer-type.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { TransferMode, transferModeNames } from 'app/enums/transfer-mode.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { prepareBwlimit } from 'app/helpers/bwlimit.utils';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextCloudSync } from 'app/helptext/data-protection/cloudsync/cloudsync';
import { CloudSyncListDirectoryParams, CloudSyncTaskUpdate, toCloudSyncDirectoryListing } from 'app/interfaces/cloud-sync-task.interface';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { newOption, SelectOption } from 'app/interfaces/option.interface';
import { ExplorerNodeData, TreeNode } from 'app/interfaces/tree-node.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SidePanelForm } from 'app/modules/slide-ins/side-panel-form.directive';
import { ignoreTranslation, TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import { CreateStorjBucketDialog } from 'app/pages/data-protection/cloudsync/create-storj-bucket-dialog/create-storj-bucket-dialog.component';
import { TransferModeExplanationComponent } from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { validateSameParent } from 'app/pages/data-protection/cloudsync/utils/validate-same-parent';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';

/**
 * Which Bucket control the selected credential gets: none (its provider has no buckets, or they are still
 * loading), the list of its buckets, or free text when listing them failed.
 */
type BucketMode = 'none' | 'select' | 'input';

/** The options a provider's `task_schema` may offer, each a field of the form. */
type TaskSchemaOption = 'task_encryption' | 'fast_list' | 'chunk_size' | 'storage_class';

/**
 * The step shows only some of these. The rest are the task's defaults, sent as they are, or provider options
 * that are sent only while the credential's provider offers them.
 */
export interface CloudSyncWhatAndWhenModel {
  description: string;
  direction: Direction;
  transfer_mode: TransferMode;
  path_destination: string;
  path_source: string[];

  credentials: number | null;
  bucket: string;
  bucket_input: string;
  acknowledge_abuse: boolean;
  folder_destination: string;
  folder_source: string[];
  bucket_policy_only: boolean;

  cloudsync_picker: string;
  enabled: boolean;

  snapshot: boolean;
  create_empty_src_dirs: boolean;
  follow_symlinks: boolean;
  pre_script: string;
  post_script: string;
  exclude: string[];
  task_encryption: string;
  storage_class: string;
  chunk_size: number | null;
  fast_list: boolean;
  encryption: boolean;
  filename_encryption: boolean;
  encryption_password: string;
  encryption_salt: string;
  transfers: number;
  bwlimit: string[];
}

function createDefaultModel(): CloudSyncWhatAndWhenModel {
  return {
    description: '',
    direction: Direction.Pull,
    transfer_mode: TransferMode.Copy,
    path_destination: mntPath,
    path_source: [mntPath],

    credentials: null,
    bucket: '',
    bucket_input: '',
    acknowledge_abuse: false,
    folder_destination: '',
    folder_source: [],
    bucket_policy_only: false,

    cloudsync_picker: CronPresetValue.Daily,
    enabled: true,

    snapshot: false,
    create_empty_src_dirs: false,
    follow_symlinks: false,
    pre_script: '',
    post_script: '',
    exclude: [],
    task_encryption: '',
    storage_class: '',
    chunk_size: 96,
    fast_list: false,
    encryption: false,
    filename_encryption: true,
    encryption_password: '',
    encryption_salt: '',
    transfers: 4,
    bwlimit: [],
  };
}

@Component({
  selector: 'ix-cloudsync-what-and-when',
  templateUrl: './cloudsync-what-and-when.component.html',
  styleUrls: ['./cloudsync-what-and-when.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SignalFormErrors],
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    AsyncPipe,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TnInputComponent,
    TransferModeExplanationComponent,
    SchedulerComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperPreviousDirective,
    RequiresRolesDirective,
    TranslateModule,
  ],
})
export class CloudSyncWhatAndWhenComponent {
  private api = inject(ApiService);
  private formPanel = inject(FormSidePanelService);
  private dialog = inject(DialogService);
  private translate = inject(TranslateService);
  private filesystemService = inject(FilesystemService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private cloudCredentialService = inject(CloudCredentialService);
  private tnDialog = inject(TnDialog);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  readonly credentialId = input<number>();
  readonly loading = input(false);

  readonly save = output();

  protected readonly slashRootNode = [slashRootNode];
  protected readonly Direction = Direction;

  private readonly credentialsList = signal<CloudSyncCredential[]>([]);
  private readonly providersList = signal<CloudSyncProvider[]>([]);

  /** True once the credentials and providers for the current `credentialId` have loaded. */
  private readonly isReady = signal(false);

  private readonly model = signal<CloudSyncWhatAndWhenModel>(createDefaultModel());

  private readonly credentials = computed(() => this.model().credentials);
  private readonly bucket = computed(() => this.model().bucket);
  private readonly isPull = computed(() => this.model().direction === Direction.Pull);

  private readonly targetCredentials = computed(() => find(this.credentialsList(), { id: this.credentials() }));
  private readonly targetProvider = computed(() => {
    return find(this.providersList(), { name: this.targetCredentials()?.provider?.type });
  });

  private readonly providerHasBuckets = computed(() => {
    return Boolean(this.targetCredentials() && this.targetProvider()?.buckets);
  });

  private readonly bucketMode = signal<BucketMode>('none');

  /**
   * Folder browses inside a bucket, so for providers with buckets it stays disabled until one is chosen:
   * listing without a bucket fails with `[EINVAL] cloud_sync.attributes.bucket: Field required`.
   */
  private readonly isBucketMissing = computed(() => {
    if (!this.providerHasBuckets()) {
      return false;
    }

    const { bucket, bucket_input: bucketInput } = this.model();
    if (this.bucketMode() === 'select') {
      return !bucket || bucket === newOption;
    }
    return this.bucketMode() !== 'input' || !bucketInput;
  });

  /**
   * Fields that do not apply are hidden or disabled: they skip validation, and `activeValue()` leaves them out
   * of the payload, as a disabled Reactive control was left out of `form.value`.
   */
  readonly form = form(this.model, (path) => {
    required(path.description);
    required(path.direction);
    required(path.transfer_mode);
    required(path.cloudsync_picker);

    // A pull lands in one local directory; a push sends one or more of them.
    hidden(path.path_destination, { when: () => !this.isPull() });
    required(path.path_destination);
    hidden(path.path_source, { when: () => this.isPull() });
    requiredList(path.path_source);
    validateSameParent(path.path_source);

    hidden(path.bucket, { when: () => this.bucketMode() !== 'select' });
    hidden(path.bucket_input, { when: () => this.bucketMode() !== 'input' });
    required(path.bucket_input);

    hidden(path.folder_source, { when: () => !this.credentials() || !this.isPull() });
    disabled(path.folder_source, { when: () => this.isBucketMissing() });
    validateSameParent(path.folder_source);
    hidden(path.folder_destination, { when: () => !this.credentials() || this.isPull() });
    disabled(path.folder_destination, { when: () => this.isBucketMissing() });

    hidden(path.bucket_policy_only, {
      when: () => this.targetProvider()?.name !== CloudSyncProviderName.GoogleCloudStorage,
    });
    hidden(path.acknowledge_abuse, {
      when: () => this.targetCredentials()?.provider?.type !== CloudSyncProviderName.GoogleDrive,
    });
    hidden(path.task_encryption, { when: () => !this.hasTaskOption('task_encryption') });
    hidden(path.fast_list, { when: () => !this.hasTaskOption('fast_list') });
    hidden(path.chunk_size, { when: () => !this.hasTaskOption('chunk_size') });
    min(path.chunk_size, 5);
    hidden(path.storage_class, { when: () => !this.hasTaskOption('storage_class') });

    disabled(path.snapshot, {
      when: ({ valueOf }) => this.isPull() || valueOf(path.transfer_mode) === TransferMode.Move,
    });

    // The wizard has no Encryption field, so these are never sent.
    hidden(path.filename_encryption, { when: ({ valueOf }) => !valueOf(path.encryption) });
    hidden(path.encryption_password, { when: ({ valueOf }) => !valueOf(path.encryption) });
    hidden(path.encryption_salt, { when: ({ valueOf }) => !valueOf(path.encryption) });

    this.serverErrors.apply(path);
  });

  /** Drives the stepper's linear gating. */
  readonly completed = computed(() => this.form().valid());

  /** Azure and Hubic call a bucket a container. */
  protected readonly bucketTexts = computed(() => {
    const providerType = this.targetCredentials()?.provider?.type;
    if (providerType === CloudSyncProviderName.MicrosoftAzure || providerType === CloudSyncProviderName.Hubic) {
      return {
        label: this.translate.instant('Container'),
        tooltip: this.translate.instant('Select the pre-defined container to use.'),
      };
    }
    return {
      label: helptextCloudSync.bucketLabel,
      tooltip: helptextCloudSync.bucketTooltip,
    };
  });

  protected readonly bucketOptions = signal<SelectOption[]>([]);

  protected readonly fileNodeProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });
  protected readonly bucketNodeProvider = signal<TreeNodeProvider>(this.getBucketsNodeProvider());

  readonly directionOptions$ = of(mapToOptions(directionNames, this.translate));
  readonly transferModeOptions$ = of(mapToOptions(transferModeNames, this.translate));
  readonly helptext = helptextCloudSync;
  protected readonly requiredRoles = [Role.CloudSyncWrite];
  readonly transferModeTooltip = `
    ${helptextCloudSync.syncModeExplanation}<br><br>
    ${helptextCloudSync.copyModeExplanation}<br><br>
    ${helptextCloudSync.moveModeExplanation}
  `;

  constructor() {
    this.serverErrors.connect(this.form);

    // The credential picked on the first step. The lists are fetched again each time, since it may have just
    // been made there through Add New.
    toObservable(this.credentialId).pipe(
      filter(Boolean),
      tap(() => this.isReady.set(false)),
      switchMap((credentialId) => combineLatest([
        this.cloudCredentialService.getProviders(),
        this.cloudCredentialService.getCloudSyncCredentials(),
      ]).pipe(
        tap(([providers, credentials]) => {
          this.providersList.set(providers);
          this.credentialsList.set(credentials);
          this.form.credentials().value.set(credentialId);
          this.isReady.set(true);
        }),
        catchError((error: unknown) => {
          this.serverErrors.handleValidationErrors(error);
          return EMPTY;
        }),
      )),
      takeUntilDestroyed(),
    ).subscribe();

    effect(() => {
      this.credentials();
      if (!this.isReady()) {
        return;
      }
      untracked(() => this.onCredentialsChange());
    });

    toObservable(this.bucket).pipe(skip(1), takeUntilDestroyed()).subscribe((bucket) => this.onBucketChange(bucket));

    // Until the user edits the Description, it follows the path picked.
    merge(
      toObservable(computed(() => this.model().path_source)).pipe(skip(1)),
      toObservable(computed(() => this.model().path_destination)).pipe(skip(1)),
    ).pipe(
      filter(Boolean),
      map((values) => (Array.isArray(values) ? values.join('/') : values)),
      takeUntilDestroyed(),
    ).subscribe((path) => this.updateDescriptionPath(path));
  }

  onSave(): void {
    this.save.emit();
  }

  getPayload(): CloudSyncTaskUpdate {
    // `activeValue()` leaves out hidden and disabled fields, so what is read from it is only sent while it applies.
    const active = activeValue(this.form);
    const model = this.model();
    const attributes: CloudSyncTaskUpdate['attributes'] = {};

    const attributesToFill = [
      'bucket', 'bucket_input', 'bucket_policy_only', 'task_encryption',
      'storage_class', 'fast_list', 'chunk_size', 'acknowledge_abuse',
    ] as const;

    const value = {
      ...omit(active, [
        'path_source', 'path_destination', 'folder_source', 'folder_destination', 'cloudsync_picker',
        ...attributesToFill,
      ]),
      attributes,
      include: undefined,
      path: undefined,
      bwlimit: prepareBwlimit(model.bwlimit),
      schedule: model.cloudsync_picker ? crontabToSchedule(model.cloudsync_picker) : {},
      snapshot: model.direction === Direction.Pull ? false : active.snapshot,
    } as CloudSyncTaskUpdate;

    // Several directories go as their shared parent plus an include list of their names.
    const toParentAndInclude = (directories: string[]): { parent: string; include: string[] } => ({
      parent: directories[directories.length - 1].split('/').slice(0, -1).join('/'),
      include: directories.map((directory) => `/${directory.split('/').pop()}/**`),
    });

    if (model.direction === Direction.Pull) {
      value.path = active.path_destination;

      const folderSource = active.folder_source ?? [];
      if (!folderSource.length) {
        attributes.folder = '/';
      } else if (folderSource.length === 1) {
        attributes.folder = folderSource[0];
      } else {
        const { parent, include } = toParentAndInclude(folderSource);
        attributes.folder = parent;
        value.include = include;
      }
    } else {
      // An empty Folder means the bucket root. The middleware requires the field, so it must be sent.
      attributes.folder = active.folder_destination || '/';

      const pathSource = active.path_source ?? [];
      if (!pathSource.length) {
        value.path = '/';
      } else if (pathSource.length === 1) {
        value.path = pathSource[0];
      } else {
        const { parent, include } = toParentAndInclude(pathSource);
        value.path = parent;
        value.include = include;
      }
    }

    attributesToFill.forEach((name) => {
      const attribute = active[name];
      if (attribute === undefined || attribute === null || attribute === '') {
        return;
      }
      // Bucket is one attribute, whichever of its two controls it was entered in.
      attributes[name === 'bucket_input' ? 'bucket' : name] = attribute;
    });

    return value;
  }

  openAdvanced(): void {
    this.dialog.confirm({
      title: this.translate.instant('Switch to Advanced Options'),
      message: this.translate.instant('Switching to Advanced Options will lose data entered on the second step. Do you want to continue?'),
      buttonText: this.translate.instant('Continue'),
      cancelText: this.translate.instant('Cancel'),
      hideCheckbox: true,
    }).pipe(
      filter(Boolean),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.formPanel.swap(CloudSyncFormComponent as unknown as Type<SidePanelForm>, {
        title: this.translate.instant('Add Cloud Sync Task'),
        wide: true,
      });
    });
  }

  private hasTaskOption(option: TaskSchemaOption): boolean {
    return Boolean(this.targetProvider()?.task_schema?.some((item) => item.property === option));
  }

  private onCredentialsChange(): void {
    this.form.folder_source().value.set([]);
    this.bucketMode.set('none');

    if (!this.credentials()) {
      return;
    }

    this.setBucketNodeProvider();
    if (this.providerHasBuckets()) {
      this.loadBucketOptions();
    }
  }

  private onBucketChange(bucket: string): void {
    if (bucket !== newOption) {
      // The folder tree lists the bucket picked, so it starts over for a new one.
      this.setBucketNodeProvider();
      return;
    }

    const dialogRef = this.tnDialog.open(CreateStorjBucketDialog, {
      width: '500px',
      data: {
        credentialsId: this.credentials(),
      },
    });
    dialogRef.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((created: string | false) => {
      if (created !== false) {
        this.loadBucketOptions();
        this.form.bucket().value.set(created);
      } else {
        this.form.bucket().value.set('');
      }
    });
  }

  private loadBucketOptions(): void {
    const credential = this.targetCredentials();
    if (!credential) {
      throw new Error('Credential not found');
    }

    this.cloudCredentialService.getBuckets(credential.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (buckets) => {
          const bucketOptions = buckets.map((bucket) => ({
            label: bucket.Name,
            value: bucket.Path,
            disabled: !bucket.Enabled,
          }));
          if (credential.provider.type === CloudSyncProviderName.Storj) {
            bucketOptions.unshift({
              label: this.translate.instant('Add new'),
              value: newOption,
              disabled: false,
            });
          }
          this.bucketOptions.set(bucketOptions);
          this.bucketMode.set('select');
        },
        error: (error: unknown) => {
          // The buckets cannot be listed, so the bucket is typed in instead.
          this.bucketMode.set('input');
          this.dialog.closeAllDialogs();
          const apiError = extractApiErrorDetails(error);
          if (!apiError) {
            this.errorHandler.showErrorModal(error);
            return;
          }

          this.dialog.confirm({
            title: apiError.extra
              ? ignoreTranslation((apiError.extra as { excerpt: string }).excerpt)
              : `${this.translate.instant('Error: ')}${apiError.error}` as TranslatedString,
            message: ignoreTranslation(apiError.reason),
            hideCheckbox: true,
            buttonText: this.translate.instant('Fix Credential'),
          }).pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            const extra: NavigationExtras = { state: { editCredential: 'cloudcredentials', id: credential.id } };
            this.router.navigate(['/', 'credentials', 'backup-credentials'], extra);
          });
        },
      });
  }

  private getBucketsNodeProvider(): TreeNodeProvider {
    return (node: TreeNode<ExplorerNodeData>) => {
      // Whichever Bucket control shows; neither does for a provider without buckets.
      const active = activeValue(this.form);
      const bucket = active.bucket ?? active.bucket_input ?? '';
      const model = this.model();

      const data = {
        credentials: model.credentials,
        encryption: !!model.encryption,
        filename_encryption: !!model.filename_encryption,
        encryption_password: model.encryption_password,
        encryption_salt: model.encryption_salt,
        attributes: {
          bucket,
          folder: node.data.path,
        },
        args: '',
      } as CloudSyncListDirectoryParams;

      if (bucket === '') {
        delete data.attributes.bucket;
      }

      return this.api.call('cloudsync.list_directory', [data]).pipe(
        map((listing) => {
          const nodes: ExplorerNodeData[] = [];

          listing.map(toCloudSyncDirectoryListing).forEach((file) => {
            if (file.IsDir) {
              nodes.push({
                path: `${String(data.attributes.folder)}/${file.Name}`.replace(/\/+/g, '/'),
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

  private setBucketNodeProvider(): void {
    this.bucketNodeProvider.set(this.getBucketsNodeProvider());
  }

  private updateDescriptionPath(path: string): void {
    const description = this.form.description();
    if (!description.touched()) {
      const [name] = description.value().split(' - ');
      description.value.set(`${name} - ${path}`);
    }
  }
}
