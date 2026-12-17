import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { form, required, validate } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { TnChipInputComponent, TnFormFieldComponent, TnInputComponent } from '@truenas/ui-components';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface TelegramServiceModel {
  bot_token: string;
  /** Numbers as loaded, strings as typed into the chip input. */
  chat_ids: (number | string)[];
}

@Component({
  selector: 'ix-telegram-service',
  templateUrl: './telegram-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnChipInputComponent,
    TranslateModule,
  ],
})
export class TelegramServiceComponent extends BaseAlertServiceForm<TelegramServiceModel> {
  private translate = inject(TranslateService);

  protected readonly model = signal<TelegramServiceModel>({
    bot_token: '',
    chat_ids: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.bot_token);
    requiredList(path.chat_ids);
    validate(path.chat_ids, ({ value }) => {
      const allNumeric = value().every((chatId) => /^-?\d*$/.test(String(chatId)));
      return allNumeric
        ? null
        : { kind: 'numericChatIds', message: this.translate.instant('Only numeric ids are allowed.') };
    });
  });

  override getSubmitAttributes(): AlertServiceEdit['attributes'] {
    const values = this.model();
    return {
      ...values,
      chat_ids: values.chat_ids.map((chatId) => Number(chatId)),
    };
  }
}
