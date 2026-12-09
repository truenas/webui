import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnFormSectionComponent, TnFormFieldComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface StorjProviderModel {
  access_key_id: string;
  secret_access_key: string;
  endpoint: string;
}

@Component({
  selector: 'ix-storj-provider-form',
  templateUrl: './storj-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnTestIdDirective,
    DetailsTableComponent,
    DetailsItemComponent,
    EditableComponent,
  ],
})
export class StorjProviderFormComponent extends BaseProviderFormComponent<StorjProviderModel> {
  protected readonly model = signal<StorjProviderModel>({
    access_key_id: '',
    secret_access_key: '',
    endpoint: 'https://gateway.storjshare.io',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.access_key_id);
    required(path.secret_access_key);
  });
}
