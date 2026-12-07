import {
  ChangeDetectionStrategy, Component, computed, input, output, OnInit, signal, viewChild, inject,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioComponent, TnFilePickerComponent,
} from '@truenas/ui-components';
import { defaultIfEmpty, map, skip } from 'rxjs';
import { datasetsRootNode, slashRootNode } from 'app/constants/basic-root-nodes.constant';
import { ExplorerNodeType } from 'app/enums/explorer-type.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextTruecloudBackup } from 'app/helptext/data-protection/truecloud-backup/cloudsync';
import {
  CloudBackup,
  CloudBackupRestoreParams,
  CloudBackupSnapshot,
  CloudBackupSnapshotDirectoryFileType,
  SnapshotIncludeExclude,
  snapshotIncludeExcludeOptions,
} from 'app/interfaces/cloud-backup.interface';
import { ExplorerNodeData, TreeNode } from 'app/interfaces/tree-node.interface';
import { FormatDateTimePipe } from 'app/modules/dates/pipes/format-date-time/format-datetime.pipe';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import { FilesystemService } from 'app/services/filesystem.service';

interface RestoreFromSnapshotFormModel {
  target: string | null;
  includeExclude: SnapshotIncludeExclude;
  excludedPaths: string[];
  excludePattern: string | null;
  subFolder: string;
  includedPaths: string[];
}

