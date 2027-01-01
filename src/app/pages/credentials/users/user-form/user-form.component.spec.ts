// cspell:ignore newuser validuser stiguser
import { MockStore } from '@ngrx/store/testing';
import {
  TnCheckboxHarness, TnFormFieldHarness, TnInputHarness, TnRadioHarness,
} from '@truenas/ui-components';
import { Subject } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { settleApi } from 'app/core/testing/utils/mock-api.utils';
import { User } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { selectUsers } from 'app/pages/credentials/users/store/user.selectors';
import {
  mockEditUser, setupUserForm, UserFormTestbed,
} from 'app/pages/credentials/users/user-form/user-form.testing';

describe('UserFormComponent', () => {
  let testbed: UserFormTestbed;

  function lastCall(method: 'user.create' | 'user.update'): unknown[] {
    const calls = (testbed.spectator.inject(ApiService).call as jest.Mock).mock.calls
      .filter(([name]) => name === method);
    return calls[calls.length - 1][1] as unknown[];
  }

  function lastUpdatePayload(): Record<string, unknown> {
    return lastCall('user.update')[1] as Record<string, unknown>;
  }

  async function input(name: string): Promise<TnInputHarness> {
    return testbed.loader.getHarness(TnInputHarness.with({ name }));
  }

  async function submit(): Promise<void> {
    testbed.spectator.component.submit();
    await testbed.spectator.fixture.whenStable();
  }

  async function fillNewUser(username = 'newuser'): Promise<void> {
    await (await input('username')).setValue(username);
    await (await input('password')).setValue('secret');
    await (await input('password_confirm')).setValue('secret');
  }

  describe('create flow preset', () => {
    it('starts with SMB access off and locked, and Disable Password ticked', async () => {
      testbed = await setupUserForm({
        preset: { values: { smb: false, password_disabled: true }, locked: ['smb'] },
      });

      const smb = await testbed.loader.getHarness(TnCheckboxHarness.with({ label: 'SMB Access' }));
      expect(await smb.isChecked()).toBe(false);
      expect(await smb.isDisabled()).toBe(true);

      const disablePassword = await testbed.loader.getHarness(TnCheckboxHarness.with({ label: 'Disable Password' }));
      expect(await disablePassword.isChecked()).toBe(true);
    });

    it('sends the preset SMB setting though its checkbox is locked', async () => {
      testbed = await setupUserForm({ preset: { values: { smb: false }, locked: ['smb'] } });
      await fillNewUser();

      await submit();

      expect(lastCall('user.create')[0]).toEqual(expect.objectContaining({ username: 'newuser', smb: false }));
    });
  });

  describe('side panel host', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
    });

    it('does not render an in-form Save action (the panel footer owns it)', () => {
      expect(testbed.spectator.query('ix-form-actions')).toBeNull();
    });

    it('cannot submit until the required fields are filled', async () => {
      expect(testbed.spectator.component.canSubmit()).toBe(false);

      await fillNewUser();

      expect(testbed.spectator.component.canSubmit()).toBe(true);
    });

    it('is not busy or submitting outside a save', () => {
      expect(testbed.spectator.component.isBusy()).toBe(false);
      expect(testbed.spectator.component.isSubmitting()).toBe(false);
    });

    it('reports unsaved changes made in any section', async () => {
      expect(testbed.spectator.component.hasUnsavedChanges()).toBe(false);

      const shellAccess = await testbed.loader.getHarness(TnCheckboxHarness.with({ label: 'Shell Access' }));
      await shellAccess.check();

      expect(testbed.spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });

  describe('username field', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
    });

    async function setUsername(value: string): Promise<TnFormFieldHarness> {
      const username = await input('username');
      if (value === '') {
        // The harness can't type an empty string; type a value then clear the native input.
        await username.setValue('a');
        const native = testbed.spectator.query<HTMLInputElement>('input[name="username"]');
        native.value = '';
        testbed.spectator.dispatchFakeEvent(native, 'input');
        testbed.spectator.dispatchFakeEvent(native, 'blur');
        testbed.spectator.detectChanges();
      } else {
        await username.setValue(value);
        await username.blur();
      }
      return testbed.loader.getHarness(TnFormFieldHarness.with({ label: 'Username' }));
    }

    it('shows an error when the username is already taken', async () => {
      const store$ = testbed.spectator.inject(MockStore);
      store$.overrideSelector(selectUsers, [{ username: 'existing_user' } as User]);
      store$.refreshState();

      const field = await setUsername('existing_user');
      expect(await field.getErrorMessage()).toBe('The name "existing_user" is already in use.');
    });

    it('stops forbidding a name once it is no longer in use', async () => {
      const store$ = testbed.spectator.inject(MockStore);
      store$.overrideSelector(selectUsers, [{ username: 'existing_user' } as User]);
      store$.refreshState();
      await setUsername('existing_user');

      store$.overrideSelector(selectUsers, []);
      store$.refreshState();
      await testbed.spectator.fixture.whenStable();

      const field = await testbed.loader.getHarness(TnFormFieldHarness.with({ label: 'Username' }));
      expect(await field.getErrorMessage()).toBeNull();
    });

    it('shows an error when the username is empty', async () => {
      const field = await setUsername('');
      expect(await field.getErrorMessage()).toBe('Field is required');
    });

    it.each(['invalid@user', 'bob$', '1bob'])('shows the username rule for %s', async (username) => {
      const field = await setUsername(username);
      expect(await field.getErrorMessage()).toBe(
        'Use only letters (a–z, A–Z), digits, and _ . - The name must start with a letter or _.',
      );
    });

    it('has a tooltip explaining the username rule', async () => {
      const field = await testbed.loader.getHarness(TnFormFieldHarness.with({ label: 'Username' }));
      expect(await field.hasTooltip()).toBe(true);
    });

    it('shows an error for a username exceeding 32 characters', async () => {
      const field = await setUsername('a'.repeat(33));
      expect(await field.getErrorMessage()).toBe('The length of the field should be no more than 32');
    });

    it('accepts a valid username', async () => {
      const field = await setUsername('validuser');
      expect(await field.getErrorMessage()).toBeNull();
    });
  });

  describe('editing an existing user', () => {
    it('shows the username, and lets the edited user keep its own name', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      const store$ = testbed.spectator.inject(MockStore);
      store$.overrideSelector(selectUsers, [{ username: 'test' } as User]);
      store$.refreshState();

      expect(await (await input('username')).getValue()).toBe('test');
      expect(testbed.tree().username().errors()).toEqual([]);
    });

    it('disables the username of an immutable user', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, immutable: true } });

      expect(await (await input('username')).isDisabled()).toBe(true);
    });
  });

  describe('creating a new user', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
    });

    it('sends what the form holds to user.create', async () => {
      await fillNewUser();

      await submit();

      expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('user.create', [{
        username: 'newuser',
        full_name: 'newuser',
        password: 'secret',
        password_disabled: false,
        smb: true,
        webshare: false,
        ssh_password_enabled: false,
        sshpubkey: '',
        group_create: true,
        group: null,
        groups: [],
        home: '/var/empty',
        home_create: true,
        home_mode: '700',
        email: null,
        uid: null,
        shell: '/usr/sbin/nologin',
        sudo_commands: [],
        sudo_commands_nopasswd: [],
      }]);
    });

    it('emits the created user through the closed output', async () => {
      const emitSpy = jest.spyOn(testbed.spectator.component.closed, 'emit');
      await fillNewUser();

      await submit();

      expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({ username: 'new-user' }));
    });

    it('stays "Saving…" from Save through the async confirmation until the create settles', async () => {
      const confirm$ = new Subject<boolean>();
      (testbed.spectator.inject(DialogService).confirm as jest.Mock).mockReturnValueOnce(confirm$);
      const create$ = new Subject<User>();
      jest.spyOn(testbed.store(), 'createUser').mockReturnValue(create$);
      // An existing directory as the home, without creating one, raises the confirmation.
      testbed.tree().details.home_create().value.set(false);
      testbed.tree().details.home().value.set('/mnt/tank/home');
      await fillNewUser();

      testbed.spectator.component.submit();
      testbed.spectator.detectChanges();
      expect(testbed.spectator.component.isSubmitting()).toBe(true);

      confirm$.next(true);
      testbed.spectator.detectChanges();
      expect(testbed.spectator.component.isBusy()).toBe(true);
      expect(testbed.spectator.component.isSubmitting()).toBe(true);

      create$.next({ username: 'newuser' } as User);
      create$.complete();
      testbed.spectator.detectChanges();
      expect(testbed.spectator.component.isSubmitting()).toBe(false);
    });

    it('pins a middleware error under the field in its section', async () => {
      testbed.spectator.inject(MockApiService).mockCallError('user.create', {
        errname: 'EINVAL',
        reason: 'Invalid',
        extra: [['user_create.full_name', 'Full name is not acceptable', 22]],
      });
      await fillNewUser();

      await submit();

      expect(testbed.tree().details.full_name().errors()).toEqual([
        expect.objectContaining({ message: 'Full name is not acceptable' }),
      ]);
    });

    describe('on a STIG system', () => {
      async function submitWithStigOption(label: string): Promise<void> {
        testbed.spectator.inject(MockApiService).mockCall('system.security.config', {
          enable_gpos_stig: true,
        } as never);
        testbed.store().loadStigMode();
        await settleApi();
        testbed.spectator.detectChanges();

        const option = await testbed.loader.getHarness(TnRadioHarness.with({ label }));
        await option.check();
        await (await input('username')).setValue('stiguser');

        await submit();
      }

      it('creates the user with the password disabled when "Disable Password" is picked', async () => {
        await submitWithStigOption('Disable Password');

        const api = testbed.spectator.inject(ApiService);
        expect(api.call).toHaveBeenCalledWith('user.create', [
          expect.objectContaining({ username: 'stiguser', password: null, password_disabled: true }),
        ]);
        expect(api.call).not.toHaveBeenCalledWith('auth.generate_onetime_password', expect.anything());
      });

      it('creates the user with a random password and issues a one-time password', async () => {
        await submitWithStigOption('Generate Temporary One-Time Password');

        const api = testbed.spectator.inject(ApiService);
        expect(api.call).toHaveBeenCalledWith('user.create', [
          expect.objectContaining({
            username: 'stiguser', password: null, password_disabled: false, random_password: true,
          }),
        ]);
        expect(api.call).toHaveBeenCalledWith('auth.generate_onetime_password', [{ username: 'stiguser' }]);
      });
    });
  });

  describe('saving an edited user', () => {
    beforeEach(async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
    });

    it('sends user.update without the fields the edit did not touch or cannot change', async () => {
      await submit();

      expect(testbed.spectator.inject(ApiService).call).toHaveBeenCalledWith('user.update', [69, {
        username: 'test',
        full_name: 'test',
        email: null,
        smb: true,
        webshare: false,
        password_disabled: false,
        ssh_password_enabled: false,
        sshpubkey: '',
        group: 101,
        shell: '/usr/bin/bash',
        locked: false,
        sudo_commands: ['ALL'],
        sudo_commands_nopasswd: ['/usr/bin/rm'],
      }]);
    });

    it('leaves the home directory out of the payload when it was not touched', async () => {
      await submit();

      const payload = lastUpdatePayload();
      expect(payload).not.toHaveProperty('home');
      expect(payload).not.toHaveProperty('home_create');
      expect(payload).not.toHaveProperty('home_mode');
    });

    it('sends the home directory when it was changed', async () => {
      testbed.tree().details.home().value.set('/mnt/tank/elsewhere');

      await submit();

      expect(lastUpdatePayload()).toEqual(expect.objectContaining({
        home: '/mnt/tank/elsewhere',
        home_create: false,
        home_mode: '700',
      }));
    });

    it('sends the home directory when its permissions were changed', async () => {
      testbed.tree().details.home_mode().value.set('755');

      await submit();

      expect(lastUpdatePayload()).toEqual(expect.objectContaining({ home: '/home/test', home_mode: '755' }));
    });

    it('leaves the groups out of the payload when they were not touched', async () => {
      await submit();

      expect(lastUpdatePayload()).not.toHaveProperty('groups');
    });

    it('sends the groups when they were changed', async () => {
      testbed.tree().details.groups().value.set([102]);

      await submit();

      expect(lastUpdatePayload().groups).toEqual([102]);
    });

    it('sends the groups when the old primary group would be left behind as a membership', async () => {
      // The record lists its primary group (101) among its memberships, which the form does not show.
      testbed.tree().details.group().value.set(40);

      await submit();

      expect(lastUpdatePayload()).toEqual(expect.objectContaining({ group: 40, groups: [102, 103] }));
    });

    it('leaves the untouched groups of an immutable user out of the payload', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, immutable: true } });

      await submit();

      expect(lastUpdatePayload()).not.toHaveProperty('groups');
    });

    it('sends a new password only when one was typed', async () => {
      await (await input('password')).setValue('new-secret');
      await (await input('password_confirm')).setValue('new-secret');

      await submit();

      expect(lastUpdatePayload().password).toBe('new-secret');
    });

    it('keeps the Allow Access choices when a new password is typed', async () => {
      const webshare = await testbed.loader.getHarness(TnCheckboxHarness.with({ label: 'WebShare Access' }));
      await webshare.check();
      await (await input('password')).setValue('new-secret');
      await (await input('password_confirm')).setValue('new-secret');

      await submit();

      expect(lastUpdatePayload()).toEqual(expect.objectContaining({ webshare: true, password: 'new-secret' }));
    });

    it('emits the updated user through the closed output', async () => {
      const emitSpy = jest.spyOn(testbed.spectator.component.closed, 'emit');

      await submit();

      expect(emitSpy).toHaveBeenCalledWith(expect.objectContaining({ username: 'test' }));
    });
  });
});
