import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface GooglePhotosProviderModel {
  token: string;
  client_id: string;
  client_secret: string;
}

@Component({
  selector: 'ix-google-photos-provider-form',
  templateUrl: './google-photos-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class GooglePhotosProviderFormComponent extends BaseProviderFormComponent<GooglePhotosProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<GooglePhotosProviderModel>({ token: '', client_id: '', client_secret: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.token);
    required(path.client_id);
    required(path.client_secret);
  });

  readonly oauthTooltip = helptext.googlePhotosToken.oauth_tooltip;
  readonly tokenTooltip = helptext.googlePhotosToken.tooltip;

  override getSubmitAttributes(): SomeProviderAttributes {
    return { ...activeValue(this.form) };
  }
}
