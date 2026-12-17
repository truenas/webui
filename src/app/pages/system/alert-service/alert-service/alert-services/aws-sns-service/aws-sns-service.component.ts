import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnInputComponent,
} from '@truenas/ui-components';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface AwsSnsServiceModel {
  region: string;
  topic_arn: string;
  aws_access_key_id: string;
  aws_secret_access_key: string;
}

@Component({
  selector: 'ix-aws-sns-service',
  templateUrl: './aws-sns-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class AwsSnsServiceComponent extends BaseAlertServiceForm<AwsSnsServiceModel> {
  protected readonly InputType = InputType;

  protected readonly model = signal<AwsSnsServiceModel>({
    region: '',
    topic_arn: '',
    aws_access_key_id: '',
    aws_secret_access_key: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.region);
    required(path.topic_arn);
    required(path.aws_access_key_id);
    required(path.aws_secret_access_key);
  });
}
