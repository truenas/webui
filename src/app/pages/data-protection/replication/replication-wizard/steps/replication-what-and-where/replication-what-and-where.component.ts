import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, OnInit, output, inject,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { Validators, ReactiveFormsModule, FormBuilder, FormControl } from '@angular/forms';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnRadioComponent, TnRadioGroupComponent, TnSelectComponent, TnStepperNextDirective,
  TnTestIdDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { format } from 'date-fns';
import { omit } from 'lodash-es';
import {
  debounceTime, map, merge, Observable, of, startWith, switchMap,
} from 'rxjs';
import { emptyRootNode } from 'app/constants/basic-root-nodes.constant';
import { DatasetSource } from 'app/enums/dataset.enum';
import { Direction } from 'app/enums/direction.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role } from 'app/enums/role.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { CountManualSnapshotsParams, EligibleManualSnapshotsCount, toCountManualSnapshotsArgs } from 'app/interfaces/count-manual-snapshots.interface';
import { KeychainSshCredentials } from 'app/interfaces/keychain-credential.interface';
import { newOption, Option } from 'app/interfaces/option.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { ExplorerNodeData } from 'app/interfaces/tree-node.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { SshCredentialsSelectComponent } from 'app/modules/forms/custom-selects/ssh-credentials-select/ssh-credentials-select.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { ixManualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';
import {
  forbiddenAsyncValues,
} from 'app/modules/forms/ix-forms/validators/forbidden-values-validation/forbidden-values-validation';
import { namingSchemaValidator } from 'app/modules/forms/ix-forms/validators/naming-schema-validation/naming-schema-validation';
import { regexValidator } from 'app/modules/forms/ix-forms/validators/regex-validation/regex-validation';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { ReplicationFormComponent } from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ErrorParserService } from 'app/services/errors/error-parser.service';
import { KeychainCredentialService } from 'app/services/keychain-credential.service';
import { ReplicationService } from 'app/services/replication.service';

@Component({
  selector: 'ix-replication-what-and-where',
  templateUrl: './replication-what-and-where.component.html',
  styleUrls: ['./replication-what-and-where.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReplicationService, KeychainCredentialService],
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormSectionComponent,
    AsyncPipe,
    ReactiveFormsModule,
    TnFormFieldComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnRadioComponent,
    TnRadioGroupComponent,
    TnInputComponent,
    SshCredentialsSelectComponent,
    FormActionsComponent,
    TnButtonComponent,
    TnStepperNextDirective,
    TnTestIdDirective,
    TranslateModule,
  ],
})
export class ReplicationWhatAndWhereComponent implements OnInit, SummaryProvider {
  private formBuilder = inject(FormBuilder);
  private replicationService = inject(ReplicationService);
  private keychainCredentials = inject(KeychainCredentialService);
  private localeService = inject(LocaleService);
  private translate = inject(TranslateService);
  private authService = inject(AuthService);
  private datasetService = inject(DatasetService);
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private errorParser = inject(ErrorParserService);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  private destroyRef = inject(DestroyRef);

  readonly customRetentionVisibleChange = output<boolean>();
  readonly sourceLocalChange = output<boolean>();

  protected sourceNodeProvider: TreeNodeProvider;
  protected targetNodeProvider: TreeNodeProvider;
  protected DatasetSource = DatasetSource;

  protected targetDatasetsRootNodes: ExplorerNodeData[] = [];
  protected sourceDatasetsRootNodes: ExplorerNodeData[] = [];

  readonly helptext = helptextReplicationWizard;
  protected readonly InputType = InputType;
  readonly mntPath = mntPath;
  readonly defaultNamingSchema = 'auto-%Y-%m-%d_%H-%M';
  private sshCredentials: KeychainSshCredentials[] = [];
  snapshotsText = '';
  isSnapshotsWarning = false;
  private isSudoDialogShown = false;

