import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface EmailServiceModel {
  email: string;
}

@Component({
  selector: 'ix-email-service',
  templateUrl: './email-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class EmailServiceComponent extends BaseAlertServiceForm<EmailServiceModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<EmailServiceModel>({
    email: '',
  });

  protected readonly form = form(this.model);
}
