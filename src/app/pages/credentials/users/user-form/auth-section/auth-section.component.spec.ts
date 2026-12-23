import {
  TnCheckboxHarness, TnFormFieldHarness, TnInputHarness, TnRadioHarness,
} from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { settleApi } from 'app/core/testing/utils/mock-api.utils';
import { helptextUsers } from 'app/helptext/account/user-form';
import { User } from 'app/interfaces/user.interface';
import {
  mockEditUser, setupUserForm, UserFormTestbed,
} from 'app/pages/credentials/users/user-form/user-form.testing';

/**
 * `getTooltip()` reads the help button's `aria-label`, which the library strips of markup, so compare
 * against plain text. Parsed like the library's `plainTextMessage()` rather than regex-stripped, so
 * entities decode as a screen reader hears them.
 */
function asAccessibleName(helpText: string): string {
  return new DOMParser().parseFromString(helpText, 'text/html').body.textContent ?? '';
}

describe('AuthSectionComponent', () => {
  let testbed: UserFormTestbed;

  /** The section-wide SSH messages, which render under the SSH fields rather than on one field. */
  function sshErrors(): string[] {
    return testbed.spectator.queryAll('.ssh-access-error').map((error) => error.textContent.trim());
  }

  const getInput = (name: string): Promise<TnInputHarness> => {
    return testbed.loader.getHarness(TnInputHarness.with({ name }));
  };
  const getInputOrNull = (name: string): Promise<TnInputHarness | null> => {
    return testbed.loader.getHarnessOrNull(TnInputHarness.with({ name }));
  };
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => {
    return testbed.loader.getHarness(TnCheckboxHarness.with({ label }));
  };

  /** `TnInputHarness.setValue('')` sends no keys, which the CDK rejects; type into the native input instead. */
  async function clearPassword(): Promise<void> {
    testbed.spectator.typeInElement('', testbed.spectator.query('tn-input[name="password"] input'));
    await testbed.spectator.fixture.whenStable();
  }

  async function turnStigOn(): Promise<void> {
    testbed.spectator.inject(MockApiService).mockCall('system.security.config', { enable_gpos_stig: true } as never);
    testbed.store().loadStigMode();
    await settleApi();
    testbed.spectator.detectChanges();
  }

  describe('when a create flow presets the section', () => {
    it('ticks Disable Password once SMB access is off', async () => {
      testbed = await setupUserForm({ preset: { values: { smb: false, password_disabled: true } } });

      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(true);
    });

    it('waits for SMB access to go off, which is what makes the tick stick', async () => {
      testbed = await setupUserForm({ preset: { values: { password_disabled: true } } });

      // SMB access holds the box off, so a tick applied now would be undone rather than honoured.
      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(false);

      await (await getCheckbox('SMB Access')).uncheck();

      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(true);
    });

    it('leaves it a starting point: unticking it stays unticked', async () => {
      testbed = await setupUserForm({ preset: { values: { smb: false, password_disabled: true } } });

      const checkbox = await getCheckbox('Disable Password');
      await checkbox.uncheck();

      expect(await checkbox.isChecked()).toBe(false);
    });

    it('leaves it untouched without a preset', async () => {
      testbed = await setupUserForm();

      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(false);
    });
  });

  describe('password fields', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
      await (await getCheckbox('SMB Access')).uncheck();
    });

    it('shows Password, Confirm Password and "Disable Password" when creating a new user', async () => {
      expect(await (await getInput('password')).getValue()).toBe('');
      expect(await (await getInput('password_confirm')).getValue()).toBe('');
      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(false);
    });

    it('requires a password and its confirmation for a new user', () => {
      expect(testbed.tree().auth.password().required()).toBe(true);
      expect(testbed.tree().auth.password_confirm().required()).toBe(true);
    });

    it('disables the password fields when Disable Password is ticked', async () => {
      await (await getCheckbox('Disable Password')).check();

      expect(await (await getInput('password')).isDisabled()).toBe(true);
      expect(await (await getInput('password_confirm')).isDisabled()).toBe(true);
      expect(await (await getCheckbox('Disable Password')).isDisabled()).toBe(false);
    });

    it('shows an error when the passwords do not match', async () => {
      await (await getInput('password')).setValue('password123');
      await (await getInput('password_confirm')).setValue('different-password');
      await (await getInput('password_confirm')).blur();

      const field = await testbed.loader.getHarness(TnFormFieldHarness.with({ label: 'Confirm Password' }));
      expect(await field.getErrorMessage()).toBe('Passwords do not match');
    });

    it('does not show an error when the passwords match', async () => {
      await (await getInput('password')).setValue('password123');
      await (await getInput('password_confirm')).setValue('password123');

      expect(testbed.tree().auth.password_confirm().errors()).toEqual([]);
    });

    it('enables "Disable Password" when SMB access is off, and locks it off when SMB is on', async () => {
      const disablePassword = await getCheckbox('Disable Password');
      await disablePassword.check();
      expect(await disablePassword.isChecked()).toBe(true);

      await (await getCheckbox('SMB Access')).check();

      expect(await disablePassword.isDisabled()).toBe(true);
      expect(await disablePassword.isChecked()).toBe(false);
    });
  });

  describe('editing a user', () => {
    it('shows Confirm Password only once a new password is typed', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });

      expect(await getInputOrNull('password_confirm')).toBeNull();
      expect(testbed.tree().auth.password().required()).toBe(false);

      await (await getInput('password')).setValue('newpassword');

      expect(await getInputOrNull('password_confirm')).not.toBeNull();
    });

    it('does not leave the hidden Confirm Password invalid when the new password is cleared', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      await (await getInput('password')).setValue('newpassword');
      expect(testbed.tree().auth.password_confirm().errors()).toEqual([
        expect.objectContaining({ kind: 'required' }),
        expect.objectContaining({ kind: 'matchOther' }),
      ]);

      await clearPassword();

      expect(await getInputOrNull('password_confirm')).toBeNull();
      expect(testbed.tree().auth().valid()).toBe(true);
    });

    it('drops a filled Confirm Password when the new password is cleared', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      await (await getInput('password')).setValue('abc');
      await (await getInput('password_confirm')).setValue('abc');

      await clearPassword();

      expect(testbed.model().auth.password_confirm).toBe('');
      expect(testbed.tree().auth().valid()).toBe(true);
    });

    it('shows Disable Password ticked for a user whose password is disabled', async () => {
      testbed = await setupUserForm({
        editUser: {
          ...mockEditUser, smb: false, password_disabled: true, sshpubkey: 'ssh-rsa AAAAB3...',
        } as User,
      });

      expect(await (await getCheckbox('Disable Password')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Allow SSH Login with Password (not recommended)')).isChecked()).toBe(false);
    });

    it('locks Disable Password while SSH password login is on', async () => {
      testbed = await setupUserForm({
        editUser: { ...mockEditUser, smb: false, ssh_password_enabled: true } as User,
      });

      const disablePassword = await getCheckbox('Disable Password');
      expect(await disablePassword.isDisabled()).toBe(true);

      await (await getCheckbox('Allow SSH Login with Password (not recommended)')).uncheck();

      expect(await disablePassword.isDisabled()).toBe(false);
    });
  });

  describe('on a STIG system', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
      await turnStigOn();
    });

    it('replaces the password inputs with the STIG password options', async () => {
      expect(await getInputOrNull('password')).toBeNull();

      const option = await testbed.loader.getHarness(
        TnRadioHarness.with({ label: 'Generate Temporary One-Time Password' }),
      );
      await option.check();

      expect(await option.isChecked()).toBe(true);
    });

    it('keeps the form valid, though the password inputs are gone', async () => {
      await (await getInput('username')).setValue('stiguser');

      expect(testbed.spectator.component.canSubmit()).toBe(true);
    });

    it('shows a per-option tooltip for the STIG password options', async () => {
      const fields = await testbed.loader.getAllHarnesses(TnFormFieldHarness.with({ ancestor: 'ix-auth-section' }));
      const tooltips = await Promise.all(fields.map(async (field) => {
        return await field.hasTooltip() ? field.getTooltip() : null;
      }));

      expect(tooltips).toEqual(expect.arrayContaining([
        asAccessibleName(helptextUsers.disablePasswordTooltip),
        asAccessibleName(helptextUsers.oneTimePasswordTooltip),
      ]));
    });
  });

  describe('SSH fields', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
      await (await getCheckbox('SSH Access')).check();
    });

    it('shows the SSH fields when SSH access is on', async () => {
      expect(await getCheckbox('Allow SSH Login with Password (not recommended)')).toBeTruthy();
      expect(await getInput('sshpubkey')).toBeTruthy();
    });

    it('asks for a key or a password login, and holds Save until it has one', async () => {
      expect(sshErrors()).toEqual(['SSH access requires either password authentication or an SSH public key']);
      expect(testbed.tree().auth().errors()).toEqual([expect.objectContaining({ kind: 'sshAccessRequired' })]);

      await (await getInput('sshpubkey')).setValue('ssh-rsa AAAAB3...');

      expect(sshErrors()).toEqual([]);
      expect(testbed.tree().auth().errors()).toEqual([]);
    });

    it('provides key-based SSH access when the password is disabled', async () => {
      await (await getCheckbox('SMB Access')).uncheck();
      await (await getInput('sshpubkey')).setValue('ssh-rsa AAAAB3...');
      await (await getCheckbox('Disable Password')).check();

      const sshPassword = await getCheckbox('Allow SSH Login with Password (not recommended)');
      expect(await sshPassword.isChecked()).toBe(false);
      expect(await sshPassword.isDisabled()).toBe(true);
      expect(testbed.tree().auth().valid()).toBe(true);
    });

    it('clears the key and the password login when SSH access is turned off', async () => {
      await (await getInput('sshpubkey')).setValue('ssh-rsa AAAAB3...');

      await (await getCheckbox('SSH Access')).uncheck();

      expect(testbed.model().auth).toEqual(expect.objectContaining({ sshpubkey: '', ssh_password_enabled: false }));
    });
  });

  describe('SSH password login validation', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
      await (await getCheckbox('SSH Access')).check();
      await (await getCheckbox('Allow SSH Login with Password (not recommended)')).check();
    });

    it('needs a real home directory', () => {
      testbed.tree().details.shell().value.set('/usr/bin/bash');
      testbed.spectator.detectChanges();

      expect(sshErrors()).toEqual(['Cannot be enabled without a valid home path and login shell.']);
    });

    it('needs a login shell', () => {
      testbed.tree().details.home().value.set('/mnt/tank/home');
      testbed.tree().details.shell().value.set('/usr/sbin/nologin');
      testbed.spectator.detectChanges();

      expect(sshErrors()).toEqual(['Cannot be enabled without a valid home path and login shell.']);
    });

    it('passes with a real home and a login shell', () => {
      testbed.tree().details.home().value.set('/mnt/tank/home');
      testbed.tree().details.shell().value.set('/usr/bin/bash');
      testbed.spectator.detectChanges();

      expect(sshErrors()).toEqual([]);
    });

    it('does not check once SSH access is off', async () => {
      await (await getCheckbox('SSH Access')).uncheck();

      expect(sshErrors()).toEqual([]);
      expect(testbed.tree().auth().errors()).toEqual([]);
    });
  });
});
