import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, computed, output, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { apply, form } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallParams, CallResponse } from '@truenas/api-client';
import { TnStepComponent, TnStepperComponent } from '@truenas/ui-components';
import { merge } from 'lodash-es';
import {
  catchError, EMPTY, forkJoin, map, Observable, of, switchMap, tap,
} from 'rxjs';
import { truenasDbKeyLocation } from 'app/constants/truenas-db-key-location.constant';
import { DatasetSource } from 'app/enums/dataset.enum';
import { Direction } from 'app/enums/direction.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { NetcatMode } from 'app/enums/netcat-mode.enum';
import { ReadOnlyMode } from 'app/enums/readonly-mode.enum';
import { RetentionPolicy } from 'app/enums/retention-policy.enum';
import { Role } from 'app/enums/role.enum';
import { ScheduleMethod } from 'app/enums/schedule-method.enum';
import { SnapshotNamingOption } from 'app/enums/snapshot-naming-option.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import {
  CountManualSnapshotsParams, EligibleManualSnapshotsCount, TargetUnmatchedSnapshotsParams, toCountManualSnapshotsArgs,
} from 'app/interfaces/count-manual-snapshots.interface';
import { PeriodicSnapshotTask, PeriodicSnapshotTaskCreate, toPeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import {
  ReplicationCreate, ReplicationTask, toReplicationCreateArgs, toReplicationTask,
} from 'app/interfaces/replication-task.interface';
import { Schedule } from 'app/interfaces/schedule.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { LoaderService } from 'app/modules/loader/loader.service';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReplicationWizardData } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard-data.interface';
import {
  defaultNamingSchema, newReplicationWizardModel, ReplicationWizardModel,
} from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';
import { ReplicationWizardStore } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.store';
import {
  ReplicationWhatAndWhereComponent, whatAndWhereSchema,
} from 'app/pages/data-protection/replication/replication-wizard/steps/replication-what-and-where/replication-what-and-where.component';
import {
  ReplicationWhenComponent, whenSchema,
} from 'app/pages/data-protection/replication/replication-wizard/steps/replication-when/replication-when.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { ReplicationService } from 'app/services/replication.service';

type CreateSnapshotArgs = CallParams<WebUiApiDirectory, 'pool.snapshot.create'>[0];
type CreatedSnapshot = CallResponse<WebUiApiDirectory, 'pool.snapshot.create'>;

@Component({
  selector: 'ix-replication-wizard',
  templateUrl: './replication-wizard.component.html',
  styleUrls: ['./replication-wizard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReplicationService, ReplicationWizardStore],
  imports: [
    TnStepperComponent,
    TnStepComponent,
    ReplicationWhatAndWhereComponent,
    ReplicationWhenComponent,
    TranslateModule,
  ],
})
export class ReplicationWizardComponent {
  private api = inject(ApiService);
  private replicationService = inject(ReplicationService);
  private errorHandler = inject(ErrorHandlerService);
  private dialogService = inject(DialogService);
  private cdr = inject(ChangeDetectorRef);
  private translate = inject(TranslateService);
  private loader = inject(LoaderService);
  private snackbar = inject(SnackbarService);
  private authService = inject(AuthService);
  private destroyRef = inject(DestroyRef);
  private store = inject(ReplicationWizardStore);

  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (true = saved). */
  readonly closed = output<boolean>();

  isLoading = false;
  defaultNamingSchema = defaultNamingSchema;

  private readonly model = signal<ReplicationWizardModel>(newReplicationWizardModel());

  /** Whether What and Where picked a source on this system. */
  protected readonly isSourceLocal = computed(() => {
    return this.model().whatAndWhere.source_datasets_from === DatasetSource.Local;
  });

  /** Custom retention needs a naming schema, so a remote source picked by regular expression does without. */
  protected readonly isCustomRetentionVisible = computed(() => {
    const { source_datasets_from: sourceFrom, schema_or_regex: schemaOrRegex } = this.model().whatAndWhere;
    return !(sourceFrom === DatasetSource.Remote && schemaOrRegex === SnapshotNamingOption.NameRegex);
  });

  /**
   * One model for both steps. Each step renders its group and exports the rules for it; they are applied
   * here, where what one step's rules read from the other is at hand.
   */
  protected readonly form = form(this.model, (path) => {
    apply(path.whatAndWhere, (whatAndWhere) => whatAndWhereSchema(whatAndWhere, this.store));
    apply(path.when, (when) => whenSchema(when, { isSourceLocal: this.isSourceLocal }));
  });

  eligibleSnapshots = 0;
  existSnapshotTasks: number[] = [];
  createdSnapshots: CreatedSnapshot[] = [];
  createdSnapshotTasks: PeriodicSnapshotTask[] = [];
  createdReplication: ReplicationTask | undefined;

  /** Host hook (`<tn-side-panel>` closeGuard) — dirty across either step. */
  hasUnsavedChanges(): boolean {
    return this.form().dirty();
  }

  /** Whether the form is currently submitting; the host shows a progress bar while true. */
  isBusy(): boolean {
    return this.isLoading;
  }

  rollBack(): void {
    const requests: Observable<unknown>[] = [];

    this.createdSnapshots.forEach((snapshot) => {
      requests.push(this.api.call('pool.snapshot.delete', [snapshot.name]));
    });

    this.createdSnapshotTasks.forEach((task) => {
      // Temporary tasks created during wizard should not preserve retention (fixate_removal_date: false)
      requests.push(this.api.call('pool.snapshottask.delete', [task.id, { fixate_removal_date: false }]));
    });

    if (requests.length) {
      forkJoin(requests).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: () => {
          this.isLoading = false;
          this.cdr.markForCheck();
        },
        error: () => {
          this.isLoading = false;
          this.cdr.markForCheck();
        },
      });
    } else {
      this.isLoading = false;
      this.cdr.markForCheck();
    }
  }

  onSubmit(): void {
    this.isLoading = true;
    this.createdSnapshots = [];
    this.createdSnapshotTasks = [];
    this.createdReplication = undefined;
    this.cdr.markForCheck();

    const values = this.preparePayload();

    this.callCreateSnapshots(values).pipe(
      switchMap(() => this.callCreateTasks(values)),
      switchMap(() => this.callCreateReplication(values)),
      tap((createdReplication) => {
        this.snackbar.success(this.translate.instant('Replication task created.'));
        this.isLoading = false;
        this.createdReplication = createdReplication;
        this.cdr.markForCheck();
      }),
      switchMap((createdReplication) => {
        if (values.schedule_method === ScheduleMethod.Once && createdReplication) {
          return this.runReplicationOnce(createdReplication).pipe(
            catchError((err: unknown) => {
              this.handleError(err);
              return EMPTY;
            }),
            switchMap(() => of(createdReplication)),
          );
        }
        return of(createdReplication);
      }),
      catchError((err: unknown) => {
        this.handleError(err);
        return EMPTY;
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.closed.emit(true);
      },
      error: (err: unknown) => {
        this.handleError(err);
      },
    });
  }

  private runReplicationOnce(createdReplication: ReplicationTask): Observable<boolean> {
    this.loader.open(this.translate.instant('Starting task'));
    return this.api.startJob('replication.run', [createdReplication.id]).pipe(
      switchMap(() => {
        this.loader.close();
        return this.dialogService.info(
          this.translate.instant('Task started'),
          this.translate.instant('Replication <i>{name}</i> has started.', { name: createdReplication.name }),
          true,
        );
      }),
    );
  }

  /** Both steps' values, leaving out what does not apply, as the Reactive steps' `form.value` did. */
  private preparePayload(): ReplicationWizardData {
    const payload = merge(
      {},
      activeValue(this.form.whatAndWhere),
      activeValue(this.form.when),
    ) as unknown as ReplicationWizardData;
    payload.source_datasets = payload.source_datasets.map((item) => item.replace(`${mntPath}/`, ''));
    payload.target_dataset = payload.target_dataset.replace(`${mntPath}/`, '');
    return payload;
  }

  private getSnapshotsCount(payload: CountManualSnapshotsParams): Observable<EligibleManualSnapshotsCount> {
    return this.authService.hasRole([
      Role.ReplicationTaskWrite,
      Role.ReplicationTaskWritePull,
    ]).pipe(
      switchMap((hasRole) => {
        if (hasRole) {
          return this.api.call('replication.count_eligible_manual_snapshots', [toCountManualSnapshotsArgs(payload)]);
        }
        return of({ eligible: 0, total: 0 });
      }),
    );
  }

  private getUnmatchedSnapshots(payload: TargetUnmatchedSnapshotsParams): Observable<Record<string, string[]>> {
    return this.api.call('replication.target_unmatched_snapshots', payload).pipe(
      catchError(() => of({})), // Will not block the creation process if this request fails
    );
  }

  private createPeriodicSnapshotTask(payload: PeriodicSnapshotTaskCreate): Observable<PeriodicSnapshotTask> {
    return this.api.call('pool.snapshottask.create', [payload]).pipe(map(toPeriodicSnapshotTask));
  }

  private createSnapshot(payload: CreateSnapshotArgs): Observable<CreatedSnapshot> {
    return this.api.call('pool.snapshot.create', [payload]);
  }

  private createReplication(payload: ReplicationCreate): Observable<ReplicationTask> {
    return this.api.call('replication.create', [toReplicationCreateArgs(payload)]).pipe(map(toReplicationTask));
  }

  private getSnapshotsCountPayload(value: ReplicationWizardData): CountManualSnapshotsParams | undefined {
    let transport = value.transport || TransportMode.Local;
    if (value.ssh_credentials_target) {
      transport = TransportMode.Local;
    }

    const payload: CountManualSnapshotsParams = {
      datasets: value.source_datasets || [],
      transport: value.ssh_credentials_target ? TransportMode.Local : transport,
      ssh_credentials: transport === TransportMode.Local ? null : value.ssh_credentials_source,
    };

    // A local source has no schema/regex choice: Replicate Custom Snapshots always means the regex.
    const isLocalCustom = value.source_datasets_from === DatasetSource.Local && value.custom_snapshots;
    if (value.schema_or_regex === SnapshotNamingOption.NameRegex || isLocalCustom) {
      payload.name_regex = value.name_regex;
    } else {
      payload.naming_schema = [value.naming_schema || this.defaultNamingSchema];
    }

    if (payload.datasets.length > 0) {
      return payload;
    }
    return undefined;
  }

  private getPeriodicSnapshotTasksPayload(data: ReplicationWizardData): PeriodicSnapshotTaskCreate[] {
    const payload: PeriodicSnapshotTaskCreate[] = [];
    for (const dataset of data.source_datasets) {
      payload.push({
        dataset,
        recursive: data.recursive,
        schedule: crontabToSchedule(data.schedule_picker),
        lifetime_value: data.source_lifetime_value ?? 2,
        lifetime_unit: data.source_lifetime_unit ?? LifetimeUnit.Week,
        naming_schema: data.naming_schema ? data.naming_schema : this.defaultNamingSchema,
        enabled: true,
      });
    }
    return payload;
  }

  private getSnapshotsPayload(data: ReplicationWizardData): CreateSnapshotArgs[] {
    const payload: CreateSnapshotArgs[] = [];
    for (const dataset of data.source_datasets) {
      payload.push({
        dataset,
        naming_schema: data.naming_schema ? data.naming_schema : this.defaultNamingSchema,
        recursive: data.recursive ? data.recursive : false,
      });
    }
    return payload;
  }

  private getReplicationPayload(data: ReplicationWizardData): ReplicationCreate {
    let payload = {
      name: data.name,
      direction: data.source_datasets_from === DatasetSource.Remote ? Direction.Pull : Direction.Push,
      source_datasets: data.source_datasets,
      target_dataset: data.target_dataset,
      ssh_credentials: data.ssh_credentials_source || data.ssh_credentials_target,
      transport: data.transport ? data.transport : TransportMode.Local,
      retention_policy: data.retention_policy,
      recursive: data.recursive,
      encryption: data.encryption,
      sudo: data.sudo,
    } as ReplicationCreate;
    if (payload.encryption) {
      payload.encryption_key_format = data.encryption_key_format;
      if (data.encryption_key_format === EncryptionKeyFormat.Passphrase) {
        payload.encryption_key = data.encryption_key_passphrase;
      } else {
        payload.encryption_key = data.encryption_key_generate
          ? this.replicationService.generateEncryptionHexKey(64)
          : data.encryption_key_hex;
      }

      payload.encryption_key_location = data.encryption_key_location_truenasdb
        ? truenasDbKeyLocation
        : data.encryption_key_location;

      payload.encryption_inherit = data.encryption_inherit;
    }

    if (data.schedule_method === ScheduleMethod.Cron) {
      payload.auto = true;
      if (payload.direction === Direction.Pull) {
        payload.schedule = crontabToSchedule(data.schedule_picker);
        payload = this.setSchemaOrRegexForObject(payload, data.schema_or_regex, data.naming_schema, data.name_regex);
      } else {
        const createdIds = this.createdSnapshotTasks.map((task) => task.id);
        payload.periodic_snapshot_tasks = this.existSnapshotTasks.concat(createdIds);

        if (data.custom_snapshots) {
          payload = this.setSchemaOrRegexForObject(payload, data.schema_or_regex, data.naming_schema, data.name_regex);
        }
      }
    } else {
      payload.auto = false;
      if (payload.direction === Direction.Pull) {
        payload = this.setSchemaOrRegexForObject(payload, data.schema_or_regex, data.naming_schema, data.name_regex);
      } else if (data.schema_or_regex === SnapshotNamingOption.NamingSchema) {
        payload.also_include_naming_schema = data.naming_schema ? [data.naming_schema] : [this.defaultNamingSchema];
      } else if (data.name_regex) {
        payload.name_regex = data.name_regex;
      } else {
        // fallback when no other data to rely on
        payload.also_include_naming_schema = [this.defaultNamingSchema];
      }
    }

    if (data.retention_policy === RetentionPolicy.Custom) {
      payload.lifetime_value = data.lifetime_value;
      payload.lifetime_unit = data.lifetime_unit;
    }

    if (payload.transport === TransportMode.Netcat) {
      payload.netcat_active_side = NetcatMode.Remote; // default?
    }

    payload.readonly = data.schedule_method === ScheduleMethod.Cron || data.readonly
      ? ReadOnlyMode.Set
      : ReadOnlyMode.Ignore;
    return payload;
  }

  private isSnapshotTaskExist(payload: {
    dataset: string;
    schedule: Schedule;
    naming_schema?: string;
  }): Observable<PeriodicSnapshotTask[]> {
    return this.api.query('pool.snapshottask.query', [
      ['dataset', '=', payload.dataset],
      ['schedule.minute', '=', payload.schedule.minute],
      ['schedule.hour', '=', payload.schedule.hour],
      ['schedule.dom', '=', payload.schedule.dom],
      ['schedule.month', '=', payload.schedule.month],
      ['schedule.dow', '=', payload.schedule.dow],
      ['naming_schema', '=', payload.naming_schema ? payload.naming_schema : this.defaultNamingSchema],
    ]).pipe(map((tasks) => tasks.map(toPeriodicSnapshotTask)));
  }

  private setSchemaOrRegexForObject(
    data: ReplicationCreate,
    schemaOrRegex: SnapshotNamingOption,
    schema: string | null = null,
    regex: string | null = null,
  ): ReplicationCreate {
    const values = { ...data };
    if (schemaOrRegex === SnapshotNamingOption.NamingSchema) {
      values.naming_schema = schema ? [schema] : [this.defaultNamingSchema];
      delete values.name_regex;
    } else {
      values.name_regex = regex;
      delete values.naming_schema;
      delete values.also_include_naming_schema;
    }
    return values;
  }

  handleError(error: unknown): void {
    this.isLoading = false;
    this.cdr.markForCheck();
    this.errorHandler.showErrorModal(error);
    this.rollBack();
  }

  private callCreateSnapshots(values: ReplicationWizardData): Observable<CreatedSnapshot[] | null> {
    const snapshotsCountPayload = this.getSnapshotsCountPayload(values);
    if (snapshotsCountPayload) {
      return this.getSnapshotsCount(snapshotsCountPayload).pipe(
        switchMap((snapshotCount) => {
          this.eligibleSnapshots = snapshotCount.eligible;
          const requestsSnapshots = [];
          if (this.eligibleSnapshots === 0 && values.source_datasets_from === DatasetSource.Local) {
            for (const payload of this.getSnapshotsPayload(values)) {
              requestsSnapshots.push(this.createSnapshot(payload));
            }
          }
          return requestsSnapshots.length ? forkJoin(requestsSnapshots) : of(null);
        }),
        map((createdSnapshots) => this.createdSnapshots = (createdSnapshots || []).filter((snapshot) => !!snapshot)),
      );
    }
    return of(null);
  }

  private callCreateTasks(values: ReplicationWizardData): Observable<PeriodicSnapshotTask[] | null> {
    if (values.schedule_method === ScheduleMethod.Cron && values.source_datasets_from === DatasetSource.Local) {
      this.existSnapshotTasks = [];
      const requestsTasks = [];
      for (const payload of this.getPeriodicSnapshotTasksPayload(values)) {
        requestsTasks.push(
          this.isSnapshotTaskExist(payload).pipe(
            switchMap((tasks) => {
              if (tasks.length === 0) {
                return this.createPeriodicSnapshotTask(payload);
              }
              this.existSnapshotTasks.push(...tasks.map((task) => task.id));
              return of(null);
            }),
          ),
        );
      }
      if (requestsTasks.length) {
        return forkJoin(requestsTasks).pipe(
          map((createdSnapshotTasks) => {
            this.createdSnapshotTasks = (createdSnapshotTasks || []).filter((task) => !!task);
            return this.createdSnapshotTasks;
          }),
        );
      }
    }
    return of(null);
  }

  private callCreateReplication(values: ReplicationWizardData): Observable<ReplicationTask> {
    const replicationPayload = this.getReplicationPayload(values);
    return this.getUnmatchedSnapshots([
      replicationPayload.direction,
      replicationPayload.source_datasets || [],
      replicationPayload.target_dataset,
      replicationPayload.transport,
      replicationPayload.ssh_credentials,
    ]).pipe(
      switchMap((unmatchedSnapshots) => {
        const hasBadSnapshots = Object.values(unmatchedSnapshots).some((snapshots: string[]) => snapshots.length > 0);
        if (hasBadSnapshots) {
          return this.dialogService.confirm({
            title: this.translate.instant(helptextReplicationWizard.clearSnapshotDialogTitle),
            message: this.translate.instant(helptextReplicationWizard.clearSnapshotDialogContent),
          }).pipe(
            switchMap((dialogResult) => {
              const payloadWithAllowFromScratch = { ...replicationPayload, allow_from_scratch: dialogResult };
              return this.createReplication(payloadWithAllowFromScratch);
            }),
          );
        }
        return this.createReplication(replicationPayload);
      }),
    );
  }
}
