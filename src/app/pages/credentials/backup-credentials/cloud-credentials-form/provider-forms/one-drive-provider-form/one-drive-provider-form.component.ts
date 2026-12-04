import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, DestroyRef, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { OneDriveType } from 'app/enums/cloudsync-provider.enum';
import {
  CloudSyncOneDriveDrive, SomeProviderAttributes,
} from 'app/interfaces/cloudsync-credential.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { OauthProviderComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/oauth-provider/oauth-provider.component';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

interface OneDriveProviderModel {
  client_id: string;
  client_secret: string;
  token: string;
  drives: string;
  // Typed as the wire literal so a drive read from the API can be patched in.
  drive_type: `${OneDriveType}`;
  drive_id: string;
}

@Component({
  selector: 'ix-one-drive-provider-form',
  templateUrl: './one-drive-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslateModule,
    signalFormImports,
    AsyncPipe,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    OauthProviderComponent,
  ],
})
export class OneDriveProviderFormComponent extends BaseProviderFormComponent<OneDriveProviderModel> {
  protected readonly InputType = InputType;

  private errorHandler = inject(ErrorHandlerService);
  private api = inject(ApiService);
  private cdr = inject(ChangeDetectorRef);
  private destroyRef = inject(DestroyRef);

  protected readonly model = signal<OneDriveProviderModel>({
    client_id: '',
    client_secret: '',
    token: '',
    drives: '',
    drive_type: OneDriveType.Personal,
    drive_id: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.token);
    required(path.drive_id);
  });

  readonly driveTypes$ = of([
    {
      label: 'PERSONAL',
      value: OneDriveType.Personal,
    },
    {
      label: 'BUSINESS',
      value: OneDriveType.Business,
    },
    {
      label: 'DOCUMENT_LIBRARY',
      value: OneDriveType.DocumentLibrary,
    },
  ]);

  drives$ = of<Option[]>([]);

  private drives: CloudSyncOneDriveDrive[] = [];

  onOauthAuthenticated(attributes: Record<string, unknown>): void {
    this.setValues(attributes as SomeProviderAttributes);
    this.loadDrives();
  }

  /** `drives` only picks a drive to fill in the type and id from; it is not sent. */
  override getSubmitAttributes(): SomeProviderAttributes {
    const { drives, ...oneDriveValues } = activeValue(this.form);
    return oneDriveValues;
  }

  protected onDriveSelected(driveId: unknown): void {
    const selectedDrive = this.drives.find((drive) => drive.drive_id === driveId);
    if (!selectedDrive) {
      return;
    }

    this.model.update((model) => ({
      ...model,
      drive_type: selectedDrive.drive_type,
      drive_id: selectedDrive.drive_id,
    }));
  }

  private loadDrives(): void {
    // This triggers loading indicator on the select.
    this.drives$ = of();

    const { client_id: clientId, client_secret: clientSecret, token } = this.model();
    this.api.call('cloudsync.onedrive_list_drives', [{
      client_id: clientId,
      client_secret: clientSecret,
      token,
    }])
      .pipe(
        this.errorHandler.withErrorHandler(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((drives) => {
        this.drives = drives;
        this.drives$ = of(
          drives.map((drive) => {
            let label = [
              drive.name,
              drive.description,
            ].filter(Boolean).join(' - ');

            if (!label) {
              label = `${drive.drive_type} - ${drive.drive_id}`;
            }

            return { label, value: drive.drive_id };
          }),
        );

        this.cdr.detectChanges();
      });
  }
}
