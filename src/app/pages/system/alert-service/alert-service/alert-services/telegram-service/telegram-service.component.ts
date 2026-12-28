import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { applyEach, form, required, validate } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnInputComponent,
} from '@truenas/ui-components';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { requiredList } from 'app/modules/forms/signal-forms/signal-validators';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

interface TelegramChatRow {
  /** Numbers as loaded, strings as typed into the input. */
  id: number | string;
  /** Numbers as loaded, strings as typed into the input. */
  thread_id: number | string | null;
}

interface TelegramServiceModel {
  bot_token: string;
  chats: TelegramChatRow[];
}

@Component({
  selector: 'ix-telegram-service',
  templateUrl: './telegram-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TnInputComponent,
    TranslateModule,
  ],
})
export class TelegramServiceComponent extends BaseAlertServiceForm<TelegramServiceModel> {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  protected readonly model = signal<TelegramServiceModel>({
    bot_token: '',
    chats: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.bot_token);
    requiredList(path.chats);
    applyEach(path.chats, (row) => {
      required(row.id);
      validate(row.id, ({ value }) => {
        const chatId = value();
        return /^-?\d+$/.test(String(chatId))
          ? null
          : { kind: 'numericChatId', message: this.translate.instant('Only numeric ids are allowed.') };
      });
      validate(row.thread_id, ({ value }) => {
        const threadId = value();
        if (threadId === null || threadId === undefined || threadId === '') {
          return null;
        }
        return /^-?\d+$/.test(String(threadId))
          ? null
          : { kind: 'numericThreadId', message: this.translate.instant('Only numeric ids are allowed.') };
      });
    });
  });

  override setValues(values: AlertServiceEdit['attributes']): void {
    const attributes = (values ?? {}) as {
      chats?: unknown;
      chat_ids?: unknown;
    } & Record<string, unknown>;
    const loadedChats = Array.isArray(attributes.chats) ? attributes.chats : null;
    const legacyChatIds = Array.isArray(attributes.chat_ids) ? attributes.chat_ids : [];
    const chats: TelegramChatRow[] = loadedChats
      ? loadedChats.map((chat) => {
          const row = (chat ?? {}) as { id?: number | string; thread_id?: number | string | null };
          return { id: row.id ?? '', thread_id: row.thread_id ?? null };
        })
      : legacyChatIds.map((id) => ({ id: id as number | string, thread_id: null }));

    super.setValues({ ...attributes, chats } as AlertServiceEdit['attributes']);
  }

  override getSubmitAttributes(): AlertServiceEdit['attributes'] {
    const values = this.model();
    return {
      bot_token: values.bot_token,
      chats: values.chats.map((chat) => ({
        id: Number(chat.id),
        thread_id: chat.thread_id === null || chat.thread_id === undefined || chat.thread_id === ''
          ? null
          : Number(chat.thread_id),
      })),
    };
  }

  protected addChat(): void {
    this.model.update((model) => ({
      ...model,
      chats: [...model.chats, { id: '', thread_id: null }],
    }));
  }

  protected removeChat(index: number): void {
    this.model.update((model) => ({
      ...model,
      chats: model.chats.filter((_, i) => i !== index),
    }));
  }
}
