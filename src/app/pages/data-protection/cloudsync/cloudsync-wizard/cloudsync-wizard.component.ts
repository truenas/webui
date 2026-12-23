import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, forwardRef, output, Signal, viewChild, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnStepComponent, TnStepperComponent } from '@truenas/ui-components';
import {
  BehaviorSubject, Observable, finalize, map, merge, switchMap,
} from 'rxjs';
import { cloudSyncProviderNameMap } from 'app/enums/cloudsync-provider.enum';
import { Direction } from 'app/enums/direction.enum';
import { CloudSyncTask, CloudSyncTaskUpdate, toCloudSyncTask } from 'app/interfaces/cloud-sync-task.interface';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { CloudSyncWhatAndWhenComponent } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/steps/cloudsync-what-and-when/cloudsync-what-and-when.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { PathConflictsService } from 'app/services/path-conflicts/path-conflicts.service';
import { CloudSyncProviderComponent } from './steps/cloudsync-provider/cloudsync-provider.component';

@Component({
  selector: 'ix-cloudsync-wizard',
  templateUrl: './cloudsync-wizard.component.html',
  styleUrls: ['./cloudsync-wizard.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CloudSyncProviderComponent,
    CloudSyncWhatAndWhenComponent,
    TnStepperComponent,
    TnStepComponent,
    TranslateModule,
    AsyncPipe,
  ],
})
export class CloudSyncWizardComponent {
  private api = inject(ApiService);
  private pathConflicts = inject(PathConflictsService);
  private snackbarService = inject(SnackbarService);
  private cdr = inject(ChangeDetectorRef);
  private translate = inject(TranslateService);
  private errorHandler = inject(ErrorHandlerService);
  private destroyRef = inject(DestroyRef);

  readonly whatAndWhen: Signal<CloudSyncWhatAndWhenComponent>
    = viewChild(forwardRef(() => CloudSyncWhatAndWhenComponent));

  readonly cloudSyncProvider: Signal<CloudSyncProviderComponent>
    = viewChild(forwardRef(() => CloudSyncProviderComponent));

  /** Fired on a successful submit when hosted in a `<tn-side-panel>` (true = saved). */
  readonly closed = output<boolean>();

  isLoading$ = new BehaviorSubject(false);
  isProviderLoading$ = new BehaviorSubject(false);
  mergedLoading$: Observable<boolean> = merge(this.isLoading$, this.isProviderLoading$);
  existingCredential: CloudSyncCredential | undefined;

  /** Host hook (`<tn-side-panel>` closeGuard) — dirty across either step. */
  hasUnsavedChanges(): boolean {
    return Boolean(this.whatAndWhen()?.form().dirty() || this.cloudSyncProvider()?.isDirty());
  }

  /** Whether the form is currently submitting; the host shows a progress bar while true. */
  isBusy(): boolean {
    return this.isLoading$.value || this.isProviderLoading$.value;
  }

  /** Completes without emitting when the user declines to share the path with its other consumers. */
  private createTask(payload: CloudSyncTaskUpdate): Observable<CloudSyncTask> {
    // Only an enabled pull writes to its path; a push only reads it.
    return this.pathConflicts.confirmConflictsWhen(
      Boolean(payload.enabled && payload.direction === Direction.Pull),
      () => this.api.call('cloudsync.path_compatibility_checks', [[payload.path]]),
    ).pipe(
      switchMap((options) => this.api.call('cloudsync.create', [payload, options])),
      map(toCloudSyncTask),
    );
  }

  onProviderSaved(credential: CloudSyncCredential): void {
    this.existingCredential = credential;
    if (!credential) {
      return;
    }
    // What and When takes the credential itself, through `[credentialId]`.
    this.updateDescriptionValue();
    this.cdr.markForCheck();
  }

  onProviderLoading(loading: boolean): void {
    this.isProviderLoading$.next(loading);
  }

  onSubmit(): void {
    this.isLoading$.next(true);

    const payload = this.whatAndWhen().getPayload();

    this.createTask(payload).pipe(
      finalize(() => this.isLoading$.next(false)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        this.snackbarService.success(this.translate.instant('Task created'));
        this.closed.emit(true);

        this.cdr.markForCheck();
      },
      error: (error: unknown) => {
        this.errorHandler.showErrorModal(error);
      },
    });
  }

  private updateDescriptionValue(): void {
    const provider = this.existingCredential.provider.type;

    const whatAndWhen = this.whatAndWhen();
    if (!whatAndWhen) {
      return;
    }
    const sourcePath = whatAndWhen.form.path_source().value().join(', ');
    whatAndWhen.form.description().value.set(`${cloudSyncProviderNameMap.get(provider)} - ${sourcePath}`);
    this.cdr.markForCheck();
  }
}
