import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { OauthProviderComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/oauth-provider/oauth-provider.component';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface PcloudProviderModel {
  client_id: string;
  client_secret: string;
  token: string;
  hostname: string;
}

@Component({
  selector: 'ix-pcloud-provider-form',
  templateUrl: './pcloud-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    OauthProviderComponent,
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class PcloudProviderFormComponent extends BaseProviderFormComponent<PcloudProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<PcloudProviderModel>({
    client_id: '',
    client_secret: '',
    token: '',
    hostname: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.token);
  });

  onOauthAuthenticated(attributes: Record<string, unknown>): void {
    this.setValues(attributes as SomeProviderAttributes);
  }

  /** Includes the OAuth client fields, and keeps `null`s: unlike the other providers, these never dropped them. */
  override getSubmitAttributes(): SomeProviderAttributes {
    return { ...activeValue(this.form) };
  }
}