  form = this.formBuilder.group({
    exist_replication: new FormControl(null as number | null),

    source_datasets_from: new FormControl(null as DatasetSource | null, [Validators.required]),
    ssh_credentials_source: new FormControl(null as number | typeof newOption | null, [Validators.required]),
    source_datasets: [[] as string[], [Validators.required]],
    recursive: [false],
    custom_snapshots: [false],
    schema_or_regex: [SnapshotNamingOption.NamingSchema],
    naming_schema: [this.defaultNamingSchema, [Validators.required, namingSchemaValidator()]],
    name_regex: ['', [Validators.required, regexValidator()]],

    target_dataset_from: new FormControl(null as DatasetSource | null, [Validators.required]),
    ssh_credentials_target: new FormControl(null as number | typeof newOption | null, [Validators.required]),
    target_dataset: new FormControl(null as string | null, [Validators.required]),
    encryption: [false],
    encryption_inherit: [false],
    encryption_key_format: new FormControl(null as EncryptionKeyFormat | null, [Validators.required]),
    encryption_key_generate: [true],
    encryption_key_hex: ['', [Validators.required]],
    encryption_key_passphrase: ['', [Validators.required]],
    encryption_key_location_truenasdb: [true],
    encryption_key_location: ['', [Validators.required]],

    transport: [TransportMode.Ssh, [Validators.required]],
    sudo: [false],
    name: ['', [Validators.required],
      forbiddenAsyncValues(
        this.api.query('replication.query').pipe(
          map((replications) => replications.map((replication) => replication.name)),
        ),
      ),
    ],
  });

  // Drives the stepper's linear gating (replaces mat's [stepControl]), and Next's
  // disabled state with it. `form.invalid` is false while the name's async
  // uniqueness check is pending, so Next would take a click the stepper refuses.
  readonly completed = toSignal(
    this.form.statusChanges.pipe(startWith(this.form.status), map(() => this.form.valid)),
    { initialValue: this.form.valid },
  );

  existReplicationOptions$: Observable<Option[]>;

  transportOptions$ = of([
    { label: this.translate.instant('Encryption (more secure, but slower)'), value: TransportMode.Ssh },
    { label: this.translate.instant('No Encryption (less secure, but faster)'), value: TransportMode.Netcat },
  ]);

  datasetFromOptions$ = of([
    { label: this.translate.instant('On this System'), value: DatasetSource.Local },
    { label: this.translate.instant('On a Different System'), value: DatasetSource.Remote },
  ]);

  schemaOrRegexOptions$ = of([
    {
      label: this.translate.instant(helptextReplicationWizard.namingSchemaLabel),
      value: SnapshotNamingOption.NamingSchema,
    },
    {
      label: this.translate.instant(helptextReplicationWizard.nameRegexLabel),
      value: SnapshotNamingOption.NameRegex,
    },
  ]);

  encryptionKeyFormatOptions$ = of([
    { label: this.translate.instant('HEX'), value: EncryptionKeyFormat.Hex },
    { label: this.translate.instant('PASSPHRASE'), value: EncryptionKeyFormat.Passphrase },
  ]);

  get isRemoteSource(): boolean {
    return this.form.value.source_datasets_from === DatasetSource.Remote;
  }

  get isRemoteTarget(): boolean {
    return this.form.value.target_dataset_from === DatasetSource.Remote;
  }

  get isSourceLocal(): boolean {
    return !this.isRemoteSource;
  }

  get isTargetLocal(): boolean {
    return !this.isRemoteTarget;
  }

  get schemaOrRegexLabel(): string {
    return this.form.value.source_datasets_from === DatasetSource.Local
      ? helptextReplicationWizard.nameSchemaOrRegexPush
      : helptextReplicationWizard.nameSchemaOrRegexPull;
  }

