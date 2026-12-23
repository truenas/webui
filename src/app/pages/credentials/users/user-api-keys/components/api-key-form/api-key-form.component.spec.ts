import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnAutocompleteHarness, TnCheckboxHarness, TnDateInputHarness, TnDialog, TnFormFieldHarness, TnInputHarness,
} from '@truenas/ui-components';
import { addDays, parseISO, startOfToday } from 'date-fns';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiKey } from 'app/interfaces/api-key.interface';
import { User } from 'app/interfaces/user.interface';
import {
  DialogService,
} from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ApiKeyFormComponent } from 'app/pages/credentials/users/user-api-keys/components/api-key-form/api-key-form.component';
import { KeyCreatedDialog } from 'app/pages/credentials/users/user-api-keys/components/key-created-dialog/key-created-dialog.component';
import { DirectoryQueryOptions, UserDirectoryService } from 'app/services/user-directory.service';

describe('ApiKeyFormComponent', () => {
  let spectator: Spectator<ApiKeyFormComponent>;
  let loader: HarnessLoader;

  const editingKey = {
    id: 1,
    name: 'existing key',
    username: 'root',
    expires_at: { $date: parseISO('2024-11-22T00:00:00Z').getTime() },
  } as ApiKey;

  const createComponent = createComponentFactory({
    component: ApiKeyFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockAuth(),
      mockApi([
        mockQuery('user.query', [
          { id: 1, uid: 1000, username: 'root' },
          { id: 2, uid: 1001, username: 'operator' },
        ] as WebUiQueryEntity<'user.query'>[]),
        mockQuery('api_key.query', []),
        mockCall('api_key.create', { key: 'generated-key' } as unknown as CallResponse<WebUiApiDirectory, 'api_key.create'>),
        mockCall('api_key.update', {} as unknown as CallResponse<WebUiApiDirectory, 'api_key.update'>),
      ]),
      mockProvider(DialogRef),
      mockProvider(DialogService),
      mockProvider(FormSidePanelService, {
        open: jest.fn(() => SlideInResult.cancel<User>()),
      }),
      mockProvider(LocaleService, {
        timezone: 'UTC',
        getDateFromString: (date: string) => parseISO(date),
      }),
    ],
  });

  // The username `tn-autocomplete` commits on selection and `tn-date-input` formatting is
  // locale/timezone dependent; read both from the form model instead of the rendered controls.
  type ApiKeyFieldTree = FieldTree<{ username: string; expires_at: Date | null }>;

  function formTree(): ApiKeyFieldTree {
    return (spectator.component as unknown as { form: ApiKeyFieldTree }).form;
  }

  function rawForm(): { username: string; expires_at: Date | null } {
    return formTree()().value();
  }

  async function setupTest(
    inputs: Partial<{ editingKey: ApiKey; presetUsername: string }> = {},
  ): Promise<void> {
    spectator = createComponent({ props: inputs });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    jest.spyOn(spectator.inject(TnDialog), 'open').mockImplementation();
    await spectator.fixture.whenStable();
  }

  it('creates a new API key and shows it when opened with no data', async () => {
    await setupTest();
    const closedSpy = jest.spyOn(spectator.component.closed, 'emit');

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    await nameInput.setValue('My key');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('api_key.create', [{
      name: 'My key',
      username: 'root',
      expires_at: null,
    }]);
    expect(closedSpy).toHaveBeenCalledWith(true);
    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(KeyCreatedDialog, {
      data: 'generated-key',
    });
  });

  it('shows values for the existing key when opened for edit', async () => {
    await setupTest({ editingKey });

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    const nonExpiring = await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }));

    expect(await nameInput.getValue()).toBe('existing key');
    expect(await nonExpiring.isChecked()).toBe(false);
    expect(rawForm().username).toBe('root');
    expect(rawForm().expires_at?.getTime()).toBe(editingKey.expires_at?.$date);
  });

  it('edits key name when opened with existing api key', async () => {
    await setupTest({ editingKey });
    const closedSpy = jest.spyOn(spectator.component.closed, 'emit');

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    await nameInput.setValue('My key');
    const nonExpiring = await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }));
    await nonExpiring.check();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('api_key.update', [1, {
      name: 'My key',
      reset: false,
      expires_at: null,
    }]);
    expect(closedSpy).toHaveBeenCalledWith(true);
    expect(spectator.inject(TnDialog).open).not.toHaveBeenCalledWith(KeyCreatedDialog, {
      data: 'generated-key',
    });
  });

  it('disables username on edit', async () => {
    await setupTest({ editingKey });

    expect(formTree().username().disabled()).toBe(true);
  });

  it('allows existing api key to be reset and shows newly generated key', async () => {
    await setupTest({ editingKey });
    const closedSpy = jest.spyOn(spectator.component.closed, 'emit');
    spectator.inject(MockApiService).mockCall(
      'api_key.update',
      { key: 'generated-key' } as unknown as CallResponse<WebUiApiDirectory, 'api_key.update'>,
    );

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    await nameInput.setValue('My key');
    const nonExpiring = await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }));
    await nonExpiring.uncheck();
    // `tn-date-input` round-trips through a date-only display, so set/expect the same local-midnight
    // Date (timezone-independent) rather than a fixed UTC instant.
    const expiresOnDate = addDays(startOfToday(), 30);
    const expiresOn = await loader.getHarness(TnDateInputHarness);
    await expiresOn.setValue(expiresOnDate);
    const reset = await loader.getHarness(TnCheckboxHarness.with({ label: 'Reset' }));
    await reset.check();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('api_key.update', [1, {
      name: 'My key',
      reset: true,
      expires_at: {
        $date: expiresOnDate.getTime(),
      },
    }]);
    expect(closedSpy).toHaveBeenCalledWith(true);
    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(KeyCreatedDialog, {
      data: 'generated-key',
    });
  });

  it('refuses a past expiry date on the field instead of sending it', async () => {
    await setupTest();

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    await nameInput.setValue('My key');
    const nonExpiring = await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }));
    await nonExpiring.uncheck();
    const expiresOn = await loader.getHarness(TnDateInputHarness);
    await expiresOn.setValue(addDays(startOfToday(), -5));

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Expires On' }));
    expect(await field.getErrorMessage()).toBe('Pick a date after today.');
    expect(spectator.component.canSubmit()).toBe(false);

    await expiresOn.setValue(addDays(startOfToday(), 1));
    expect(await field.getErrorMessage()).toBeNull();
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('refuses the name of an existing key when adding one', async () => {
    spectator = createComponent({ detectChanges: false });
    spectator.inject(MockApiService).mockQuery('api_key.query', [{ name: 'taken' }] as WebUiQueryEntity<'api_key.query'>[]);
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();

    const nameInput = await loader.getHarness(TnInputHarness.with({ name: 'name' }));
    await nameInput.setValue('taken');

    const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }));
    expect(await field.getErrorMessage()).toBe('The name "taken" is already in use.');
    expect(spectator.component.canSubmit()).toBe(false);
  });

  describe('username field query', () => {
    function queryUsers(search: string): void {
      const options = (spectator.component as unknown as { userDirectoryOptions: DirectoryQueryOptions })
        .userDirectoryOptions;

      spectator.inject(UserDirectoryService).queryUsers(search, 0, options).subscribe();
    }

    it('offers directory service users alongside privileged local users, one constrained page at a time', async () => {
      await setupTest();

      queryUsers('');

      expect(spectator.inject(ApiService).query).toHaveBeenCalledWith('user.query', [['OR', [[['roles', '!=', []]], [['local', '=', false]]]]], {
        select: ['username', 'id', 'uid', 'local'],
        order_by: ['username'],
        offset: 0,
        limit: 50,
      });
    });

    it('narrows the query by the typed username instead of listing everyone', async () => {
      await setupTest();

      queryUsers('AD01\\jsmith');

      expect(spectator.inject(ApiService).query).toHaveBeenCalledWith(
        'user.query',
        [
          ['username', '~', '(?i).*AD01\\\\jsmith'],
          ['OR', [[['roles', '!=', []]], [['local', '=', false]]]],
        ],
        expect.objectContaining({ offset: 0, limit: 50 }),
      );
    });
  });

  describe('username field on new api key', () => {
    it('sets current username when no username is provided', async () => {
      await setupTest();

      expect(rawForm().username).toBe('root');
    });

    it('sets username from the presetUsername input when provided', async () => {
      await setupTest({ presetUsername: 'testuser' });

      expect(rawForm().username).toBe('testuser');
    });

    it('offers the privileged users (plus Add New) and commits the picked one', async () => {
      await setupTest();

      const username = await loader.getHarness(TnAutocompleteHarness);
      await username.open();

      expect(await username.getOptions()).toEqual(['Add New', 'root', 'operator']);

      await username.selectOption('operator');

      expect(rawForm().username).toBe('operator');
    });

    it('keeps the selected username listed when the fetched page does not contain it', async () => {
      await setupTest({ presetUsername: 'testuser' });

      const username = await loader.getHarness(TnAutocompleteHarness);
      await username.open();

      expect(await username.getOptions()).toEqual(['Add New', 'root', 'operator', 'testuser']);
    });

    it('selects the user created through Add New', async () => {
      await setupTest();
      spectator.inject(FormSidePanelService).open = jest.fn(
        () => SlideInResult.success({ username: 'newuser' } as User),
      );

      const username = await loader.getHarness(TnAutocompleteHarness);
      await username.focus();
      await username.selectOption('Add New');

      expect(rawForm().username).toBe('newuser');
    });

    it('restores the previous username when Add New is cancelled', async () => {
      await setupTest();

      const username = await loader.getHarness(TnAutocompleteHarness);
      await username.focus();
      await username.selectOption('Add New');

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalled();
      expect(rawForm().username).toBe('root');
    });
  });
});
