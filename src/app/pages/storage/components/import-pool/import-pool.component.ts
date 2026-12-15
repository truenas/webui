import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { Router } from '@angular/router';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent, TnSpinnerComponent,
} from '@truenas/ui-components';
import {
  Observable, catchError, forkJoin, last, map, of, switchMap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { PoolStatus } from 'app/enums/pool-status.enum';
import { Role } from 'app/enums/role.enum';
import { observeJob } from 'app/helpers/operators/observe-job.operator';
import { helptextImport } from 'app/helptext/storage/volumes/volume-import-wizard';
import { Dataset } from 'app/interfaces/dataset.interface';
import { toDiskDetails } from 'app/interfaces/disk.interface';
import { Job } from 'app/interfaces/job.interface';
import { Option } from 'app/interfaces/option.interface';
import { PoolFindResult } from 'app/interfaces/pool-import.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { optionTestIdByLabel } from 'app/modules/forms/ix-forms/constants/tn-select-option-test-id.constant';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { LockedSedDisksComponent } from './locked-sed-disks/locked-sed-disks.component';
import { UnlockSedDisksComponent } from './unlock-sed-disks/unlock-sed-disks.component';
import { filterLockedSedDisks, LockedSedDisk } from './utils/sed-disk.utils';

enum ImportStep {
  Loading = 'loading',
  LockedSed = 'locked-sed',
  UnlockSed = 'unlock-sed',
  Import = 'import',
}

interface ImportPoolModel {
  guid: string;
}

@Component({
  selector: 'ix-import-pool',
  templateUrl: './import-pool.component.html',
  styleUrls: ['./import-pool.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnSpinnerComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    FormActionsComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TranslateModule,
    LockedSedDisksComponent,
    UnlockSedDisksComponent,
  ],
  providers: [SignalFormErrors],
})
export class ImportPoolComponent extends IxFormHostForm<boolean, ImportPoolModel> implements OnInit {
  private api = inject(ApiService);
  private datasetApi = inject(DatasetApiService);
  private errorHandler = inject(ErrorHandlerService);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);
  private router = inject(Router);
  private loader = inject(LoaderService);
  private serverErrors = inject(SignalFormErrors);
  private destroyRef = inject(DestroyRef);

  protected readonly requiredRoles = [Role.PoolWrite];

  protected readonly helptext = helptextImport;
  protected readonly ImportStep = ImportStep;
  protected currentStep = signal<ImportStep>(ImportStep.Loading);
  protected lockedSedDisks = signal<LockedSedDisk[]>([]);
  protected globalSedPassword = signal('');

  /**
   * Every pool in the select. `id` is set for a pool that is already configured on the system but
   * offline — typically one whose SED disks were locked at boot and have since been unlocked.
   * `pool.import_find` leaves those out because they are in the database, and `pool.import_pool`
   * would add a second entry for them, so they are imported with `pool.reimport` instead.
   */
  private importablePools: {
    name: string;
    guid: string;
    id?: number;
  }[] = [];

  private readonly model = signal<ImportPoolModel>({ guid: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.guid);
    this.serverErrors.apply(path);
  });

  protected readonly poolLabel = helptextImport.poolLabel;
  protected readonly poolOptions = signal<Option[]>([]);

  /**
   * The option label is `<name> | <guid>` while the value is the bare guid, so the
   * test id is pinned to the label to keep the pre-migration `option-guid-<name>-<guid>`.
   */
  protected readonly poolOptionTestIdKey = optionTestIdByLabel;

  private readonly unlockSedDisks = viewChild(UnlockSedDisksComponent);

  ngOnInit(): void {
    this.checkForLockedDisks();
  }

  /**
   * The unlock-SED step edits a form owned by the child component, which the inherited guard
   * (which only sees `form`) can't see — so a half-typed SED password would be discarded silently.
   */
  override hasUnsavedChanges(): boolean {
    return super.hasUnsavedChanges() || Boolean(this.unlockSedDisks()?.hasUnsavedChanges());
  }

  // The step machine drives its own progress (the `loading` step's spinner) rather than
  // `loadFormConfig`: these run before the `<ix-form>` exists, and they chain into one another —
  // a nested `loadFormConfig` would cancel the load that started it.
  private checkForLockedDisks(): void {
    this.currentStep.set(ImportStep.Loading);

    forkJoin([
      this.api.call('disk.details').pipe(map(toDiskDetails)),
      this.api.call('system.advanced.sed_global_password'),
    ]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ([diskDetails, sedGlobalPassword]) => {
        this.globalSedPassword.set(sedGlobalPassword || '');

        const allDisks = [...diskDetails.used, ...diskDetails.unused];
        const lockedDisks = filterLockedSedDisks(allDisks);
        this.lockedSedDisks.set(lockedDisks);

        if (lockedDisks.length > 0) {
          this.currentStep.set(ImportStep.LockedSed);
        } else {
          this.loadImportablePools();
        }
      },
      error: (error: unknown) => {
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  private loadImportablePools(): void {
    // Show the spinner step while the find job runs, instead of leaving the SED step on screen.
    this.currentStep.set(ImportStep.Loading);

    forkJoin([
      this.api.job('pool.import_find').pipe(observeJob(), last()),
      this.loadOfflinePools(),
    ]).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ([importablePoolFindJob, offlinePools]) => {
        const result: PoolFindResult[] = importablePoolFindJob.result || [];
        this.importablePools = [
          ...result.map((pool) => ({ name: pool.name, guid: pool.guid })),
          ...offlinePools,
        ];

        const offlineSuffix = this.translate.instant('Offline, configured on this system');
        this.poolOptions.set(this.importablePools.map((pool) => ({
          label: pool.id === undefined
            ? `${pool.name} | ${pool.guid}`
            : `${pool.name} | ${pool.guid} (${offlineSuffix})`,
          value: pool.guid,
        } as Option)));

        this.currentStep.set(ImportStep.Import);
      },
      error: (error: unknown) => {
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  /**
   * Configured pools that ZFS has not imported. Supplementary: if the query fails, the wizard still
   * lists the pools `pool.import_find` found.
   */
  private loadOfflinePools(): Observable<{ id: number; name: string; guid: string }[]> {
    return this.api.query('pool.query', [['status', '=', PoolStatus.Offline]]).pipe(
      map((pools) => pools.map((pool) => ({ id: pool.id, name: pool.name, guid: pool.guid }))),
      catchError((error: unknown) => {
        console.error(error);
        return of([]);
      }),
    );
  }

  protected onLockedSedSkip(): void {
    this.loadImportablePools();
  }

  protected onLockedSedUnlock(): void {
    this.currentStep.set(ImportStep.UnlockSed);
  }

  protected onUnlockSkip(): void {
    this.loadImportablePools();
  }

  protected onUnlockSuccess(): void {
    this.checkForLockedDisks();
  }

  protected handleSubmit = (): SubmitResult<boolean, [Dataset[], boolean]> => ({
    request$: this.dialogService.jobDialog(
      this.importJob(),
      { title: this.translate.instant('Importing Pool') },
    )
      .afterClosed()
      .pipe(switchMap(() => this.checkIfUnlockNeeded())),
    successMessage: this.translate.instant('Pool imported successfully.'),
    onSuccess: ([datasets, shouldTryUnlocking]) => {
      if (shouldTryUnlocking) {
        this.router.navigate(['/datasets', datasets[0].id, 'unlock']);
      }
    },
  });

  private importJob(): Observable<Job> {
    const { guid } = this.model();
    const offlinePoolId = this.importablePools.find((pool) => pool.guid === guid)?.id;
    return offlinePoolId === undefined
      ? this.api.job('pool.import_pool', [{ guid }])
      : this.api.job('pool.reimport', [offlinePoolId]);
  }

  private checkIfUnlockNeeded(): Observable<[Dataset[], boolean]> {
    const selectedPool = this.importablePools.find((pool) => pool.guid === this.model().guid);
    if (!selectedPool) {
      return of([[], false]);
    }
    return this.datasetApi.loadDatasets([selectedPool.name])
      .pipe(
        this.loader.withLoader(),
        switchMap((poolDatasets): Observable<[Dataset[], boolean]> => {
          if (poolDatasets[0].locked && poolDatasets[0].encryption_root === poolDatasets[0].id) {
            return this.dialogService.confirm({
              title: this.translate.instant('Unlock Pool'),
              message: this.translate.instant('This pool has an encrypted root dataset which is locked. Do you want to unlock it?'),
              hideCheckbox: true,
            }).pipe(
              map((confirmed) => [poolDatasets, confirmed]),
            );
          }
          return of([poolDatasets, false]);
        }),
      );
  }
}
