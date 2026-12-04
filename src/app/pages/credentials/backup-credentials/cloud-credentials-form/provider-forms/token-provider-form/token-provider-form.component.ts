import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { OauthProviderComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/oauth-provider/oauth-provider.component';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface TokenProviderModel {
  client_id: string;
  client_secret: string;
  token: string;
}

@Component({
  selector: 'ix-token-provider-form',
  templateUrl: './token-provider-form.component.html',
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
export class TokenProviderFormComponent extends BaseProviderFormComponent<TokenProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<TokenProviderModel>({ client_id: '', client_secret: '', token: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.token);
  });

  get hasOAuth(): boolean {
    return Boolean(this.provider.credentials_oauth);
  }

  get tooltip(): string {
    switch (this.provider.name) {
      case CloudSyncProviderName.Box:
        return helptext.box.token.tooltip;
      case CloudSyncProviderName.Dropbox:
        return helptext.dropbox.token.tooltip;
      case CloudSyncProviderName.Hubic:
        return helptext.hubic.token.tooltip;
      case CloudSyncProviderName.Yandex:
        return helptext.yandex.token.tooltip;
      default:
        return '';
    }
  }

  onOauthAuthenticated(attributes: Record<string, unknown>): void {
    this.setValues(attributes as SomeProviderAttributes);
  }

  /** The OAuth client fields are only on screen, and only sent, for a provider that has an OAuth login. */
  override getSubmitAttributes(): SomeProviderAttributes {
    const { client_id: clientId, client_secret: clientSecret, token } = this.model();
    return this.hasOAuth ? { client_id: clientId, client_secret: clientSecret, token } : { token };
  }
}
