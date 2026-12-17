import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import { TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { IxFormatterService } from 'app/modules/forms/ix-forms/services/ix-formatter.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import {
  BaseAlertServiceForm,
} from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface SlackServiceModel {
  url: string;
}

@Component({
  selector: 'ix-slack-service',
  templateUrl: './slack-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class SlackServiceComponent extends BaseAlertServiceForm<SlackServiceModel> {
  private formatter = inject(IxFormatterService);

  protected readonly model = signal<SlackServiceModel>({
    url: '',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.url);
  });

  // tn-input has no `[parse]` equivalent, so the URL normalization previously
  // done by `formatter.stringAsUrlParsing` on the control runs here at submit.
  override getSubmitAttributes(): AlertServiceEdit['attributes'] {
    return {
      url: this.formatter.stringAsUrlParsing(this.model().url ?? ''),
    };
  }
}
