import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, Type,
  computed, effect, inject, input, output, signal, untracked, viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  SchemaPath, disabled, form, hidden, min, required, validate,
} from '@angular/forms/signals';
import { NavigationExtras, Router, RouterLink } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType,
  TnCheckboxComponent,
  TnChipInputComponent,
  TnDialog,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnIconComponent,
  TnInputComponent,
  TnSelectComponent,
  TnTestIdDirective,
  TnTooltipDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import {
  find, isUndefined, omit, omitBy,
} from 'lodash-es';
import {
  EMPTY,
  Observable, forkJoin, of,
} from 'rxjs';
import {
  catchError,
  filter, map, skip, switchMap, tap,
} from 'rxjs/operators';
import { slashRootNode } from 'app/constants/basic-root-nodes.constant';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { Direction, directionNames } from 'app/enums/direction.enum';
import { ExplorerNodeType } from 'app/enums/explorer-type.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { TransferMode, transferModeNames } from 'app/enums/transfer-mode.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { prepareBwlimit } from 'app/helpers/bwlimit.utils';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextCloudSync } from 'app/helptext/data-protection/cloudsync/cloudsync';
import { CloudSyncTaskUi, CloudSyncTaskUpdate, toCloudSyncDirectoryListing } from 'app/interfaces/cloud-sync-task.interface';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { SelectOption, newOption } from 'app/interfaces/option.interface';
import { ExplorerNodeData, TreeNode } from 'app/interfaces/tree-node.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CloudCredentialsSelectComponent } from 'app/modules/forms/custom-selects/cloud-credentials-select/cloud-credentials-select.component';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList, validateBwlimit } from 'app/modules/forms/signal-forms/signal-validators';
import { SchedulerComponent } from 'app/modules/scheduler/components/scheduler/scheduler.component';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { CronPresetValue } from 'app/modules/scheduler/utils/get-default-crontab-presets.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { SidePanelForm } from 'app/modules/slide-ins/side-panel-form.directive';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ignoreTranslation, TranslatedString } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { CloudSyncWizardComponent } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.component';
import { CreateStorjBucketDialog } from 'app/pages/data-protection/cloudsync/create-storj-bucket-dialog/create-storj-bucket-dialog.component';
import { CustomTransfersDialog } from 'app/pages/data-protection/cloudsync/custom-transfers-dialog/custom-transfers-dialog.component';
import { TransferModeExplanationComponent } from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';

const customOptionValue = -1;

/**
 * Which Bucket control the selected credential gets: none (its provider has no buckets, or they are still
 * loading), the list of its buckets, or free text when listing them failed.
 */
type BucketMode = 'none' | 'select' | 'input';

interface CloudSyncFormModel {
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
  transfers: number | null;
  bwlimit: string[];
}

function createDefaultModel(): CloudSyncFormModel {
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
    filename_encryption: false,
    encryption_password: '',
    encryption_salt: '',
    transfers: 4,
    bwlimit: [],
  };
}

/** The options a provider's `task_schema` may offer, each a field of the form. */
type TaskSchemaOption = 'task_encryption' | 'fast_list' | 'chunk_size' | 'storage_class';

