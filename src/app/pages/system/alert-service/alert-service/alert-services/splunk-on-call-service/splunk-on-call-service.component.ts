import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface SplunkOnCallServiceModel {
  api_key: string;
  routing_key: string;
}

@Component({
  selector: 'ix-splunk-on-call-service',
  templateUrl: './splunk-on-call-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class SplunkOnCallServiceComponent extends BaseAlertServiceForm<SplunkOnCallServiceModel> {
  protected readonly model = signal<SplunkOnCallServiceModel>({
    api_key: '',
    routing_key: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.api_key);
    required(path.routing_key);
  });
}
