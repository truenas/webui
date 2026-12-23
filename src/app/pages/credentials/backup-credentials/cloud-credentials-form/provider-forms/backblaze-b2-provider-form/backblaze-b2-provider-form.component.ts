import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { InputType, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface BackblazeB2ProviderModel {
  account: string;
  key: string;
}

@Component({
  selector: 'ix-backblaze-b2-provider-form',
  templateUrl: './backblaze-b2-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class BackblazeB2ProviderFormComponent extends BaseProviderFormComponent<BackblazeB2ProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<BackblazeB2ProviderModel>({ account: '', key: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.account);
    required(path.key);
  });
}
