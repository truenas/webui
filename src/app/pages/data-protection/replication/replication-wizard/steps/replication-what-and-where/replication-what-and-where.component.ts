import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, required, SchemaPath, SchemaPathTree, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnRadioComponent, TnRadioGroupComponent, TnSelectComponent, TnStepperNextDirective,
  TnTestIdDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { format } from 'date-fns';
import {
  debounceTime, of, Subject, switchMap,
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
import { Option } from 'app/interfaces/option.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { SshCredentialsSelectComponent } from 'app/modules/forms/custom-selects/ssh-credentials-select/ssh-credentials-select.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { ixManualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import {
  requiredList, validateNamingSchema, validateNotIn, validateRegex,
} from 'app/modules/forms/signal-forms/signal-validators';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SummaryProvider, SummarySection } from 'app/modules/summary/summary.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { ReplicationFormComponent } from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import {
  defaultNamingSchema, newWhatAndWhereModel, WhatAndWhereModel,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';
import { ReplicationWizardStore } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.store';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ErrorParserService } from 'app/services/errors/error-parser.service';
import { KeychainCredentialService } from 'app/services/keychain-credential.service';
import { ReplicationService } from 'app/services/replication.service';

type ValueOf = <V>(path: SchemaPath<V>) => V;

/**
 * The What and Where rules, applied by the wizard to its `whatAndWhere` group.
 *
 * Which fields apply follows from the locations and choices picked, and a field that does not apply is
 * disabled: it is not shown, not checked and not sent, as the Reactive step's enable/disable calls had it.
 */
export function whatAndWhereSchema(path: SchemaPathTree<WhatAndWhereModel>, store: ReplicationWizardStore): void {
  const sourceFrom = (valueOf: ValueOf): DatasetSource | null => valueOf(path.source_datasets_from);
  const targetFrom = (valueOf: ValueOf): DatasetSource | null => valueOf(path.target_dataset_from);
  // The key fields apply to an encrypted destination that does not inherit its encryption.
  const keyFieldsOff = (valueOf: ValueOf): boolean => {
    return targetFrom(valueOf) === null || !valueOf(path.encryption) || valueOf(path.encryption_inherit);
  };
  const keyFormatIs = (valueOf: ValueOf, keyFormat: EncryptionKeyFormat): boolean => {
    return !keyFieldsOff(valueOf) && valueOf(path.encryption_key_format) === keyFormat;
  };
  // Transport and sudo start out shown, and once a location is picked only show for a remote end.
  const bothEndsLocal = (valueOf: ValueOf): boolean => {
    return store.locationPicked()
      && sourceFrom(valueOf) !== DatasetSource.Remote
      && targetFrom(valueOf) !== DatasetSource.Remote;
  };

  required(path.source_datasets_from);
  disabled(path.ssh_credentials_source, { when: ({ valueOf }) => sourceFrom(valueOf) !== DatasetSource.Remote });
  required(path.ssh_credentials_source);

  disabled(path.source_datasets, { when: ({ valueOf }) => sourceFrom(valueOf) === null });
  requiredList(path.source_datasets);
  validate(path.source_datasets, () => {
    const message = store.snapshotCountError();
    return message ? { kind: ixManualValidateErrorKey, message } : null;
  });
  disabled(path.recursive, { when: ({ valueOf }) => sourceFrom(valueOf) === null });

  // A remote source always picks its snapshots by name; only a local one asks.
  disabled(path.custom_snapshots, { when: ({ valueOf }) => sourceFrom(valueOf) !== DatasetSource.Local });

  // Only a remote source offers naming schema or regular expression. A local one with custom snapshots
  // always means the expression, which is all middleware takes for a push.
  disabled(path.schema_or_regex, { when: ({ valueOf }) => sourceFrom(valueOf) !== DatasetSource.Remote });
  disabled(path.naming_schema, {
    when: ({ valueOf }) => sourceFrom(valueOf) !== DatasetSource.Remote
      || valueOf(path.schema_or_regex) !== SnapshotNamingOption.NamingSchema,
  });
  required(path.naming_schema);
  validateNamingSchema(path.naming_schema);
  disabled(path.name_regex, {
    when: ({ valueOf }) => {
      const remoteRegex = sourceFrom(valueOf) === DatasetSource.Remote
        && valueOf(path.schema_or_regex) === SnapshotNamingOption.NameRegex;
      const localCustom = sourceFrom(valueOf) === DatasetSource.Local && valueOf(path.custom_snapshots);
      return !remoteRegex && !localCustom;
    },
  });
  required(path.name_regex);
  validateRegex(path.name_regex);

  // A pull always lands on this system.
  disabled(path.target_dataset_from, { when: ({ valueOf }) => sourceFrom(valueOf) === DatasetSource.Remote });
  required(path.target_dataset_from);
  disabled(path.ssh_credentials_target, { when: ({ valueOf }) => targetFrom(valueOf) !== DatasetSource.Remote });
  required(path.ssh_credentials_target);
  disabled(path.target_dataset, { when: ({ valueOf }) => targetFrom(valueOf) === null });
  required(path.target_dataset);
  disabled(path.encryption, { when: ({ valueOf }) => targetFrom(valueOf) === null });

  disabled(path.encryption_key_format, { when: ({ valueOf }) => keyFieldsOff(valueOf) });
  required(path.encryption_key_format);
  disabled(path.encryption_key_generate, {
    when: ({ valueOf }) => !keyFormatIs(valueOf, EncryptionKeyFormat.Hex),
  });
  disabled(path.encryption_key_hex, {
    when: ({ valueOf }) => !keyFormatIs(valueOf, EncryptionKeyFormat.Hex) || valueOf(path.encryption_key_generate),
  });
  required(path.encryption_key_hex);
  disabled(path.encryption_key_passphrase, {
    when: ({ valueOf }) => !keyFormatIs(valueOf, EncryptionKeyFormat.Passphrase),
  });
  required(path.encryption_key_passphrase);
  disabled(path.encryption_key_location_truenasdb, { when: ({ valueOf }) => keyFieldsOff(valueOf) });
  disabled(path.encryption_key_location, {
    when: ({ valueOf }) => keyFieldsOff(valueOf) || valueOf(path.encryption_key_location_truenasdb),
  });
  required(path.encryption_key_location);

  disabled(path.transport, { when: ({ valueOf }) => bothEndsLocal(valueOf) });
  required(path.transport);
  disabled(path.sudo, { when: ({ valueOf }) => bothEndsLocal(valueOf) });

  required(path.name);
  validateNotIn(path.name, () => store.takenNames());
}

@Component({
  selector: 'ix-replication-what-and-where',
  templateUrl: './replication-what-and-where.component.html',
  styleUrls: ['./replication-what-and-where.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReplicationService, KeychainCredentialService],
  imports: [
    signalFormImports,
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    TnFormSectionComponent,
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
  private replicationService = inject(ReplicationService);
  private keychainCredentials = inject(KeychainCredentialService);
  private localeService = inject(LocaleService);
  private translate = inject(TranslateService);
  private authService = inject(AuthService);
  private datasetService = inject(DatasetService);
  private dialogService = inject(DialogService);
  private api = inject(ApiService);
  private errorParser = inject(ErrorParserService);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  private store = inject(ReplicationWizardStore);
  private destroyRef = inject(DestroyRef);

  /** The wizard's `whatAndWhere` group. */
  readonly form = input.required<FieldTree<WhatAndWhereModel>>();

  protected DatasetSource = DatasetSource;

  // Both the local and the remote dataset providers work with relative dataset
  // names ("tank/child"), so the explorer always gets the empty root node.
  protected readonly targetDatasetsRootNodes = [emptyRootNode];
  protected readonly sourceDatasetsRootNodes = [emptyRootNode];

  readonly helptext = helptextReplicationWizard;
  protected readonly InputType = InputType;
  readonly mntPath = mntPath;
  readonly defaultNamingSchema = defaultNamingSchema;
  private sshCredentials: KeychainSshCredentials[] = [];
  protected readonly snapshotsText = signal('');
  protected readonly isSnapshotsWarning = signal(false);
  private isSudoDialogShown = false;
  private readonly countRequests$ = new Subject<void>();

  /** The tasks Load Previous Replication Task offers. */
  private existingTasks: ReplicationTask[] = [];

  /** The model as the step last reacted to it; see {@link reactToEdits}. */
  private seen: WhatAndWhereModel | null = null;

  /** Drives the stepper's linear gating, and Next's disabled state with it. */
  readonly completed = computed(() => this.form()().valid());

  protected readonly existReplicationOptions = signal<Option[]>([]);

  protected readonly transportOptions = [
    { label: this.translate.instant('Encryption (more secure, but slower)'), value: TransportMode.Ssh },
    { label: this.translate.instant('No Encryption (less secure, but faster)'), value: TransportMode.Netcat },
  ];

  protected readonly datasetFromOptions = [
    { label: this.translate.instant('On this System'), value: DatasetSource.Local },
    { label: this.translate.instant('On a Different System'), value: DatasetSource.Remote },
  ];

  protected readonly schemaOrRegexOptions = [
    {
      label: this.translate.instant(helptextReplicationWizard.namingSchemaLabel),
      value: SnapshotNamingOption.NamingSchema,
    },
    {
      label: this.translate.instant(helptextReplicationWizard.nameRegexLabel),
      value: SnapshotNamingOption.NameRegex,
    },
  ];

  protected readonly encryptionKeyFormatOptions = [
    { label: this.translate.instant('HEX'), value: EncryptionKeyFormat.Hex },
    { label: this.translate.instant('PASSPHRASE'), value: EncryptionKeyFormat.Passphrase },
  ];

  private readonly sourceFrom = computed(() => this.form().source_datasets_from().value());
  private readonly targetFrom = computed(() => this.form().target_dataset_from().value());

  protected readonly isRemoteSource = computed(() => this.sourceFrom() === DatasetSource.Remote);
  protected readonly isRemoteTarget = computed(() => this.targetFrom() === DatasetSource.Remote);

  protected readonly schemaOrRegexLabel = computed(() => {
    return this.sourceFrom() === DatasetSource.Local
      ? helptextReplicationWizard.nameSchemaOrRegexPush
      : helptextReplicationWizard.nameSchemaOrRegexPull;
  });

  /** The connection the explorers browse through: the remote end's, whichever end that is. */
  private readonly remoteConnection = computed(() => {
    const source = this.isRemoteSource() ? this.form().ssh_credentials_source().value() : null;
    const target = this.isRemoteTarget() ? this.form().ssh_credentials_target().value() : null;
    return (source || target) as number | null;
  });

  private readonly transport = computed(() => this.form().transport().value());
  private readonly localNodeProvider = this.datasetService.getDatasetNodeProvider();
  private readonly remoteNodeProvider = computed<TreeNodeProvider | null>(() => {
    const sshCredential = this.remoteConnection();
    if (!sshCredential) {
      return null;
    }
    return this.replicationService.getTreeNodeProvider({ transport: this.transport(), sshCredential });
  });

  protected readonly sourceNodeProvider = computed(() => {
    return this.isRemoteSource() ? this.remoteNodeProvider() : this.localNodeProvider;
  });

  protected readonly targetNodeProvider = computed(() => {
    return this.isRemoteTarget() ? this.remoteNodeProvider() : this.localNodeProvider;
  });

  constructor() {
    effect(() => {
      const current = this.form()().value();
      untracked(() => this.reactToEdits(current));
    });
  }

  ngOnInit(): void {
    this.loadExistReplication();
    this.loadSshConnections();

    this.countRequests$.pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => this.getSnapshots());
  }

  private get values(): WhatAndWhereModel {
    return this.form()().value();
  }

  private patch(values: Partial<WhatAndWhereModel>): void {
    this.form()().value.update((current) => ({ ...current, ...values }));
  }

  /**
   * What the Reactive step did from `valueChanges`: picking a location resets what depended on the old one,
   * and the task name follows the datasets. Writes made here come back through the effect as edits of their
   * own, so a reset that changes another value reacts to that in turn, as a chain of `valueChanges` did.
   * Loading or clearing a task writes its whole result at once and marks it seen, so it is not reacted to.
   */
  private reactToEdits(current: WhatAndWhereModel): void {
    const previous = this.seen;
    this.seen = current;
    if (!previous) {
      return;
    }
    const changed = (key: keyof WhatAndWhereModel): boolean => previous[key] !== current[key];

    if (changed('exist_replication')) {
      this.onExistReplicationPicked(current.exist_replication);
      return;
    }

    if (changed('source_datasets_from')) {
      this.store.markLocationPicked();
      const source = current.source_datasets_from;
      this.patch({
        source_datasets: [],
        ...(source === DatasetSource.Local ? { custom_snapshots: false } : {}),
        // A pull lands on this system and always picks its snapshots by name. Destination is cleared even when it
        // already was on this system, as re-setting the destination location always did.
        ...(source === DatasetSource.Remote
          ? { target_dataset_from: DatasetSource.Local, target_dataset: '', custom_snapshots: true }
          : {}),
        ...(source !== DatasetSource.Remote ? { schema_or_regex: SnapshotNamingOption.NamingSchema } : {}),
      });
    }

    if (changed('custom_snapshots') && !current.custom_snapshots) {
      this.patch({ schema_or_regex: SnapshotNamingOption.NamingSchema });
      this.getSnapshots();
    }

    if (changed('target_dataset_from')) {
      this.store.markLocationPicked();
      this.patch({ target_dataset: '' });
    }

    if (changed('encryption_key_format') && current.encryption_key_format === EncryptionKeyFormat.Passphrase) {
      this.patch({ encryption_key_generate: true });
    }

    if (changed('source_datasets') || changed('target_dataset')) {
      this.genTaskName();
    }
    if (changed('source_datasets')) {
      this.getSnapshots();
    }

    // Switching which name field applies recounts too: the count shown was for the other one.
    const namingSwitched = (changed('custom_snapshots') && current.custom_snapshots) || changed('schema_or_regex');
    if (changed('naming_schema') || changed('name_regex') || namingSwitched) {
      this.countRequests$.next();
    }

    if (changed('ssh_credentials_source')) {
      this.offerSudo(current.ssh_credentials_source);
    }
    if (changed('ssh_credentials_target')) {
      this.offerSudo(current.ssh_credentials_target);
    }
  }

  /** Writes a whole new state for the step, which is not an edit to react to. */
  private replaceValues(values: WhatAndWhereModel): void {
    this.form()().value.set(values);
    this.seen = values;
  }

  private onExistReplicationPicked(id: number | null): void {
    const selectedTask = this.existingTasks.find((task) => task.id === id);
    if (selectedTask) {
      this.loadReplicationTask(selectedTask);
    } else {
      this.clearReplicationTask();
    }
  }

  /** Fills the step from an existing task: its ends, datasets, transport and name. */
  private loadReplicationTask(task: ReplicationTask): void {
    const isPush = task.direction === Direction.Push;
    const sourceFrom = isPush ? DatasetSource.Local : DatasetSource.Remote;
    const targetFrom = isPush && task.ssh_credentials ? DatasetSource.Remote : DatasetSource.Local;
    const sourcePrefix = sourceFrom === DatasetSource.Remote ? '' : `${mntPath}/`;
    const targetPrefix = targetFrom === DatasetSource.Remote ? '' : `${mntPath}/`;
    const credential = task.ssh_credentials?.id ?? null;

    this.store.markLocationPicked();
    this.replaceValues({
      ...this.values,
      source_datasets_from: sourceFrom,
      target_dataset_from: targetFrom,
      ...(isPush && credential ? { ssh_credentials_target: credential } : {}),
      ...(isPush ? {} : { ssh_credentials_source: credential }),
      // As picking each location would have: a local source starts without custom snapshots, by schema.
      custom_snapshots: !isPush,
      ...(isPush ? { schema_or_regex: SnapshotNamingOption.NamingSchema } : {}),
      source_datasets: task.source_datasets.map((item) => sourcePrefix + item),
      target_dataset: targetPrefix + task.target_dataset,
      transport: task.transport,
      name: task.name,
    });
    this.offerSudo(credential);
    this.getSnapshots();
  }

  /** Back to an empty step, keeping only the task picker itself and Inherit Encryption. */
  private clearReplicationTask(): void {
    const values = this.values;
    this.store.markLocationPicked();
    this.replaceValues({
      ...newWhatAndWhereModel(),
      exist_replication: values.exist_replication,
      encryption_inherit: values.encryption_inherit,
    });
    this.getSnapshots();
  }

  openAdvanced(): void {
    // Panel host: swap the wizard out for the advanced form in place.
    this.formPanel.swap(ReplicationFormComponent, {
      title: this.translate.instant('Add Replication Task'),
      wide: true,
    });
  }

  getSnapshots(): void {
    const value = activeValue(this.form());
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

    this.store.setSnapshotCountError(null);
    if (payload.datasets.length > 0 && (payload.naming_schema || payload.name_regex)) {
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
          this.isSnapshotsWarning.set(false);
          if (snapshotCount.eligible === 0) {
            if (value.source_datasets_from === DatasetSource.Local) {
              snapexpl = this.translate.instant('Snapshots will be created automatically.');
            } else {
              this.isSnapshotsWarning.set(true);
            }
          }
          const found = this.translate.instant('{count} snapshots found.', { count: snapshotCount.eligible });
          this.snapshotsText.set(`${found} ${snapexpl}`);
        },
        error: (error: unknown) => {
          this.snapshotsText.set('');
          const errorMessage = this.errorParser.getFirstErrorMessage(error);
          if (errorMessage) {
            this.store.setSnapshotCountError(errorMessage);
          }
        },
      });
    } else {
      this.snapshotsText.set('');
    }
  }

  getSummary(): SummarySection {
    const values = activeValue(this.form());

    return [
      {
        label: this.translate.instant(helptextReplicationWizard.sourceDatasetsLabel),
        value: (values.source_datasets ?? []).join(','),
      },
      {
        label: this.translate.instant(helptextReplicationWizard.targetDatasetLabel),
        value: values.target_dataset || '',
      },
    ];
  }

  private loadExistReplication(): void {
    this.replicationService
      .getReplicationTasks()
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((tasks: ReplicationTask[]) => {
        this.existingTasks = tasks;
        this.store.setTakenNames(tasks.map((task) => task.name));
        this.existReplicationOptions.set(tasks.map((task) => {
          const exp = task.state?.datetime
            ? this.translate.instant('last run {date}', {
                date: format(new Date(task.state.datetime.$date), this.localeService.dateFormat),
              })
            : this.translate.instant('never ran');
          return { label: `${task.name} (${exp})`, value: task.id };
        }));
      });
  }

  private loadSshConnections(): void {
    this.keychainCredentials.getSshConnections()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((connections) => {
        this.sshCredentials = connections;
      });
  }

  /** Offers sudo once, for a connection to a remote end that does not log in as root. */
  private offerSudo(credentialId: WhatAndWhereModel['ssh_credentials_source']): void {
    const selectedCredential = this.sshCredentials.find((credential) => credential.id === credentialId);
    const isRootUser = selectedCredential?.attributes?.username === 'root';
    const isNonRemote = !(this.isRemoteSource() || this.isRemoteTarget());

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
      this.form().sudo().value.set(useSudo);
    });
  }

  /** Names the task after its datasets, from what the step would send for them. */
  private genTaskName(): void {
    const value = activeValue(this.form());
    const source = (value.source_datasets || []).map((item) => item.replace(`${mntPath}/`, ''));
    const target = (value.target_dataset || '').replace(`${mntPath}/`, '');
    if (!source.length && !target) {
      this.patch({ name: '' });
      return;
    }
    const suggestName = source.length > 3
      ? `${source[0]},...,${source[source.length - 1]} - ${target}`
      : `${source.join(',')} - ${target}`;
    this.patch({ name: suggestName });
  }
}
