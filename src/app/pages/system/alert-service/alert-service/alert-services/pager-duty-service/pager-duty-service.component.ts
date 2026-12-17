import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface PagerDutyServiceModel {
  service_key: string;
  client_name: string;
}

@Component({
  selector: 'ix-pager-duty-service',
  templateUrl: './pager-duty-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class PagerDutyServiceComponent extends BaseAlertServiceForm<PagerDutyServiceModel> {
  protected readonly model = signal<PagerDutyServiceModel>({
    service_key: '',
    client_name: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.service_key);
    required(path.client_name);
  });
}
