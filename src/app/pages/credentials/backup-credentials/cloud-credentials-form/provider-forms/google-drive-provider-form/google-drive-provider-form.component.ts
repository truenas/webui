import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormSectionComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { OauthProviderComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/oauth-provider/oauth-provider.component';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface GoogleDriveProviderModel {
  client_id: string;
  client_secret: string;
  token: string;
  team_drive: string;
}

@Component({
  selector: 'ix-google-drive-provider-form',
  templateUrl: './google-drive-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormSectionComponent,
    TnInputComponent,
    TnTestIdDirective,
    DetailsTableComponent,
    DetailsItemComponent,
    EditableComponent,
    TranslateModule,
    OauthProviderComponent,
  ],
})
export class GoogleDriveProviderFormComponent extends BaseProviderFormComponent<GoogleDriveProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<GoogleDriveProviderModel>({
    client_id: '',
    client_secret: '',
    token: '',
    team_drive: '',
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
