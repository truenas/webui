import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface InfluxDbServiceModel {
  host: string;
  username: string;
  password: string;
  database: string;
  series_name: string;
}

@Component({
  selector: 'ix-influx-db-service',
  templateUrl: './influx-db-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class InfluxDbServiceComponent extends BaseAlertServiceForm<InfluxDbServiceModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<InfluxDbServiceModel>({
    host: '',
    username: '',
    password: '',
    database: '',
    series_name: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.host);
    required(path.username);
    required(path.password);
    required(path.database);
    required(path.series_name);
  });
}