  ngOnInit(): void {
    this.disableSource();
    this.disableTarget();
    this.loadExistReplication();
    this.loadSshConnections();
    this.updateExplorersOnChanges();
    this.updateExplorers();

    this.form.controls.source_datasets_from.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      this.disableTransportAndSudo(value, this.form.value.target_dataset_from);
      this.form.controls.source_datasets.setValue([]);
      if (value === DatasetSource.Local) {
        this.selectLocalSource();
      } else if (value === DatasetSource.Remote) {
        this.selectRemoteSource();
      } else {
        this.form.controls.target_dataset_from.enable();
        this.disableSource();
      }
      this.checkCustomVisible();
      this.sourceLocalChange.emit(value === DatasetSource.Local);
    });

    this.form.controls.custom_snapshots.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (this.form.controls.custom_snapshots.enabled) {
        if (value) {
          // Only remote sources offer the choice between naming_schema and name_regex
          if (this.isRemoteSource) {
            this.setSchemaOrRegexForRemoteSource();
          } else {
            // For local sources (push replication), only name_regex is available on API side
            this.setSchemaOrRegexForLocalSource();
          }
        } else {
          this.getSnapshots();
          this.disableCustomSnapshots();
        }
      }
      this.checkCustomVisible();
    });

    this.form.controls.schema_or_regex.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (this.form.controls.schema_or_regex.enabled) {
        this.enableSelectedNamingField(value);
      }
      this.checkCustomVisible();
    });

    this.form.controls.target_dataset_from.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.form.controls.target_dataset.setValue('');
      this.disableTransportAndSudo(this.form.value.source_datasets_from, value);
      if (value === DatasetSource.Local) {
        this.form.controls.ssh_credentials_target.disable();
        this.form.controls.target_dataset.enable();
        this.form.controls.encryption.enable();
      } else if (value === DatasetSource.Remote) {
        this.form.controls.ssh_credentials_target.enable();
        this.form.controls.target_dataset.enable();
        this.form.controls.encryption.enable();
      } else {
        this.disableTarget();
      }
    });

    this.form.controls.encryption_inherit.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (value) {
        this.disableEncryption();
      } else {
        this.enableEncryption();
      }
    });

    this.form.controls.encryption.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      if (value && !this.form.controls.encryption_inherit.value) {
        this.enableEncryption();
      } else {
        this.disableEncryption();
      }
    });

    this.form.controls.encryption_key_format.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      if (this.form.controls.encryption_key_format.enabled) {
        if (value === EncryptionKeyFormat.Hex) {
          this.form.controls.encryption_key_generate.enable();
          this.form.controls.encryption_key_passphrase.disable();
        } else if (value === EncryptionKeyFormat.Passphrase) {
          this.form.controls.encryption_key_passphrase.enable();
          this.form.controls.encryption_key_generate.setValue(true);
          this.form.controls.encryption_key_generate.disable();
        }
      }
    });

    this.form.controls.encryption_key_generate.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      if (this.form.controls.encryption_key_generate.enabled) {
        if (value) {
          this.form.controls.encryption_key_hex.disable();
        } else {
          this.form.controls.encryption_key_hex.enable();
        }
      }
    });

    this.form.controls.encryption_key_location_truenasdb.valueChanges.pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((value) => {
      if (this.form.controls.encryption_key_location_truenasdb.enabled) {
        if (value) {
          this.form.controls.encryption_key_location.disable();
        } else {
          this.form.controls.encryption_key_location.enable();
        }
      }
    });

    this.form.controls.source_datasets.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.genTaskName(value || [], this.form.value.target_dataset || '');
      this.getSnapshots();
    });

    this.form.controls.target_dataset.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((value) => {
      this.genTaskName(this.form.value.source_datasets || [], value || '');
    });

    merge(
      this.form.controls.naming_schema.valueChanges,
      this.form.controls.name_regex.valueChanges,
    ).pipe(debounceTime(300), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.getSnapshots());

    merge(
      this.form.controls.ssh_credentials_source.valueChanges,
      this.form.controls.ssh_credentials_target.valueChanges,
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((credentialId: number) => {
        const selectedCredential = this.sshCredentials.find((credential) => credential.id === credentialId);
        const isRootUser = selectedCredential?.attributes?.username === 'root';
        const isNonRemote = !(this.isRemoteSource || this.isRemoteTarget);

        if (!selectedCredential || isRootUser || isNonRemote || this.isSudoDialogShown) {
          return;
        }

        this.isSudoDialogShown = true;
        this.dialogService.confirm({
          title: this.translate.instant('Sudo Enabled'),
          message: this.translate.instant(helptextReplicationWizard.sudoWarning),
          hideCheckbox: true,
          buttonText: this.translate.instant('Use Sudo For ZFS Commands'),
        }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((useSudo) => {
          this.form.controls.sudo.setValue(useSudo);
        });
      });
  }

  private loadReplicationTask(task: ReplicationTask): void {
    if (!task) {
      return;
    }

    if (task.direction === Direction.Push) {
      this.form.patchValue({
        source_datasets_from: DatasetSource.Local,
        target_dataset_from: task.ssh_credentials ? DatasetSource.Remote : DatasetSource.Local,
      });
      if (task.ssh_credentials) {
        this.form.controls.ssh_credentials_target.setValue(task.ssh_credentials?.id);
      }
    } else {
      this.form.patchValue({
        source_datasets_from: DatasetSource.Remote,
        target_dataset_from: DatasetSource.Local,
        ssh_credentials_source: task.ssh_credentials?.id,
      });
    }

    const sourcePrefix = this.form.value.source_datasets_from === DatasetSource.Remote ? '' : `${mntPath}/`;
    const targetPrefix = this.form.value.target_dataset_from === DatasetSource.Remote ? '' : `${mntPath}/`;
    this.form.patchValue({
      source_datasets: task.source_datasets.map((item) => sourcePrefix + item),
      target_dataset: targetPrefix + task.target_dataset,
      transport: task.transport,
      name: task.name,
    });
  }

  private clearReplicationTask(): void {
    this.form.patchValue({
      source_datasets_from: null,
      ssh_credentials_source: null,
      source_datasets: [],
      recursive: false,
      custom_snapshots: false,
      schema_or_regex: SnapshotNamingOption.NamingSchema,
      naming_schema: 'auto-%Y-%m-%d_%H-%M',
      name_regex: '',

      target_dataset_from: null,
      ssh_credentials_target: null,
      target_dataset: null,
      encryption: false,
      encryption_key_format: null,
      encryption_key_generate: true,
      encryption_key_hex: '',
      encryption_key_passphrase: '',
      encryption_key_location_truenasdb: true,
      encryption_key_location: '',

      transport: TransportMode.Ssh,
      sudo: false,
      name: '',
    });
  }

  openAdvanced(): void {
    // Panel host: swap the wizard out for the advanced form in place.
    this.formPanel.swap(ReplicationFormComponent, {
      title: this.translate.instant('Add Replication Task'),
      wide: true,
    });
  }

  getSnapshots(): void {
    const value = this.form.value;
    let transport = value.transport || TransportMode.Local;
    if (value.ssh_credentials_target) {
      transport = TransportMode.Local;
    }

    const payload: CountManualSnapshotsParams = {
      datasets: value.source_datasets?.map((item) => item.replace(`${mntPath}/`, '')) || [],
      transport: value.ssh_credentials_target ? TransportMode.Local : transport,
      ssh_credentials: transport === TransportMode.Local ? null : value.ssh_credentials_source as number,
    };

    // A local source has no schema/regex choice: Replicate Custom Snapshots always means the regex.
    const isLocalCustom = value.source_datasets_from === DatasetSource.Local && value.custom_snapshots;
    if (value.schema_or_regex === SnapshotNamingOption.NameRegex || isLocalCustom) {
      payload.name_regex = value.name_regex;
    } else {
      payload.naming_schema = [value.naming_schema || this.defaultNamingSchema];
    }

    if (payload.datasets.length > 0 && (payload.naming_schema || payload.name_regex)) {
      this.clearSnapshotCountError();
      this.authService.hasRole([
        Role.ReplicationTaskWrite,
        Role.ReplicationTaskWritePull,
      ]).pipe(
        switchMap((hasRole) => {
          if (hasRole) {
            return this.api.call('replication.count_eligible_manual_snapshots', [toCountManualSnapshotsArgs(payload)]);
          }
          return of({ eligible: 0, total: 0 });
        }),
        takeUntilDestroyed(this.destroyRef),
      ).subscribe({
        next: (snapshotCount: EligibleManualSnapshotsCount) => {
          let snapexpl = '';
          this.isSnapshotsWarning = false;
          if (snapshotCount.eligible === 0) {
            if (value.source_datasets_from === DatasetSource.Local) {
              snapexpl = this.translate.instant('Snapshots will be created automatically.');
            } else {
              this.isSnapshotsWarning = true;
            }
          }
          this.snapshotsText = `${this.translate.instant('{count} snapshots found.', { count: snapshotCount.eligible })} ${snapexpl}`;
          this.cdr.markForCheck();
        },
        error: (error: unknown) => {
          this.snapshotsText = '';
          const errorMessage = this.errorParser.getFirstErrorMessage(error);
          if (errorMessage) {
            this.form.controls.source_datasets.setErrors({ [ixManualValidateErrorKey]: { message: errorMessage } });
          }
          this.cdr.markForCheck();
        },
      });
    } else {
      this.snapshotsText = '';
      this.cdr.markForCheck();
    }
  }

  // A failed count pins its error on source_datasets; drop only that entry so the control's own validators stand.
  private clearSnapshotCountError(): void {
    const control = this.form.controls.source_datasets;
    if (!control.hasError(ixManualValidateErrorKey)) {
      return;
    }
    const otherErrors = omit(control.errors, ixManualValidateErrorKey);
    control.setErrors(Object.keys(otherErrors).length ? otherErrors : null);
  }

  private checkCustomVisible(): void {
    const hideCustomRetention = this.form.value.schema_or_regex === SnapshotNamingOption.NameRegex
      && (this.form.value.custom_snapshots || this.form.value.source_datasets_from === DatasetSource.Remote);

    this.customRetentionVisibleChange.emit(!hideCustomRetention);
  }

  getSummary(): SummarySection {
    const values = this.form.value;

    return [
      {
        label: this.translate.instant(helptextReplicationWizard.sourceDatasetsLabel),
        value: values.source_datasets.join(','),
      },
      {
        label: this.translate.instant(helptextReplicationWizard.targetDatasetLabel),
        value: values.target_dataset || '',
      },
    ];
  }

  getPayload(): ReplicationWhatAndWhereComponent['form']['value'] {
    return this.form.value;
  }

  private loadExistReplication(): void {
    this.replicationService
      .getReplicationTasks()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(
        (tasks: ReplicationTask[]) => {
          const options: Option[] = [];
          for (const task of tasks) {
            const exp = task.state?.datetime
              ? this.translate.instant('last run {date}', {
                  date: format(new Date(task.state.datetime.$date), this.localeService.dateFormat),
                })
              : this.translate.instant('never ran');
            const label = `${task.name} (${exp})`;
            options.push({ label, value: task.id });
          }
          this.existReplicationOptions$ = of(options);
          this.cdr.markForCheck();

          this.form.controls.exist_replication.valueChanges.pipe(
            takeUntilDestroyed(this.destroyRef),
          ).subscribe((value: number) => {
            const selectedTask = tasks.find((task) => task.id === value);
            if (selectedTask) {
              this.loadReplicationTask(selectedTask);
            } else {
              this.clearReplicationTask();
            }
          });
        },
      );
  }

  private loadSshConnections(): void {
    this.keychainCredentials.getSshConnections()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((connections) => {
        this.sshCredentials = connections;
      });
  }

  private genTaskName(source: string[], target: string): void {
    source = source.map((item) => item.replace(`${mntPath}/`, ''));
    target = target.replace(`${mntPath}/`, '');
    if (!source.length && !target) {
      this.form.controls.name.setValue('');
      return;
    }
    const suggestName = source.length > 3
      ? `${source[0]},...,${source[source.length - 1]} - ${target}`
      : `${source.join(',')} - ${target}`;
    this.form.controls.name.setValue(suggestName);
  }

  private disableSource(): void {
    this.form.controls.ssh_credentials_source.disable();
    this.form.controls.source_datasets.disable();
    this.form.controls.recursive.disable();
    this.form.controls.custom_snapshots.disable();
    this.disableCustomSnapshots();
  }

  private disableCustomSnapshots(): void {
    this.form.controls.schema_or_regex.setValue(SnapshotNamingOption.NamingSchema);
    this.form.controls.schema_or_regex.disable();
    this.form.controls.naming_schema.disable();
    this.form.controls.name_regex.disable();
  }

  private disableTarget(): void {
    this.form.controls.target_dataset.disable();
    this.form.controls.ssh_credentials_target.disable();
    this.form.controls.encryption.disable();
    this.disableEncryption();
  }

  private disableEncryption(): void {
    this.form.controls.encryption_key_format.disable();
    this.form.controls.encryption_key_generate.disable();
    this.form.controls.encryption_key_hex.disable();
    this.form.controls.encryption_key_passphrase.disable();
    this.form.controls.encryption_key_location_truenasdb.disable();
    this.form.controls.encryption_key_location.disable();
  }

  private enableEncryption(): void {
    this.form.controls.encryption_key_format.enable();
    this.form.controls.encryption_key_location_truenasdb.enable();
  }

  private disableTransportAndSudo(source: DatasetSource, target: DatasetSource): void {
    if (source === DatasetSource.Remote || target === DatasetSource.Remote) {
      this.form.controls.transport.enable();
      this.form.controls.sudo.enable();
    } else {
      this.form.controls.transport.disable();
      this.form.controls.sudo.disable();
    }
  }

  private selectLocalSource(): void {
    this.form.controls.target_dataset_from.enable();
    this.form.controls.ssh_credentials_source.disable();
    this.form.controls.source_datasets.enable();
    this.form.controls.recursive.enable();
    this.form.controls.custom_snapshots.enable();
    this.form.controls.custom_snapshots.setValue(false);

    this.setSchemaOrRegexForLocalSource();
  }

  private selectRemoteSource(): void {
    this.form.controls.target_dataset_from.setValue(DatasetSource.Local);
    this.form.controls.target_dataset_from.disable();
    this.form.controls.ssh_credentials_source.enable();
    this.form.controls.source_datasets.enable();
    this.form.controls.recursive.enable();
    this.form.controls.custom_snapshots.enable();
    this.form.controls.custom_snapshots.setValue(true);
    this.form.controls.custom_snapshots.disable();

    this.setSchemaOrRegexForRemoteSource();
  }

  private updateExplorersOnChanges(): void {
    merge(
      this.form.controls.transport.valueChanges,
      this.form.controls.ssh_credentials_source.valueChanges,
      this.form.controls.ssh_credentials_target.valueChanges,
    )
      .pipe(
        // Workaround for https://github.com/angular/angular/issues/13129
        debounceTime(0),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.updateExplorers());
  }

  private updateExplorers(): void {
    const formValues = this.getPayload();
    const localProvider = this.datasetService.getDatasetNodeProvider();
    let remoteProvider: TreeNodeProvider = null;

    if (formValues.ssh_credentials_source || formValues.ssh_credentials_target) {
      remoteProvider = this.replicationService.getTreeNodeProvider({
        transport: formValues.transport,
        sshCredential: (formValues.ssh_credentials_source || formValues.ssh_credentials_target) as number,
      });
    }

    this.sourceNodeProvider = !this.isRemoteSource ? localProvider : remoteProvider;
    this.targetNodeProvider = this.isRemoteTarget ? remoteProvider : localProvider;
    // Both the local and the remote dataset providers work with relative dataset
    // names ("tank/child"), so the explorer always gets the empty root node.
    this.targetDatasetsRootNodes = [emptyRootNode];
    this.sourceDatasetsRootNodes = [emptyRootNode];

    this.cdr.markForCheck();
  }

  private setSchemaOrRegexForLocalSource(): void {
    this.form.controls.schema_or_regex.disable();
    this.form.controls.naming_schema.disable();

    // Only enable name_regex if custom snapshots is enabled
    if (this.form.controls.custom_snapshots.value) {
      this.form.controls.name_regex.enable();
    } else {
      this.form.controls.name_regex.disable();
    }
  }

  private setSchemaOrRegexForRemoteSource(): void {
    this.form.controls.schema_or_regex.enable();
    this.enableSelectedNamingField(this.form.controls.schema_or_regex.value);
  }

  // Only the field matching the selected radio is enabled, or the hidden one stays required and blocks Next.
  private enableSelectedNamingField(option: SnapshotNamingOption): void {
    if (option === SnapshotNamingOption.NameRegex) {
      this.form.controls.name_regex.enable();
      this.form.controls.naming_schema.disable();
    } else {
      this.form.controls.name_regex.disable();
      this.form.controls.naming_schema.enable();
    }
  }
}
