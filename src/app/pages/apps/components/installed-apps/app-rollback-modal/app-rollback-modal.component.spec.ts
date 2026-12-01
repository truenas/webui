import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of, throwError } from 'rxjs';
import { mockJob, mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName } from 'app/enums/api.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { App } from 'app/interfaces/app.interface';
import { Job } from 'app/interfaces/job.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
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
      mockProvider(MatDialogRef),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          name: 'my-app',
        } as App,
      },
      mockAuth(),
      mockApi([
        mockJob('app.rollback'),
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
    const versionSelect = await loader.getHarness(IxSelectHarness);
    const options = await versionSelect.getOptionLabels();

    expect(options).toEqual(['0.9.8', '0.9.9']);
  });

  it('rolls back app when form is submitted', async () => {
    const form = await loader.getHarness(IxFormHarness);
    await form.fillForm({
      Version: '0.9.8',
      'Roll back snapshots': true,
    });

    const rollbackButton = await loader.getHarness(MatButtonHarness.with({ text: 'Roll Back' }));
    await rollbackButton.click();

    expect(spectator.inject(DialogService).jobDialog).toHaveBeenCalled();
    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
      'app.rollback',
      ['my-app', { app_version: '0.9.8', rollback_snapshot: true }],
    );
    expect(spectator.inject(MatDialogRef).close).toHaveBeenCalledWith(true);
  });

  it('shows the reason and stays open when the app library rejects the values', async () => {
    const dialog = spectator.inject(DialogService);
    const error = new FailedJobError({ method: 'app.rollback' } as Job);
    error.apiErrorDetails = {
      errname: ApiErrorName.Validation,
      reason: '[EINVAL] Invalid port [0]. Valid ports are between 1 and 65535',
    } as ApiErrorDetails;
    (dialog.jobDialog as jest.Mock).mockReturnValueOnce({ afterClosed: () => throwError(() => error) });

    const rollbackButton = await loader.getHarness(MatButtonHarness.with({ text: 'Roll Back' }));
    await rollbackButton.click();

    expect(dialog.warn).toHaveBeenCalledWith(
      'Cannot Roll Back App',
      'Invalid port [0]. Valid ports are between 1 and 65535',
    );
    expect(spectator.inject(ErrorHandlerService).showErrorModal).not.toHaveBeenCalled();
    expect(spectator.inject(MatDialogRef).close).not.toHaveBeenCalled();
  });
});
