import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName } from 'app/enums/api.enum';
import { JobState } from 'app/enums/job-state.enum';
import { JobExceptionType } from 'app/enums/response-error-type.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { App } from 'app/interfaces/app.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { AppRollbackModalComponent } from 'app/pages/apps/components/installed-apps/app-rollback-modal/app-rollback-modal.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FailedJobError } from 'app/services/errors/error.classes';

describe('AppRollbackModalComponent', () => {
  let spectator: Spectator<AppRollbackModalComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: AppRollbackModalComponent,
    imports: [
      ReactiveFormsModule,
    ],
    providers: [
      mockProvider(DialogRef),
      {
        provide: DIALOG_DATA,
        useValue: {
          name: 'my-app',
        } as App,
      },
      mockAuth(),
      mockApi([
        mockJob('app.rollback', { state: JobState.Success }),
        mockCall('app.rollback_versions', ['0.9.8', '0.9.9']),
      ]),
      mockProvider(DialogService, {
        jobDialog: jest.fn(() => ({
          afterClosed: () => of(null),
        })),
        warn: jest.fn(() => of(true)),
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows a list of previous versions for an installed app to roll back to', async () => {
    const versionSelect = await loader.getHarness(TnSelectHarness);
    const options = await versionSelect.getOptions();

    expect(options).toEqual(['0.9.8', '0.9.9']);
  });

  it('rolls back app when form is submitted', async () => {
    const versionSelect = await loader.getHarness(TnSelectHarness);
    await versionSelect.selectOption('0.9.8');

    const snapshotCheckbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Roll back snapshots' }));
    await snapshotCheckbox.check();

    const rollbackButton = await loader.getHarness(TnButtonHarness.with({ label: 'Roll Back' }));
    await rollbackButton.click();

    expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
      'app.rollback',
      ['my-app', { app_version: '0.9.8', rollback_snapshot: true }],
    );
    expect(spectator.inject(DialogRef).close).toHaveBeenCalledWith(true);
  });

  it('shows the reason and stays open when the app library rejects the values', async () => {
    const dialog = spectator.inject(DialogService);
    const error = new FailedJobError({
      method: 'app.rollback',
      exc_info: { type: JobExceptionType.CallError },
    } as Job);
    error.apiErrorDetails = {
      errname: ApiErrorName.Validation,
      reason: '[EINVAL] Invalid port [0]. Valid ports are between 1 and 65535',
    } as ApiErrorDetails;
    (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });

    const rollbackButton = await loader.getHarness(TnButtonHarness.with({ label: 'Roll Back' }));
    await rollbackButton.click();

    expect(dialog.warn).toHaveBeenCalledWith(
      'Cannot Roll Back App',
      'Invalid port [0]. Valid ports are between 1 and 65535',
    );
    expect(spectator.inject(ErrorHandlerService).showErrorModal).not.toHaveBeenCalled();
    expect(spectator.inject(DialogRef).close).not.toHaveBeenCalled();
  });

  it('shows the error modal for an unexpected exception, which is reported as EINVAL as well', async () => {
    const dialog = spectator.inject(DialogService);
    const error = new FailedJobError({
      method: 'app.rollback',
      exc_info: { type: 'KeyError' as JobExceptionType },
    } as Job);
    error.apiErrorDetails = { errname: ApiErrorName.Validation, reason: '\'release_name\'' } as ApiErrorDetails;
    (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });

    const rollbackButton = await loader.getHarness(TnButtonHarness.with({ label: 'Roll Back' }));
    await rollbackButton.click();

    expect(dialog.warn).not.toHaveBeenCalled();
    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalledWith(error);
  });
});
