import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent, TnCheckboxComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface S3ProviderModel {
  access_key_id: string;
  secret_access_key: string;
  max_upload_parts: number | null;
  endpoint: string;
  region: string;
  skip_region: boolean;
  signatures_v2: boolean;
  sign_accept_encoding: boolean;
}

@Component({
  selector: 'ix-s3-provider-form',
  styleUrls: ['./s3-provider-form.component.scss'],
  templateUrl: './s3-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnTestIdDirective,
    DetailsTableComponent,
    DetailsItemComponent,
    EditableComponent,
  ],
})
export class S3ProviderFormComponent extends BaseProviderFormComponent<S3ProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<S3ProviderModel>({
    access_key_id: '',
    secret_access_key: '',
    max_upload_parts: null,
    endpoint: '',
    region: '',
    skip_region: false,
    signatures_v2: false,
    sign_accept_encoding: true,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.access_key_id);
    required(path.secret_access_key);
  });
}
