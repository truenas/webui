import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnDialogShellComponent, TnFormFieldComponent, TnSelectComponent,
} from '@truenas/ui-components';
import {
  catchError, EMPTY, Observable, of, tap,
} from 'rxjs';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { ApiErrorName } from 'app/enums/api.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { Role } from 'app/enums/role.enum';
import { isFailedJobError } from 'app/helpers/api.helper';
import { helptextApps } from 'app/helptext/apps/apps';
import { App, AppRollbackParams } from 'app/interfaces/app.interface';
import { Option } from 'app/interfaces/option.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FormActionsComponent } from 'app/modules/forms/ix-forms/components/form-actions/form-actions.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

@Component({
  selector: 'ix-app-rollback-modal',
  templateUrl: './app-rollback-modal.component.html',
  styleUrls: ['./app-rollback-modal.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    TnDialogShellComponent,
    ReactiveFormsModule,
    TnCheckboxComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    TranslateModule,
    FormActionsComponent,
    TnButtonComponent,
    RequiresRolesDirective,
  ],
})
export class AppRollbackModalComponent {
  protected dialogRef = inject<DialogRef<unknown, AppRollbackModalComponent>>(DialogRef);
  private api = inject(ApiService);
  private dialogService = inject(DialogService);
  private formBuilder = inject(FormBuilder);
  private errorHandler = inject(ErrorHandlerService);
  private translate = inject(TranslateService);
  private app = inject<App>(DIALOG_DATA);
  private destroyRef = inject(DestroyRef);

  form = this.formBuilder.group({
    app_version: ['', Validators.required],
    rollback_snapshot: [false],
  });

  versionOptions$: Observable<Option[]>;

  readonly helptext = helptextApps.apps.rollbackDialog.version.tooltip;
  protected readonly requiredRoles = [Role.AppsWrite];

  constructor() {
    this.setVersionOptions();
  }

  onRollback(): void {
    const rollbackParams = [this.app.name, this.form.value] as Required<AppRollbackParams>;

    this.dialogService.jobDialog(
      this.api.job('app.rollback', rollbackParams),
      { title: this.translate.instant(helptextApps.apps.rollbackDialog.job) },
    )
      .afterClosed()
      .pipe(
        catchError((error: unknown) => {
          // The app library rejecting the values fails with just the reason. Any other exception that
          // escapes the job is reported as EINVAL too, so only a CallError counts.
          if (
            isFailedJobError(error)
            && error.apiErrorDetails?.errname === ApiErrorName.Validation
            && error.job.exc_info?.type === JobExceptionType.CallError
          ) {
            this.dialogService.warn(
              this.translate.instant('Cannot Roll Back App'),
              error.apiErrorDetails.reason.replace('[EINVAL] ', ''),
            );
          } else {
            this.errorHandler.showErrorModal(error);
          }
          return EMPTY;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.dialogRef.close(true));
  }

  private setVersionOptions(): void {
    this.api.call('app.rollback_versions', [this.app.name]).pipe(
      tap((versions) => {
        const options = versions.map((version) => ({
          label: version,
          value: version,
        }));
        this.versionOptions$ = of(options);
        if (options.length) {
          this.selectFirstVersion(options[0]);
        }
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  private selectFirstVersion(firstOption: Option): void {
    this.form.patchValue({
      app_version: String(firstOption.value),
    });
  }
}
