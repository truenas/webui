import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { InputType, TnFormSectionComponent, TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';

interface MegaProviderModel {
  user: string;
  pass: string;
}

@Component({
  selector: 'ix-mega-provider-form',
  templateUrl: './mega-provider-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TranslateModule,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
  ],
})
export class MegaProviderFormComponent extends BaseProviderFormComponent<MegaProviderModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<MegaProviderModel>({ user: '', pass: '' });

  protected readonly form = form(this.model, (path) => {
    required(path.user);
    required(path.pass);
  });
}