@Component({
  selector: 'ix-cloudsync-form',
  templateUrl: './cloudsync-form.component.html',
  styleUrls: ['./cloudsync-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [CloudCredentialService, SignalFormErrors],
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    AsyncPipe,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnChipInputComponent,
    TransferModeExplanationComponent,
    TnTestIdDirective,
    TnIconComponent,
    TnTooltipDirective,
    RouterLink,
    CloudCredentialsSelectComponent,
    SchedulerComponent,
    TranslateModule,
  ],
})
export class CloudSyncFormComponent implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  protected router = inject(Router);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private snackbar = inject(SnackbarService);
  private dialogService = inject(DialogService);
  protected tnDialog = inject(TnDialog);
  private filesystemService = inject(FilesystemService);
  protected cloudCredentialService = inject(CloudCredentialService);
  private authService = inject(AuthService);
  private formPanel = inject(FormSidePanelService);
  private destroyRef = inject(DestroyRef);

  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly taskToEdit = input<CloudSyncTaskUi | undefined>(undefined);

  // This form hosts `<ix-form>` directly and forwards its submit()/canSubmit()/isBusy()/closed, so it
  // follows the ix-form dual-host recipe rather than extending `SidePanelForm` (whose `submit()` drives a
  // subclass-owned form group + `canSubmit` signal — incompatible with delegating to the inner ix-form).
  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (forwarded from `<ix-form>`). */
  readonly closed = output<boolean>();

  /** The inner `<ix-form>`, used to expose the host-facing dual-host surface. */
  private readonly ixForm = viewChild(IxFormComponent);

  protected readonly InputType = InputType;

  protected get isNew(): boolean {
    return !this.taskToEdit();
  }

  /**
   * Secondary footer action rendered by the `<tn-side-panel>` host. Only in create mode (reached by
   * swapping out of the wizard) — editing an existing task has no wizard to switch back to.
   */
  get footerActions(): SidePanelFooterAction[] {
    const actions: SidePanelFooterAction[] = [{
      label: this.helptext.dryRunButton,
      testId: 'dry-run',
      requiredRoles: this.requiredRoles,
      disabled: () => this.form().invalid() || this.isLoading() || (this.ixForm()?.isSubmitting() ?? false),
      onClick: () => this.onDryRun(),
    }];
    if (this.isNew) {
      actions.push({
        label: T('Switch To Wizard'),
        testId: 'switch-to-wizard',
        disabled: () => this.ixForm()?.isSubmitting() ?? false,
        onClick: () => this.onSwitchToWizard(),
      });
    }
    return actions;
  }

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

  protected readonly slashRootNode = [slashRootNode];

  private readonly credentialsList = signal<CloudSyncCredential[]>([]);
  private readonly providersList = signal<CloudSyncProvider[]>([]);

  /** True once the credentials and providers have loaded, which is when a credential can be acted on. */
  private readonly isReady = signal(false);

  private readonly model = signal<CloudSyncFormModel>(createDefaultModel());

  private readonly credentials = computed(() => this.model().credentials);
  private readonly bucket = computed(() => this.model().bucket);
  private readonly transfers = computed(() => this.model().transfers);
  private readonly filenameEncryption = computed(() => this.model().filename_encryption);
  private readonly isPull = computed(() => this.model().direction === Direction.Pull);

  private readonly targetCredentials = computed(() => find(this.credentialsList(), { id: this.credentials() }));
  private readonly targetProvider = computed(() => {
    return find(this.providersList(), { name: this.targetCredentials()?.provider.type });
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
   * Fields that do not apply are hidden or disabled rather than removed: they skip validation, so a required
   * field the user cannot see cannot block Save, and `activeValue()` leaves them out of the payload.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.description);
    required(path.direction);
    required(path.transfer_mode);
    required(path.credentials);
    required(path.cloudsync_picker);

    // A pull lands in one local directory; a push sends one or more of them.
    hidden(path.path_destination, { when: () => !this.isPull() });
    required(path.path_destination);
    hidden(path.path_source, { when: () => this.isPull() });
    requiredList(path.path_source);
    this.validateSameParent(path.path_source);

    hidden(path.bucket, { when: () => this.bucketMode() !== 'select' });
    hidden(path.bucket_input, { when: () => this.bucketMode() !== 'input' });
    required(path.bucket_input);

    hidden(path.folder_source, { when: () => !this.credentials() || !this.isPull() });
    disabled(path.folder_source, { when: () => this.isBucketMissing() });
    this.validateSameParent(path.folder_source);
    hidden(path.folder_destination, { when: () => !this.credentials() || this.isPull() });
    disabled(path.folder_destination, { when: () => this.isBucketMissing() });

    hidden(path.bucket_policy_only, {
      when: () => this.targetProvider()?.name !== CloudSyncProviderName.GoogleCloudStorage,
    });
    hidden(path.acknowledge_abuse, {
      when: () => this.targetCredentials()?.provider.type !== CloudSyncProviderName.GoogleDrive,
    });
    hidden(path.task_encryption, { when: () => !this.hasTaskOption('task_encryption') });
    hidden(path.fast_list, { when: () => !this.hasTaskOption('fast_list') });
    hidden(path.chunk_size, { when: () => !this.hasTaskOption('chunk_size') });
    min(path.chunk_size, 5);
    hidden(path.storage_class, { when: () => !this.hasTaskOption('storage_class') });

    hidden(path.snapshot, {
      when: ({ valueOf }) => this.isPull() || valueOf(path.transfer_mode) === TransferMode.Move,
    });

    hidden(path.filename_encryption, { when: ({ valueOf }) => !valueOf(path.encryption) });
    hidden(path.encryption_password, { when: ({ valueOf }) => !valueOf(path.encryption) });
    hidden(path.encryption_salt, { when: ({ valueOf }) => !valueOf(path.encryption) });

    validateBwlimit(path.bwlimit);

    this.serverErrors.apply(path);
  });

  protected isLoading = signal(false);

  /** Azure and Hubic call a bucket a container. */
  protected readonly bucketTexts = computed(() => {
    const providerType = this.targetCredentials()?.provider.type;
    if (providerType === CloudSyncProviderName.MicrosoftAzure || providerType === CloudSyncProviderName.Hubic) {
      return {
        label: this.translate.instant('Container'),
        tooltip: this.translate.instant('Select the pre-defined container to use.'),
        inputTooltip: this.translate.instant('Input the pre-defined container to use.'),
      };
    }
    return {
      label: helptextCloudSync.bucketLabel,
      tooltip: helptextCloudSync.bucketTooltip,
      inputTooltip: helptextCloudSync.bucketInputTooltip,
    };
  });

  readonly transferModeTooltip = `
    ${helptextCloudSync.syncModeExplanation}<br><br>
    ${helptextCloudSync.copyModeExplanation}<br><br>
    ${helptextCloudSync.moveModeExplanation}
  `;

  readonly helptext = helptextCloudSync;
  protected readonly requiredRoles = [Role.CloudSyncWrite];

  readonly directionOptions$ = of(mapToOptions(directionNames, this.translate));
  readonly transferModeOptions$ = of(mapToOptions(transferModeNames, this.translate));

  readonly encryptionOptions$ = of([
    { label: 'AES-256', value: 'AES256' },
  ]);

  readonly storageClassOptions$ = of([
    { label: 'Standard', value: 'STANDARD' },
    { label: 'Reduced Redundancy', value: 'REDUCED_REDUNDANCY' },
    { label: 'Standard-IA', value: 'STANDARD_IA' },
    { label: 'One Zone-IA', value: 'ONEZONE_IA' },
    { label: 'Intelligent-Tiering', value: 'INTELLIGENT_TIERING' },
    { label: 'Glacier', value: 'GLACIER' },
    { label: 'Glacier Instant Retrieval', value: 'GLACIER_IR' },
    { label: 'Glacier Deep Archive', value: 'DEEP_ARCHIVE' },
  ]);

  private readonly transfersDefaultOptions = [
    { label: this.translate.instant('Low Bandwidth (4)'), value: 4 },
    { label: this.translate.instant('Medium Bandwidth (8)'), value: 8 },
    { label: this.translate.instant('High Bandwidth (16)'), value: 16 },
  ];

  private readonly transfersCustomOption = { label: this.translate.instant('Custom'), value: customOptionValue };

  protected readonly transfersOptions = signal<SelectOption<number>[]>(
    [...this.transfersDefaultOptions, this.transfersCustomOption],
  );

  protected readonly bucketOptions = signal<SelectOption[]>([]);

  protected readonly hasRequiredRoles = toSignal(this.authService.hasRole(this.requiredRoles));

  protected readonly fileNodeProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });
  protected readonly bucketNodeProvider = signal<TreeNodeProvider | undefined>(undefined);

  /** False until the first credential has been acted on, which is the one the form opened with. */
  private credentialsHandled = false;

  constructor() {
    effect(() => {
      const credentials = this.credentials();
      if (!this.isReady()) {
        return;
      }
      untracked(() => this.onCredentialsChange(credentials));
    });

    // Each of these skips the value the form opens with: loading a task is not a change.
    toObservable(this.bucket).pipe(skip(1), takeUntilDestroyed()).subscribe((bucket) => this.onBucketChange(bucket));

    toObservable(this.transfers).pipe(skip(1), takeUntilDestroyed()).subscribe((transfers) => {
      this.onTransfersChange(transfers);
    });

    toObservable(this.filenameEncryption).pipe(
      skip(1),
      filter(Boolean),
      switchMap(() => this.dialogService.confirm({
        title: this.translate.instant('Warning'),
        message: this.translate.instant(
          'This option is experimental in rclone and we recommend you do not use it. Are you sure you want to continue?',
        ),
      })),
      filter((confirmed) => !confirmed),
      takeUntilDestroyed(),
    ).subscribe(() => this.form.filename_encryption().value.set(false));
  }

  private fetchCloudSyncCredentialsList(): Observable<CloudSyncCredential[]> {
    return this.cloudCredentialService.getCloudSyncCredentials().pipe(
      tap((credentials) => this.credentialsList.set(credentials)),
    );
  }

  getProviders(): Observable<CloudSyncProvider[]> {
    return this.cloudCredentialService.getProviders().pipe(
      tap((providers) => this.providersList.set(providers)),
    );
  }

  ngOnInit(): void {
    const task = this.taskToEdit();
    if (task) {
      this.setTaskForEdit(task);
    }

    this.getInitialData();
  }

  private hasTaskOption(option: TaskSchemaOption): boolean {
    return Boolean(this.targetProvider()?.task_schema?.some((item) => item.property === option));
  }

  /** Several picked directories are sent as one parent and an include list, so they must share a parent. */
  private validateSameParent(path: SchemaPath<string[]>): void {
    validate(path, ({ value }) => {
      const sources = value();
      if (!Array.isArray(sources) || !sources.length) {
        return null;
      }

      const parents = sources.map((source) => source.split('/').slice(0, -1).join('/'));
      if (parents.every((parent) => parent === parents[0])) {
        return null;
      }

      return {
        kind: 'misMatchDirectories',
        message: this.translate.instant(
          'All selected directories must be at the same level, i.e., must have the same parent directory.',
        ),
      };
    });
  }

  private onCredentialsChange(credentials: number | null): void {
    // The credential the form opened with is not a change, so a loaded task keeps its Folder.
    if (this.credentialsHandled) {
      this.form.folder_source().value.set([]);
    }
    this.credentialsHandled = true;
    this.bucketMode.set('none');

    if (!credentials) {
      return;
    }

    if (this.targetCredentials()) {
      this.handleCredentialsChange();
      return;
    }

    // Not in the list, so it was just made through the select's Add New.
    this.fetchCloudSyncCredentialsList().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.handleCredentialsChange(),
    });
  }

  private handleCredentialsChange(): void {
    this.setBucketNodeProvider();

    if (this.providerHasBuckets()) {
      this.isLoading.set(true);
      this.loadBucketOptions();
    }
  }

  private onBucketChange(bucket: string): void {
    if (bucket !== newOption) {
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
      if (created) {
        this.isLoading.set(true);
        this.loadBucketOptions();
        this.form.bucket().value.set(created);
      } else {
        this.form.bucket().value.set('');
      }
    });
  }

  private onTransfersChange(value: number | null): void {
    if (value === customOptionValue) {
      const dialogRef = this.tnDialog.open(CustomTransfersDialog);
      dialogRef.closed.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((transfers: number) => {
        if (this.isCustomTransfers(transfers)) {
          this.setTransfersOptions(true, transfers);
        }
        this.form.transfers().value.set(transfers || null);
      });
    } else if (!this.isCustomTransfers(value)) {
      this.setTransfersOptions(false, value);
    }
  }

  private loadBucketOptions(): void {
    if (!this.hasRequiredRoles()) {
      this.isLoading.set(false);
      const bucket = this.taskToEdit()?.attributes?.bucket as string;
      if (bucket) {
        this.bucketOptions.set([{ label: bucket, value: bucket }]);
        this.bucketMode.set('select');
        this.form.bucket().value.set(bucket);
      }
      return;
    }
    const targetCredentials = this.targetCredentials();
    if (!targetCredentials) {
      return;
    }

    this.cloudCredentialService.getBuckets(targetCredentials.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (buckets) => {
          const bucketOptions = buckets.map((bucket) => ({
            label: bucket.Name,
            value: bucket.Path,
            disabled: !bucket.Enabled,
          }));
          if (targetCredentials.provider.type === CloudSyncProviderName.Storj) {
            bucketOptions.unshift({
              label: this.translate.instant('Add new'),
              value: newOption,
              disabled: false,
            });
          }
          this.bucketOptions.set(bucketOptions);
          this.isLoading.set(false);
          this.bucketMode.set('select');
        },
        error: (error: unknown) => {
          this.isLoading.set(false);
          // The buckets cannot be listed, so the bucket is typed in instead.
          this.bucketMode.set('input');
          this.dialogService.closeAllDialogs();
          const apiError = extractApiErrorDetails(error);
          if (!apiError) {
            this.errorHandler.showErrorModal(error);
            return;
          }

          this.dialogService.confirm({
            title: apiError.extra
              ? ignoreTranslation((apiError.extra as { excerpt: string }).excerpt)
              : `${this.translate.instant('Error: ')}${apiError.error}` as TranslatedString,
            message: ignoreTranslation(apiError.reason),
            hideCheckbox: true,
            buttonText: this.translate.instant('Fix Credential'),
          }).pipe(filter(Boolean), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
            const navigationExtras: NavigationExtras = { state: { editCredential: 'cloudcredentials', id: targetCredentials.id } };
            this.router.navigate(['/', 'credentials', 'backup-credentials'], navigationExtras);
          });
        },
      });
  }

  getBucketsNodeProvider(): TreeNodeProvider {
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

  private isCustomTransfers(transfers: number | null): boolean {
    const transfersDefaultValues = this.transfersDefaultOptions.map((option) => option.value);
    return Boolean(transfers) && !transfersDefaultValues.includes(transfers);
  }

  private setTransfersOptions(isCustomTransfersSelected: boolean, customTransfers?: number): void {
    if (isCustomTransfersSelected) {
      const customOption = { label: this.translate.instant('Custom ({customTransfers})', { customTransfers }), value: customTransfers };
      this.transfersOptions.set([...this.transfersDefaultOptions, customOption, this.transfersCustomOption]);
    } else {
      this.transfersOptions.set([...this.transfersDefaultOptions, this.transfersCustomOption]);
    }
  }

  setTaskForEdit(editingTask: CloudSyncTaskUi): void {
    if (this.isCustomTransfers(editingTask.transfers)) {
      this.setTransfersOptions(true, editingTask.transfers);
    }

    const { attributes } = editingTask;
    const folder = attributes.folder as string;
    const hasInclude = Boolean(editingTask.include?.length);
    // Several directories are stored as their parent and an include list; this puts them back together.
    const included = (parent: string): string[] => {
      return editingTask.include.map((path: string) => `${parent}/${path.split('/')[1]}`);
    };

    const patch = {
      ...editingTask,
      cloudsync_picker: scheduleToCrontab(editingTask.schedule),
      credentials: editingTask.credentials.id,
      bwlimit: editingTask.bwlimit.map((bwlimit) => {
        return bwlimit.bandwidth
          ? `${bwlimit.time}, ${buildNormalizedFileSize(bwlimit.bandwidth, 'B', 2)}/s`
          : `${bwlimit.time}, off`;
      }),
      ...(editingTask.direction === Direction.Pull
        ? { path_destination: editingTask.path, folder_source: hasInclude ? included(folder) : [folder] }
        : { folder_destination: folder, path_source: hasInclude ? included(editingTask.path) : [editingTask.path] }),
      ...(attributes.bucket ? { bucket: attributes.bucket, bucket_input: attributes.bucket } : {}),
      // An attribute the task does not have leaves the field on its default.
      bucket_policy_only: attributes.bucket_policy_only || undefined,
      task_encryption: attributes.task_encryption || undefined,
      fast_list: attributes.fast_list || undefined,
      chunk_size: attributes.chunk_size || undefined,
      acknowledge_abuse: attributes.acknowledge_abuse || undefined,
      storage_class: attributes.storage_class || undefined,
    };

    // A key left `undefined` would have no field in the form, so those keep their defaults instead.
    this.model.set(patchModelValue(createDefaultModel(), toFormModel(omitBy(patch, isUndefined))));
  }

  getPayload(): CloudSyncTaskUpdate {
    // `activeValue()` leaves out hidden and disabled fields, so the fields read from it below are only sent
    // while they apply. Everything kept in `alwaysEnabled` is never hidden.
    const active = activeValue(this.form);
    const model = this.model();
    const alwaysEnabled = omit(model, [
      'path_source', 'path_destination', 'folder_source', 'folder_destination', 'cloudsync_picker',
      'bucket', 'bucket_input', 'bucket_policy_only', 'task_encryption', 'storage_class', 'fast_list', 'chunk_size',
      'acknowledge_abuse', 'snapshot', 'filename_encryption', 'encryption_password', 'encryption_salt',
    ]);
    const attributes: CloudSyncTaskUpdate['attributes'] = {};

    const bwlimit = prepareBwlimit(alwaysEnabled.bwlimit);
    // attempt to find any NaNs that made it through despite the validator.
    // this should **not** happen; however, if it somehow does, throw an error.
    bwlimit.forEach((limit, i) => {
      if (Number.isNaN(limit.bandwidth)) {
        throw new Error(`Specified bandwidth limit ${alwaysEnabled.bwlimit[i]} is invalid`);
      }
    });

    // Only sent while Encryption is on; the fields are hidden otherwise.
    const encryptionOptions = {
      filename_encryption: active.filename_encryption,
      encryption_password: active.encryption_password,
      encryption_salt: active.encryption_salt,
    };

    const value: CloudSyncTaskUpdate = {
      ...alwaysEnabled,
      ...encryptionOptions,
      attributes,
      include: [],
      path: undefined,
      bwlimit,
      schedule: model.cloudsync_picker ? crontabToSchedule(model.cloudsync_picker) : {},
      snapshot: model.direction === Direction.Pull ? false : active.snapshot,
    };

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

    const attributesToFill = [
      'bucket', 'bucket_input', 'bucket_policy_only', 'task_encryption',
      'storage_class', 'fast_list', 'chunk_size', 'acknowledge_abuse',
    ] as const;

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

  onDryRun(): void {
    const payload = this.getPayload();
    this.dialogService.jobDialog(
      this.api.job('cloudsync.sync_onetime', [payload, { dry_run: true }]),
      { title: this.translate.instant(helptextCloudSync.dryRunDialogTitle) },
    )
      .afterClosed()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.snackbar.success(this.translate.instant('Dry run completed.'));
      });
  }

  protected handleSubmit = (): SubmitResult => {
    // getPayload() heavily transforms the form (bwlimit, schedule, encryption,
    // attributes, etc.), so a key-by-key diff against the snapshot wouldn't
    // line up with the API shape. Send the full transformed payload instead.
    const payload = this.getPayload();
    const task = this.taskToEdit();
    return {
      request$: task
        ? this.api.call('cloudsync.update', [task.id, payload])
        : this.api.call('cloudsync.create', [payload]),
      successMessage: this.isNew
        ? this.translate.instant('Task created')
        : this.translate.instant('Task updated'),
    };
  };

  onSwitchToWizard(): void {
    // Swap back to the wizard in place (footerless — the stepper owns its buttons).
    this.formPanel.swap(CloudSyncWizardComponent as unknown as Type<SidePanelForm>, {
      title: this.translate.instant('Cloud Sync Task Wizard'),
      wide: true,
      footerless: true,
    });
  }

  private getInitialData(): void {
    this.isLoading.set(true);
    forkJoin([
      this.fetchCloudSyncCredentialsList(),
      this.getProviders(),
    ]).pipe(
      catchError((error: unknown) => {
        this.isLoading.set(false);
        this.serverErrors.handleValidationErrors(error);
        return EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.isLoading.set(false);
      this.setBucketNodeProvider();
      this.isReady.set(true);
    });
  }

  private setBucketNodeProvider(): void {
    this.bucketNodeProvider.set(this.getBucketsNodeProvider());
  }
}
