import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnFileInputComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface GoogleCloudProviderModel {
  service_account_credentials: string;
  upload_credentials: File | null;
}

@Component({
  selector: 'ix-google-cloud-provider-form',
  templateUrl: './google-cloud-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnFileInputComponent,
    TnInputComponent,
    TnTestIdDirective,
  ],
})
export class GoogleCloudProviderFormComponent extends BaseProviderFormComponent<GoogleCloudProviderModel> {
  protected readonly model = signal<GoogleCloudProviderModel>({
    service_account_credentials: '',
    upload_credentials: null,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.service_account_credentials);
  });

  // Picking files quickly can finish reading them out of order; only the last pick may fill the preview.
  private lastPickedFile: File | null = null;

  /** `tn-file-input` is single-file here, so it hands over one `File` (or null), never a list. */
  protected onFileSelected(selection: File | File[] | null): void {
    const file = Array.isArray(selection) ? selection[0] ?? null : selection;
    this.lastPickedFile = file;
    if (!file) {
      this.setCredentials('');
      return;
    }
    file.text().then((credentials) => {
      if (this.lastPickedFile === file) {
        this.setCredentials(credentials);
      }
    }, () => {});
  }

  override getSubmitAttributes(): SomeProviderAttributes {
    return {
      service_account_credentials: this.model().service_account_credentials,
    };
  }

  private setCredentials(credentials: string): void {
    this.model.update((model) => ({ ...model, service_account_credentials: credentials }));
  }
}
