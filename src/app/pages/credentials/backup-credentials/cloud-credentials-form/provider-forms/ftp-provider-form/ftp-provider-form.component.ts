import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { InputType, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface FtpProviderModel {
  host: string;
  port: number | null;
  user: string;
  pass: string;
}

@Component({
  selector: 'ix-ftp-provider-form',
  templateUrl: './ftp-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class FtpProviderFormComponent extends BaseProviderFormComponent<FtpProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<FtpProviderModel>({
    host: '', port: null, user: '', pass: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.host);
    required(path.user);
  });
}
