import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { InputType, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface AzureProviderModel {
  account: string;
  key: string;
  endpoint: string;
}

@Component({
  selector: 'ix-azure-provider-form',
  templateUrl: './azure-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class AzureProviderFormComponent extends BaseProviderFormComponent<AzureProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<AzureProviderModel>({ account: '', key: '', endpoint: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.account);
    required(path.key);
  });
}
