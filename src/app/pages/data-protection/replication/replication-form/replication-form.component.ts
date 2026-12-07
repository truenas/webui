import {
  ChangeDetectionStrategy, Component, DestroyRef, Injector, OnInit,
  computed, effect, inject, input, signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { apply, form } from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnTestIdDirective } from '@truenas/ui-components';
import { of } from 'rxjs';
import { skip, switchMap } from 'rxjs/operators';
import { Direction } from 'app/enums/direction.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { Role } from 'app/enums/role.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { CountManualSnapshotsParams, toCountManualSnapshotsArgs } from 'app/interfaces/count-manual-snapshots.interface';
import { KeychainSshCredentials } from 'app/interfaces/keychain-credential.interface';
import { ReplicationCreate, ReplicationTask, toReplicationCreateArgs } from 'app/interfaces/replication-task.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TreeNodeProvider } from 'app/modules/forms/file-picker/tree-node-provider.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import {
  SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/side-panel-footer-actions';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  editReplicationFormModel,
  newReplicationFormModel,
  ReplicationFormModel,
  replicationFormFieldsMap,
} from 'app/pages/data-protection/replication/replication-form/replication-form.model';
import {
  GeneralSectionComponent, generalPayload, generalSchema,
} from 'app/pages/data-protection/replication/replication-form/sections/general-section/general-section.component';
import {
  ScheduleSectionComponent, schedulePayload,
} from 'app/pages/data-protection/replication/replication-form/sections/schedule-section/schedule-section.component';
import {
  SourceSectionComponent, sourcePayload, sourceSchema,
} from 'app/pages/data-protection/replication/replication-form/sections/source-section/source-section.component';
import {
  TargetSectionComponent, targetPayload, targetSchema,
} from 'app/pages/data-protection/replication/replication-form/sections/target-section/target-section.component';
import {
  TransportSectionComponent, transportPayload, transportSchema,
} from 'app/pages/data-protection/replication/replication-form/sections/transport-section/transport-section.component';
import {
  ReplicationWizardComponent,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.component';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { ErrorParserService } from 'app/services/errors/error-parser.service';
import { KeychainCredentialService } from 'app/services/keychain-credential.service';
import { ReplicationService } from 'app/services/replication.service';

@Component({
  selector: 'ix-replication-form',
  templateUrl: './replication-form.component.html',
  styleUrls: ['./replication-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReplicationService, SignalFormErrors],
  imports: [
    IxFormComponent,
    GeneralSectionComponent,
    TransportSectionComponent,
    SourceSectionComponent,
    TargetSectionComponent,
    ScheduleSectionComponent,
    TnTestIdDirective,
    TranslateModule,
  ],
})
export class ReplicationFormComponent extends IxFormHostForm<boolean, ReplicationFormModel> implements OnInit {
  private api = inject(ApiService);
  private errorParser = inject(ErrorParserService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private dialog = inject(DialogService);
  private datasetService = inject(DatasetService);
  private replicationService = inject(ReplicationService);
  private keychainCredentials = inject(KeychainCredentialService);
  private authService = inject(AuthService);
  private formPanel = inject(FormSidePanelService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  /** The record being edited, supplied by the `<tn-side-panel>` host (undefined = create). */
  readonly replicationToEdit = input<ReplicationTask | undefined>(undefined);

  /** True while the eligible-snapshot count is in flight — surfaced through {@link isBusy}. */
  private readonly isCountingSnapshots = signal(false);

  protected existingReplication: ReplicationTask | undefined;

  protected readonly eligibleSnapshotsMessage = signal('');
  protected readonly isEligibleSnapshotsMessageRed = signal(false);
  private isSudoDialogShown = false;
  private sshCredentials: KeychainSshCredentials[] = [];

  readonly requiredRoles = [Role.ReplicationTaskWrite, Role.ReplicationTaskWritePull];

  private readonly model = signal<ReplicationFormModel>(newReplicationFormModel());

  // Narrowed to one value each, so that what derives from them (the explorers above all) only changes
  // when they do, not on every keystroke elsewhere in the model.
  protected readonly direction = computed(() => this.model().general.direction);
  protected readonly transport = computed(() => this.model().general.transport);
  private readonly sshCredential = computed(() => this.model().transport.ssh_credentials);

  protected readonly isLocal = computed(() => this.transport() === TransportMode.Local);
  protected readonly isPush = computed(() => this.direction() === Direction.Push);
  protected readonly isSourceLocal = computed(() => this.isPush() || this.isLocal());
  protected readonly isTargetLocal = computed(() => !this.isPush() || this.isLocal());
  protected readonly usesNameRegex = computed(() => {
    return this.model().source.schema_or_regex === SnapshotNamingOption.NameRegex;
  });

  private readonly localNodeProvider = this.datasetService.getDatasetNodeProvider();
  private readonly remoteNodeProvider = computed<TreeNodeProvider | null>(() => {
    const sshCredential = this.sshCredential();
    if (this.isLocal() || !sshCredential) {
      return null;
    }
    return this.replicationService.getTreeNodeProvider({
      transport: this.transport(),
      sshCredential: sshCredential as number,
    });
  });

  protected readonly sourceNodeProvider = computed(() => {
    return this.isSourceLocal() ? this.localNodeProvider : this.remoteNodeProvider();
  });

  protected readonly targetNodeProvider = computed(() => {
    return this.isPush() && !this.isLocal() ? this.remoteNodeProvider() : this.localNodeProvider;
  });

  /**
   * One model for the whole form. Each section renders its group and exports the rules for it; they are
   * applied here, where the values they read from other sections are at hand.
   */
  protected readonly form = form(this.model, (path) => {
    apply(path.general, generalSchema);
    apply(path.transport, (transport) => transportSchema(transport, {
      transport: this.transport,
      lockLargeBlock: () => Boolean(this.replicationToEdit()?.large_block),
    }));
    apply(path.source, (source) => sourceSchema(source, {
      hasNodeProvider: () => Boolean(this.sourceNodeProvider()),
    }));
    apply(path.target, (target) => targetSchema(target, {
      hasNodeProvider: () => Boolean(this.targetNodeProvider()),
    }));
    this.serverErrors.apply(path);
  });

  /**
   * Whether the panel should show its progress bar: the wrapper's own submit/load state, plus the
   * eligible-snapshot count this form runs on its own. The count deliberately does NOT gate Save
   * (which `externalLoading` would), since it re-runs on every source-dataset edit.
   */
  override isBusy(): boolean {
    return this.isCountingSnapshots() || super.isBusy();
  }

  constructor() {
    super();
    // Custom retention needs a naming schema, so picking by regular expression takes it away.
    effect(() => {
      if (!this.usesNameRegex()) {
        return;
      }
      untracked(() => {
        if (this.model().target.retention_policy === RetentionPolicy.Custom) {
          this.form.target.retention_policy().value.set(RetentionPolicy.None);
        }
      });
    });
  }

  ngOnInit(): void {
    this.existingReplication = this.replicationToEdit();
    if (this.existingReplication) {
      this.model.set(editReplicationFormModel(this.existingReplication));
      this.form().reset();
    }

    // Started after the edited record is in the model, so each reacts to the record once and then to edits.
    this.countSnapshotsOnChanges();
    this.listenForSshCredentialChanges();
  }

  get isNew(): boolean {
    return !this.existingReplication;
  }

  /**
   * Secondary footer action rendered by the `<tn-side-panel>` host. Only in create mode (reached by
   * swapping out of the wizard) — editing an existing task has no wizard to switch back to.
   */
  get footerActions(): SidePanelFooterAction[] {
    return this.isNew
      ? [{ label: T('Switch To Wizard'), testId: 'switch-to-wizard', onClick: () => this.onSwitchToWizard() }]
      : [];
  }

  protected handleSubmit = (): SubmitResult => {
    const payload = this.getPayload();
    const isNew = this.isNew;

    return {
      request$: this.existingReplication
        ? this.api.call('replication.update', [this.existingReplication.id, toReplicationCreateArgs(payload)])
        : this.api.call('replication.create', [toReplicationCreateArgs(payload)]),
      successMessage: isNew
        ? this.translate.instant('Replication task created.')
        : this.translate.instant('Replication task saved.'),
      // Middleware names fields flat (`replication_create.name`); the model keeps them in section groups.
      onError: (error: unknown) => {
        this.serverErrors.handleValidationErrors(error, replicationFormFieldsMap);
        return true;
      },
    };
  };

  onSwitchToWizard(): void {
    // Swap back to the wizard in place (footerless — the stepper owns its buttons).
    this.formPanel.swap(ReplicationWizardComponent, {
      title: this.translate.instant('Replication Task Wizard'),
      wide: true,
      footerless: true,
    });
  }

  private getPayload(): ReplicationCreate {
    const {
      general, transport, source, target, schedule,
    } = this.model();
    return {
      ...generalPayload(general),
      ...transportPayload(transport, general.transport),
      ...sourcePayload(source, this.isPush()),
      ...targetPayload(target, {
        hasNodeProvider: Boolean(this.targetNodeProvider()),
        generateHexKey: () => this.replicationService.generateEncryptionHexKey(64),
      }),
      ...schedulePayload(schedule),
    } as ReplicationCreate;
  }

  /** What the eligible-snapshot count depends on. */
  private readonly countInputs = computed(() => {
    const { general, source } = this.model();
    return [
      general.transport,
      general.direction,
      source.name_regex,
      source.also_include_naming_schema,
      source.source_datasets,
    ] as unknown[];
  }, { equal: (previous, next) => previous.every((value, index) => value === next[index]) });

  /** Counts for the loaded record, then again after each change to what the count depends on. */
  private countSnapshotsOnChanges(): void {
    toObservable(this.countInputs, { injector: this.injector })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.countEligibleManualSnapshots());
  }

  private canCountSnapshots(formValues: ReplicationCreate): boolean {
    return this.isPush()
      && Boolean(formValues.source_datasets?.length)
      && (Boolean(formValues.name_regex) || Number(formValues.also_include_naming_schema?.length) > 0);
  }

  private countEligibleManualSnapshots(): void {
    const formValues = this.getPayload();
    if (!this.canCountSnapshots(formValues)) {
      this.eligibleSnapshotsMessage.set('');
      return;
    }

    const payload: CountManualSnapshotsParams = {
      datasets: formValues.source_datasets || [],
      transport: formValues.transport,
      ssh_credentials: formValues.transport === TransportMode.Local ? null : formValues.ssh_credentials,
    };

    if (formValues.name_regex) {
      payload.name_regex = formValues.name_regex;
    } else {
      payload.naming_schema = formValues.also_include_naming_schema;
    }

    this.isCountingSnapshots.set(true);

    this.authService.hasRole(this.requiredRoles).pipe(
      switchMap((hasRole) => {
        if (hasRole) {
          return this.api.call('replication.count_eligible_manual_snapshots', [toCountManualSnapshotsArgs(payload)]);
        }
        return of({ eligible: 0, total: 0 });
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (eligibleSnapshots) => {
        this.isEligibleSnapshotsMessageRed.set(eligibleSnapshots.eligible === 0);
        this.eligibleSnapshotsMessage.set(this.translate.instant(
          '{eligible} of {total} existing snapshots of dataset {dataset} would be replicated with this task.',
          {
            eligible: eligibleSnapshots.eligible,
            total: eligibleSnapshots.total,
            dataset: String(formValues.source_datasets),
          },
        ));
        this.isCountingSnapshots.set(false);
      },
      error: (error: unknown) => {
        this.isEligibleSnapshotsMessageRed.set(true);
        const message = this.translate.instant('Error counting eligible snapshots.');
        const firstError = this.errorParser.getFirstErrorMessage(error);
        this.eligibleSnapshotsMessage.set(firstError ? `${message} ${firstError}` : message);

        this.isCountingSnapshots.set(false);
      },
    });
  }

  /**
   * Picking another SSH connection clears the destination, which belonged to the old one, and offers sudo
   * once for a connection that does not log in as root. Only the user's picks count, not the loaded record.
   */
  private listenForSshCredentialChanges(): void {
    this.keychainCredentials.getSshConnections()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sshCredentials) => {
        this.sshCredentials = sshCredentials;
      });

    toObservable(this.sshCredential, { injector: this.injector })
      .pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe((credentialId) => {
        this.form.target.target_dataset().value.set(null);
        this.offerSudo(credentialId);
      });
  }

  private offerSudo(credentialId: ReplicationFormModel['transport']['ssh_credentials']): void {
    const selectedCredential = this.sshCredentials.find((credential) => credential.id === credentialId);
    const isRootUser = selectedCredential?.attributes?.username === 'root';

    if (!selectedCredential || isRootUser || this.isSudoDialogShown) {
      return;
    }

    this.isSudoDialogShown = true;
    this.dialog.confirm({
      title: this.translate.instant('Sudo Enabled'),
      message: this.translate.instant(helptextReplicationWizard.sudoWarning),
      hideCheckbox: true,
      buttonText: this.translate.instant('Use Sudo For ZFS Commands'),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((useSudo) => {
      this.form.general.sudo().value.set(useSudo);
    });
  }
}
