import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface MattermostServiceModel {
  url: string;
  username: string;
  channel: string;
  icon_url: string;
}

@Component({
  selector: 'ix-mattermost-service',
  templateUrl: './mattermost-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class MattermostServiceComponent extends BaseAlertServiceForm<MattermostServiceModel> {
  private formatter = inject(IxFormatterService);

  protected readonly model = signal<MattermostServiceModel>({
    url: '',
    username: '',
    channel: '',
    icon_url: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.url);
    required(path.username);
  });

  // tn-input has no `[parse]` equivalent, so the URL normalization previously
  // done by `formatter.stringAsUrlParsing` on the controls runs here at submit.
  // Only normalize non-empty values — an empty optional field must stay empty
  // rather than becoming a bare `http://` (matching the old per-control parse,
  // which only ran on values the user actually entered).
  override getSubmitAttributes(): AlertServiceEdit['attributes'] {
    const values = this.model();
    return {
      url: this.formatter.stringAsUrlParsing(values.url ?? ''),
      username: values.username ?? '',
      channel: values.channel ?? '',
      icon_url: values.icon_url ? this.formatter.stringAsUrlParsing(values.icon_url) : '',
    };
  }
}
