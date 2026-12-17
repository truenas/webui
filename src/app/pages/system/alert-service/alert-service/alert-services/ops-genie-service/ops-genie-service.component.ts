import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface OpsGenieServiceModel {
  api_key: string;
  api_url: string;
}

@Component({
  selector: 'ix-ops-genie-service',
  templateUrl: './ops-genie-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class OpsGenieServiceComponent extends BaseAlertServiceForm<OpsGenieServiceModel> {
  protected readonly model = signal<OpsGenieServiceModel>({
    api_key: '',
    api_url: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.api_key);
  });
}
