import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { TnDialog } from '@truenas/ui-components';
import {
  catchError, EMPTY, filter, Observable, switchMap,
} from 'rxjs';
import { ApiErrorName } from 'app/enums/api.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { isFailedJobError } from 'app/helpers/api.helper';
import { helptextApps } from 'app/helptext/apps/apps';
import { AppUpdateDialogConfig } from 'app/interfaces/app-upgrade-dialog-config.interface';
import { App } from 'app/interfaces/app.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppUpdateDialog } from 'app/pages/apps/components/installed-apps/app-update-dialog/app-update-dialog.component';
import { ApplicationsService } from 'app/pages/apps/services/applications.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * Updates one app: the upgrade summary dialog, where the user picks the version, then `app.upgrade`
 * in a job dialog. Shared by the app's details card and the App Updates dashboard widget.
 */
@Injectable({ providedIn: 'root' })
export class AppUpgradeService {
  private api = inject(ApiService);
  private loader = inject(LoaderService);
  private errorHandler = inject(ErrorHandlerService);
  private appService = inject(ApplicationsService);
  private tnDialog = inject(TnDialog);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);

  /** Completes without emitting when the user cancels or the upgrade fails; failures are shown here. */
  upgrade(app: App): Observable<unknown> {
    return this.appService.getAppUpgradeSummary(app.name).pipe(
      this.loader.withLoader(),
      switchMap(
        (summary) => this.tnDialog.open(AppUpdateDialog, {
          width: '50vw',
          minWidth: '500px',
          maxWidth: '750px',
          data: {
            appInfo: app,
            upgradeSummary: summary,
          } as AppUpdateDialogConfig,
        }).closed,
      ),
      filter(Boolean),
      switchMap(
        (version: string) => this.dialogService.jobDialog(
          this.api.job('app.upgrade', [app.name, { app_version: version }]),
          { title: this.translate.instant(helptextApps.apps.upgrading) },
        ).afterClosed(),
      ),
      catchError((error: unknown) => {
        // A migration refusing the upgrade (ENOTSUP) or the app library rejecting the values (EINVAL)
        // fails with just the reason. Any other exception that escapes the job is reported as EINVAL too,
        // so only a CallError counts.
        const apiError = isFailedJobError(error) && error.job.exc_info?.type === JobExceptionType.CallError
          ? error.apiErrorDetails
          : undefined;
        if (apiError?.errname === ApiErrorName.NotSupported || apiError?.errname === ApiErrorName.Validation) {
          this.dialogService.warn(
            this.translate.instant('Cannot Upgrade App'),
            apiError.reason.replace(`[${apiError.errname}] `, ''),
          );
        } else {
          this.errorHandler.showErrorModal(error);
        }
        return EMPTY;
      }),
    );
  }
}
