import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormFieldHarness, TnFormListHarness } from '@truenas/ui-components';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  TelegramServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/telegram-service/telegram-service.component';

describe('TelegramServiceComponent', () => {
  let spectator: Spectator<TelegramServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: TelegramServiceComponent,
    providers: [
      provideTnFormFieldErrors(),
    ],
  });

  const labels: Record<string, string> = {
    bot_token: 'Bot API Token',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  const getChatList = (): Promise<TnFormListHarness> => loader.getHarness(
    TnFormListHarness.with({ label: 'Chats' }),
  );

  const getChatInput = async (label: 'Chat ID' | 'Thread ID', index: number): Promise<TnFormControlHarness> => {
    const inputs = await loader.getAllHarnesses(TnFormControlHarness.with({ label }));
    return inputs[index];
  };

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('renders a form with alert service values', async () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chats: [
        { id: 1111, thread_id: null },
        { id: 2222, thread_id: 42 },
      ],
    });

    expect(await (await getInput('bot_token')).getValue()).toBe('token1');
    expect(await (await getChatList()).getItemCount()).toBe(2);
    expect(await (await getChatInput('Chat ID', 0)).getValue()).toBe('1111');
    expect(await (await getChatInput('Thread ID', 1)).getValue()).toBe('42');
  });

  it('loads legacy chat_ids as chat rows and submits chats', async () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chat_ids: [1111, 2222],
    });

    const list = await getChatList();
    expect(await list.getItemCount()).toBe(2);
    expect(await (await getChatInput('Chat ID', 0)).getValue()).toBe('1111');
    expect(await (await getChatInput('Chat ID', 1)).getValue()).toBe('2222');
    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token1',
      chats: [
        { id: 1111, thread_id: null },
        { id: 2222, thread_id: null },
      ],
    });
  });

  it('takes frozen attributes, as they come from the store', async () => {
    spectator.component.setValues(Object.freeze({
      bot_token: 'token1',
      chat_ids: Object.freeze([1111]) as number[],
    }));

    const list = await getChatList();
    await list.add();
    await (await getChatInput('Chat ID', 1)).setValue('2222');

    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token1',
      chats: [
        { id: 1111, thread_id: null },
        { id: 2222, thread_id: null },
      ],
    });
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('bot_token')).setValue('token2');
    const list = await getChatList();
    await list.add();
    await list.add();

    await (await getChatInput('Chat ID', 0)).setValue('1111');
    await (await getChatInput('Thread ID', 0)).setValue('42');
    await (await getChatInput('Chat ID', 1)).setValue('2222');

    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token2',
      chats: [
        { id: 1111, thread_id: 42 },
        { id: 2222, thread_id: null },
      ],
    });
  });

  it('removes a chat row', async () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chats: [
        { id: 1111, thread_id: 42 },
        { id: 2222, thread_id: null },
      ],
    });

    const list = await getChatList();
    const [first] = await list.getItems();
    await first.remove();

    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token1',
      chats: [{ id: 2222, thread_id: null }],
    });
  });

  it('requires at least one chat', () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chats: [],
    });

    expect(spectator.component.isValid()).toBe(false);
  });

  it('rejects a non-numeric chat ID', () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chats: [{ id: 'borked', thread_id: null }],
    });

    expect(spectator.component.isValid()).toBe(false);
  });

  it('allows minus sign in front of Chat IDs', async () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chats: [{ id: -12345, thread_id: null }],
    });

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Chat ID' }));
    expect(await field.hasError()).toBe(false);
  });
});