@Component({
  selector: 'ix-cloud-backup-restore-from-snapshot-form',
  templateUrl: './cloud-backup-restore-from-snapshot-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnRadioComponent,
    TranslateModule,
    FormatDateTimePipe,
  ],
  providers: [SignalFormErrors],
})
export class CloudBackupRestoreFromSnapshotFormComponent implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private filesystemService = inject(FilesystemService);
  private dialogService = inject(DialogService);

  /**
   * The backup + snapshot to restore, supplied by the `<tn-side-panel>` host (via
   * {@link FormSidePanelService} `inputs`), read in {@link ngOnInit}.
   */
  readonly restoreData = input<{ backup: CloudBackup; snapshot: CloudBackupSnapshot } | undefined>(undefined);

  // This form hosts `<ix-form>` directly and forwards its submit()/canSubmit()/isBusy()/closed, so it
  // follows the ix-form dual-host recipe rather than extending `SidePanelForm`.
  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (forwarded from `<ix-form>`). */
  readonly closed = output<boolean>();

  /** The inner `<ix-form>`, used to expose the host-facing dual-host surface. */
  private readonly ixForm = viewChild(IxFormComponent);

  protected readonly requiredRoles = [Role.CloudBackupWrite];
  readonly mntPath = mntPath;
  readonly helptext = helptextTruecloudBackup;

  protected data: { backup: CloudBackup; snapshot: CloudBackupSnapshot };

  fileNodeProvider: TreeNodeProvider;
  snapshotNodeProvider: TreeNodeProvider;
  subFolderNodeProvider: TreeNodeProvider;

  protected readonly includeExcludeOptions = mapToOptions(snapshotIncludeExcludeOptions, this.translate);

  private readonly model = signal<RestoreFromSnapshotFormModel>({
    target: null,
    includeExclude: SnapshotIncludeExclude.IncludeEverything,
    excludedPaths: [],
    excludePattern: null,
    subFolder: '',
    includedPaths: [],
  });

  protected readonly isExcludePathsSelected = computed(() => {
    return this.model().includeExclude === SnapshotIncludeExclude.ExcludePaths;
  });

  protected readonly isExcludeByPatternSelected = computed(() => {
    return this.model().includeExclude === SnapshotIncludeExclude.ExcludeByPattern;
  });

  protected readonly isIncludeFromSubfolderSelected = computed(() => {
    return this.model().includeExclude === SnapshotIncludeExclude.IncludeFromSubFolder;
  });

  /** Fields of the options that are not selected are hidden, so they skip validation and stay out of the params. */
  protected readonly form = form(this.model, (path) => {
    required(path.target);
    required(path.includeExclude);

    hidden(path.excludedPaths, { when: () => !this.isExcludePathsSelected() });
    requiredList(path.excludedPaths);

    hidden(path.excludePattern, { when: () => !this.isExcludeByPatternSelected() });
    required(path.excludePattern);

    hidden(path.subFolder, { when: () => !this.isIncludeFromSubfolderSelected() });
    hidden(path.includedPaths, { when: () => !this.isIncludeFromSubfolderSelected() });

    this.serverErrors.apply(path);
  });

  private readonly subFolder = computed(() => this.model().subFolder);

  protected readonly includedPathsRootNodes = computed<ExplorerNodeData[]>(() => {
    const path = this.subFolder() || this.backupMntPath;
    return [{ ...this.slashRootNode, path, name: path }];
  });

  protected readonly rootDatasetNode: ExplorerNodeData = datasetsRootNode;
  protected readonly slashRootNode: ExplorerNodeData = slashRootNode;

  constructor() {
    // Included Paths are picked under the subfolder, so they do not survive a change of it. The first value is
    // the backup's own path, set on init, which is not a change.
    toObservable(this.subFolder).pipe(skip(1), takeUntilDestroyed()).subscribe(() => {
      this.form.includedPaths().value.set([]);
    });
  }

  get backupMntPath(): string {
    return this.data.backup.absolute_paths ? this.data.backup.path : '/';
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

  ngOnInit(): void {
    // The `<tn-side-panel>` host sets `restoreData` before this hook runs.
    this.data = this.restoreData();

    this.model.update((model) => ({ ...model, subFolder: this.backupMntPath }));

    this.setFileNodeProvider();
    this.setSnapshotNodeProvider();
  }

  protected handleSubmit = (): SubmitResult => {
    const params = this.prepareParams();

    return {
      // `canMinimize` job dialogs complete without emitting (next never fires), so map the empty
      // completion to a value for ix-form's next-based success/close handling.
      request$: this.dialogService.jobDialog(
        this.api.job('cloud_backup.restore', params),
        {
          title: this.translate.instant('Restoring backup'),
          canMinimize: true,
        },
      ).afterClosed().pipe(defaultIfEmpty(true)),
      successMessage: this.translate.instant('Cloud Backup Restored Successfully'),
      onError: (error: unknown): boolean => {
        this.serverErrors.handleValidationErrors(error);
        return true;
      },
    };
  };

  private getSnapshotNodeProvider(directoriesOnly = false): TreeNodeProvider {
    return (node: TreeNode<ExplorerNodeData>) => {
      return this.api.call(
        'cloud_backup.list_snapshot_directory',
        [this.data.backup.id, this.data.snapshot?.id, node.data.path],
      ).pipe(
        map((listing) => {
          const nodes: ExplorerNodeData[] = [];

          listing.forEach((file) => {
            if (file.path === node.data.path) {
              return;
            }

            // The generated listing spells `type` as the wire literal.
            const fileType = file.type as CloudBackupSnapshotDirectoryFileType;
            const isDirectory = fileType === CloudBackupSnapshotDirectoryFileType.Dir;

            if (directoriesOnly && !isDirectory) {
              return;
            }

            nodes.push({
              path: file.path,
              name: file.name,
              type: isDirectory ? ExplorerNodeType.Directory : ExplorerNodeType.File,
              hasChildren: isDirectory,
            });
          });

          return nodes;
        }),
      );
    };
  }

  private prepareParams(): CloudBackupRestoreParams {
    // Hidden fields are already out, so each list is only there while its option is selected.
    const active = activeValue(this.form);
    const subfolder = active.subFolder ?? this.backupMntPath;
    const relativeTo = (path: string): string => path.replace(subfolder, '') || '/';

    const options = {
      exclude: this.isExcludeByPatternSelected()
        ? [active.excludePattern]
        : (active.excludedPaths ?? []).map(relativeTo),
      include: active.includedPaths ? active.includedPaths.map(relativeTo) : null,
    };

    if (!options.exclude?.length) delete options.exclude;
    if (!options.include?.length) delete options.include;

    return [
      this.data.backup.id,
      this.data.snapshot.id,
      subfolder,
      this.model().target,
      options,
    ];
  }

  private setFileNodeProvider(): void {
    this.fileNodeProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });
  }

  private setSnapshotNodeProvider(): void {
    this.snapshotNodeProvider = this.getSnapshotNodeProvider();
    this.subFolderNodeProvider = this.getSnapshotNodeProvider(true);
  }
}
