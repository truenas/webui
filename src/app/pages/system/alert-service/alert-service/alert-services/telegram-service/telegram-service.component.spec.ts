import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnChipInputHarness, TnFormFieldHarness } from '@truenas/ui-components';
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
    message_thread_id: 'Message Thread ID',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  const getChips = (): Promise<TnChipInputHarness> => loader.getHarness(TnChipInputHarness);

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('renders a form with alert service values', async () => {
    spectator.component.setValues({
      bot_token: 'token1',
      chat_ids: [1111, 2222],
      message_thread_id: 42,
    });

    expect(await (await getInput('bot_token')).getValue()).toBe('token1');
    expect(await (await getChips()).getChips()).toEqual(['1111', '2222']);
    expect(await (await getInput('message_thread_id')).getValue()).toBe('42');
  });

  it('takes frozen attributes, as they come from the store', async () => {
    spectator.component.setValues(Object.freeze({
      bot_token: 'token1',
      chat_ids: Object.freeze([1111]) as number[],
    }));

    await (await getChips()).addChip('2222');

    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token1',
      chat_ids: [1111, 2222],
      message_thread_id: null,
    });
  });

  it('returns alert service form values when getSubmitAttributes is called', async () => {
    await (await getInput('bot_token')).setValue('token2');

    const chips = await getChips();
    await chips.addChip('2222');
    await chips.addChip('3333');

    const submittedValues = spectator.component.getSubmitAttributes();
    expect(submittedValues).toEqual({
      bot_token: 'token2',
      chat_ids: [2222, 3333],
      message_thread_id: null,
    });
  });

  it('returns message thread ID when it is set for a single chat ID', async () => {
    await (await getInput('bot_token')).setValue('token2');
    await (await getChips()).addChip('1111');
    await (await getInput('message_thread_id')).setValue('42');

    expect(spectator.component.getSubmitAttributes()).toEqual({
      bot_token: 'token2',
      chat_ids: [1111],
      message_thread_id: 42,
    });
  });

  it('shows a validation error when message thread ID is used with multiple chat IDs', async () => {
    const chips = await getChips();
    await chips.addChip('1111');
    await chips.addChip('2222');
    await (await getInput('message_thread_id')).setValue('42');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Message Thread ID' }));
    expect(await field.getErrorMessage()).toBe('Message thread ID can only be used with a single chat ID.');
  });

  it('allows message thread ID with a single chat ID', async () => {
    await (await getChips()).addChip('1111');
    await (await getInput('message_thread_id')).setValue('42');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Message Thread ID' }));
    expect(await field.hasError()).toBe(false);
  });

  it('shows a validation error when a second chat ID is added after setting message thread ID', async () => {
    const chips = await getChips();
    await chips.addChip('1111');
    await (await getInput('message_thread_id')).setValue('42');
    await chips.addChip('2222');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Message Thread ID' }));
    expect(await field.getErrorMessage()).toBe('Message thread ID can only be used with a single chat ID.');
  });

  it('shows a validation error when a non-numeric value is entered in List of chat IDs', async () => {
    await (await getChips()).addChip('borked');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'List of chat IDs' }));
    expect(await field.getErrorMessage()).toBe('Only numeric ids are allowed.');
  });

  it('allows minus sign in front of Chat IDs', async () => {
    await (await getChips()).addChip('-12345');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'List of chat IDs' }));
    expect(await field.hasError()).toBe(false);
  });
});
