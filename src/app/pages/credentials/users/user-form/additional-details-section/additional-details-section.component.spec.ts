import { HarnessLoader } from '@angular/cdk/testing';
import {
  TnCheckboxHarness, TnChipInputHarness, TnFilePickerHarness, TnFormFieldHarness, TnInputHarness,
} from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { User } from 'app/interfaces/user.interface';
import { DetailsTableHarness } from 'app/modules/details-table/details-table.harness';
import { EditableHarness } from 'app/modules/forms/editable/editable.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { IxGroupComboboxHarness } from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { AdditionalDetailsModel } from 'app/pages/credentials/users/user-form/user-form.model';
import {
  mockEditUser, settleUserForm, setupUserForm, UserFormTestbed,
} from 'app/pages/credentials/users/user-form/user-form.testing';

describe('AdditionalDetailsSectionComponent', () => {
  let testbed: UserFormTestbed;

  function loader(): HarnessLoader {
    return testbed.loader;
  }

  async function editable(label: string): Promise<EditableHarness> {
    const table = await loader().getHarness(DetailsTableHarness);
    return table.getHarnessForItem(label, EditableHarness);
  }

  async function detailValues(): Promise<Record<string, string>> {
    return (await loader().getHarness(DetailsTableHarness)).getValues();
  }

  // Opens the editable for a details item, sets the value on its tn-input, and closes it.
  async function setEditableInput(itemLabel: string, controlName: string, value: string): Promise<void> {
    const item = await editable(itemLabel);
    await item.open();
    await (await loader().getHarness(TnInputHarness.with({ name: controlName }))).setValue(value);
    await item.tryToClose();
  }

  async function homePicker(): Promise<TnFilePickerHarness> {
    return loader().getHarness(TnFilePickerHarness.with({ ancestor: 'ix-additional-details-section' }));
  }

  /** Lets the section's reactions to a change (they follow the model through effects) run. */
  async function settle(): Promise<void> {
    testbed.spectator.detectChanges();
    await testbed.spectator.fixture.whenStable();
  }

  const details = (): AdditionalDetailsModel => testbed.model().details;

  describe('sudo commands', () => {
    it('shows the loaded sudo commands', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });

      const values = await detailValues();
      expect(values['Sudo Commands']).toContain('Allowed Sudo Commands: All');
      expect(values['Sudo Commands']).toContain('Allowed Sudo Commands (No Password): /usr/bin/rm');
    });

    it('shows "Not Set" when there are none', async () => {
      testbed = await setupUserForm({
        editUser: { ...mockEditUser, sudo_commands: [], sudo_commands_nopasswd: [] },
      });

      expect((await detailValues())['Sudo Commands']).toBe('Not Set');
    });

    it('refuses a command that is not an absolute path', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, sudo_commands: [] } });

      testbed.tree().details.sudo_commands().value.set(['ls']);

      expect(testbed.tree().details.sudo_commands().errors()).toEqual([
        expect.objectContaining({ message: 'Each command must start with \'/\'' }),
      ]);
    });
  });

  describe('when creating a new user', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
    });

    it('starts with a new primary group, no home and the no-login shell', () => {
      expect(details()).toEqual(expect.objectContaining({
        full_name: '',
        email: null,
        shell: '/usr/sbin/nologin',
        group_create: true,
        groups: [],
        group: null,
        home: '/var/empty',
        home_mode: '700',
        home_create: true,
        default_permissions: true,
        sudo_commands: [],
        sudo_commands_nopasswd: [],
        uid: null,
      }));
    });

    it('fills the editables', async () => {
      await setEditableInput('Full Name', 'full_name', 'Editable field');
      await setEditableInput('Email', 'email', 'editable@truenas.local');
      await setEditableInput('UID', 'uid', '1234');

      expect(details()).toEqual(expect.objectContaining({
        full_name: 'Editable field',
        email: 'editable@truenas.local',
        uid: 1234,
      }));
    });

    it('names the editable trigger after what it shows once it closes', async () => {
      await setEditableInput('Full Name', 'full_name', 'Editable field');

      const trigger = testbed.spectator.queryAll('ix-details-item')
        .find((item) => item.textContent.includes('Full Name'))
        .querySelector('.edit-trigger');
      expect(trigger).toHaveAttribute('data-test', 'button-editable-field-edit');
    });

    it('resolves a selected auxiliary group label to its id', async () => {
      await (await editable('Groups')).open();

      const chipInput = await loader().getHarness(TnChipInputHarness);
      await chipInput.selectSuggestion('test-group-2');

      expect(details().groups).toEqual([102]);
    });

    it('shows a validation message when the Email editable holds an invalid address', async () => {
      await (await editable('Email')).open();

      await (await loader().getHarness(TnInputHarness.with({ name: 'email' }))).setValue('not-an-email');

      const field = await loader().getHarness(TnFormFieldHarness.with({ ancestor: 'ix-additional-details-section' }));
      expect(await field.getErrorMessage()).toBe('Value must be a valid email address');
    });

    it('clears the placeholder path and asks for one when the home editable is opened', async () => {
      await (await editable('Home Directory')).open();

      expect(details().home).toBe('');
      expect(testbed.tree().details.home().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    });

    it('restores the placeholder path when the home editable closes with no path', async () => {
      const homeEditable = await editable('Home Directory');
      await homeEditable.open();
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).uncheck();

      await homeEditable.tryToClose();

      expect(details().home).toBe('/var/empty');
      expect(testbed.tree().details.home().errors()).toEqual([]);
    });

    it('keeps a picked path when the home editable closes', async () => {
      const homeEditable = await editable('Home Directory');
      await homeEditable.open();
      await (await homePicker()).setValue('/mnt/tank/user');

      await homeEditable.tryToClose();

      expect(details().home).toBe('/mnt/tank/user');
      expect(testbed.tree().details.home().errors()).toEqual([]);
    });

    it('stops asking for a path when Create Home Directory is unticked', async () => {
      await (await editable('Home Directory')).open();
      expect(testbed.tree().details.home().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);

      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).uncheck();

      expect(testbed.tree().details.home().errors()).toEqual([]);
      expect(details().home).toBe('/var/empty');
    });

    it('refuses /mnt as the home directory', async () => {
      await (await editable('Home Directory')).open();

      await (await homePicker()).setValue('/mnt');

      expect(testbed.tree().details.home().errors()).toEqual([
        expect.objectContaining({ kind: 'homeAtMntRoot', message: 'Home directory cannot be set to /mnt' }),
      ]);
    });

    it('picks zsh when Shell Access is ticked', async () => {
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Shell Access' }))).check();
      await settle();

      expect((await detailValues()).Shell).toBe('/usr/bin/zsh');
    });

    it('pre-populates home with the SMB home share path when one exists', async () => {
      testbed.spectator.inject(MockApiService).mockQuery('sharing.smb.query', [
        { path: '/mnt/tank/homes', enabled: true },
      ] as WebUiQueryEntity<'sharing.smb.query'>[]);

      testbed = await setupUserForm();

      expect(details().home).toBe('/mnt/tank/homes');
    });
  });

  describe('when editing a user', () => {
    beforeEach(async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
    });

    it('shows the user\'s details', async () => {
      await settleUserForm(testbed.spectator);

      expect(await detailValues()).toEqual({
        'Full Name': 'test',
        Email: 'Not Set',
        Groups: 'Primary Group: test-group  Auxiliary Groups:  test-group-2, test-group-3',
        'Home Directory': '/home/test',
        Shell: '/usr/bin/bash',
        'Sudo Commands': 'Allowed Sudo Commands: All  Allowed Sudo Commands (No Password): /usr/bin/rm',
      });
    });

    it('does not offer the UID, and keeps it out of the payload', async () => {
      expect(Object.keys(await detailValues())).not.toContain('UID');
      expect(testbed.tree().details.uid().disabled()).toBe(true);
    });

    it('keeps a login shell when Shell Access is turned back on', async () => {
      const shellAccess = await loader().getHarness(TnCheckboxHarness.with({ label: 'Shell Access' }));
      await shellAccess.uncheck();
      expect(details().shell).toBe('/usr/sbin/nologin');

      await shellAccess.check();
      await settle();

      expect(details().shell).toBe('/usr/bin/zsh');
    });

    it('does not ask for the SMB home share, so the existing home stays', () => {
      const smbQueries = jest.mocked(testbed.spectator.inject(ApiService).query).mock.calls
        .filter(([method]) => method === 'sharing.smb.query');
      expect(smbQueries).toHaveLength(0);
    });

    it('leaves the home path alone when the home editable is opened and closed', async () => {
      const homeEditable = await editable('Home Directory');
      await homeEditable.open();
      expect(details().home).toBe('/home/test');
      expect(testbed.tree().details.home().errors()).toEqual([]);

      await homeEditable.tryToClose();

      expect(details().home).toBe('/home/test');
    });

    it('refuses /mnt as the home directory', async () => {
      await (await editable('Home Directory')).open();

      await (await homePicker()).setValue('/mnt');

      expect(testbed.tree().details.home().errors()).toEqual([
        expect.objectContaining({ kind: 'homeAtMntRoot' }),
      ]);
    });

    it('names the primary group the user already has, before the field is touched', async () => {
      await (await editable('Groups')).open();

      const primaryGroup = await loader().getHarness(IxGroupComboboxHarness);

      expect(await primaryGroup.getInputValue()).toBe('test-group');
    });
  });

  describe('home directory', () => {
    it('reads an empty home as the placeholder and offers no permissions for it', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '' } });
      await (await editable('Home Directory')).open();

      expect(details().home).toBe('/var/empty');
      expect(await loader().getHarnessOrNull(TnCheckboxHarness.with({ label: 'Default Permissions' }))).toBeNull();
    });

    it('offers permissions once a home directory is set', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '' } });
      await (await editable('Home Directory')).open();
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).check();

      await (await homePicker()).setValue('/mnt/tank/user');
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Default Permissions' }))).uncheck();

      const perms = await loader().getHarness(TnFormControlHarness.with({ label: 'Home Directory Permissions' }));
      expect(await perms.isDisabled()).toBe(false);
    });

    it('switches the picker label to "Create Home Directory Under" once a path is set', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '' } });
      await (await editable('Home Directory')).open();
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).check();
      expect(await loader().getHarnessOrNull(TnFormFieldHarness.with({ label: 'Home Directory' }))).toBeTruthy();

      await (await homePicker()).setValue('/mnt/tank/user');

      expect(await loader().getHarnessOrNull(TnFormFieldHarness.with({ label: 'Create Home Directory Under' })))
        .toBeTruthy();
    });

    it('resets the permissions to the default when Create Home Directory is ticked', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      await (await editable('Home Directory')).open();
      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Default Permissions' }))).uncheck();
      testbed.tree().details.home_mode().value.set('755');
      await settle();

      await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).check();

      expect(details()).toEqual(expect.objectContaining({ default_permissions: true, home_mode: '700' }));
      expect(await loader().getHarnessOrNull(TnFormControlHarness.with({ label: 'Home Directory Permissions' })))
        .toBeNull();
    });

    it('falls back to /var/empty when the path is cleared, and stays editable', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      const homeEditable = await editable('Home Directory');
      await homeEditable.open();

      testbed.tree().details.home().value.set('');
      await settle();
      await homeEditable.tryToClose();

      expect(details().home).toBe('/var/empty');
      expect(await homeEditable.getShownValue()).toBe('/var/empty');

      await homeEditable.open();
      expect(await (await homePicker()).isDisabled()).toBe(false);
    });

    it('handles empty → valid → empty', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '' } });
      await (await editable('Home Directory')).open();

      await (await homePicker()).setValue('/mnt/tank/users/testuser');
      expect(details().home).toBe('/mnt/tank/users/testuser');

      testbed.tree().details.home().value.set('');
      await settle();
      expect(details().home).toBe('/var/empty');
    });

    it('disables the home fields of an immutable user', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, immutable: true } });
      await (await editable('Home Directory')).open();

      expect(await (await homePicker()).isDisabled()).toBe(true);
      expect(await (await loader().getHarness(TnCheckboxHarness.with({ label: 'Create Home Directory' }))).isDisabled())
        .toBe(true);
      expect(await loader().getHarnessOrNull(TnFormControlHarness.with({ label: 'Home Directory Permissions' })))
        .toBeNull();
    });
  });

  describe('default permissions', () => {
    it('keeps Default Permissions and the mode in step', async () => {
      testbed = await setupUserForm();
      const { home_mode: homeMode, default_permissions: defaultPermissions } = testbed.tree().details;

      homeMode().value.set('755');
      await settle();
      expect(defaultPermissions().value()).toBe(false);

      defaultPermissions().value.set(true);
      await settle();
      expect(homeMode().value()).toBe('700');
    });

    it('reads the mode of an existing home directory', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });

      expect(details()).toEqual(expect.objectContaining({ home_mode: '700', default_permissions: true }));
      expect(testbed.store().homeModeOldValue()).toBe('700');
      expect(testbed.tree().details.home_mode().disabled()).toBe(false);
    });

    it('records a baseline and locks the mode when the home directory is gone', async () => {
      testbed = await setupUserForm();
      testbed.spectator.inject(MockApiService).mockCallError('filesystem.stat', {
        errname: 'ENOENT',
        reason: '[ENOENT] /home/test: no such file or directory',
      });

      testbed = await setupUserForm({ editUser: mockEditUser });

      // Without a baseline the untouched form would look like a permissions change on every save.
      expect(testbed.store().homeModeOldValue()).toBe('700');
      expect(testbed.tree().details.home_mode().disabled()).toBe(true);
    });

    it('records a baseline for a user without a real home directory', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '/nonexistent' } });

      expect(testbed.store().homeModeOldValue()).toBe('700');
      expect(testbed.tree().details.home_mode().disabled()).toBe(true);
    });

    it('records a baseline when the permissions cannot be read', async () => {
      testbed = await setupUserForm();
      testbed.spectator.inject(MockApiService).mockCallError('filesystem.stat', {
        errname: 'EPERM',
        reason: '[EPERM] /home/test: permission denied',
      });

      testbed = await setupUserForm({ editUser: mockEditUser });

      expect(testbed.store().homeModeOldValue()).toBe('700');
    });

    it('offers no permissions for a /var/empty home', async () => {
      testbed = await setupUserForm({ editUser: { ...mockEditUser, home: '/var/empty' } });
      await (await editable('Home Directory')).open();

      expect(await loader().getHarnessOrNull(TnCheckboxHarness.with({ label: 'Default Permissions' }))).toBeNull();
      expect(await loader().getHarnessOrNull(TnFormControlHarness.with({ label: 'Home Directory Permissions' })))
        .toBeNull();
    });

    it('offers permissions for a regular home directory', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
      await (await editable('Home Directory')).open();

      expect(await loader().getHarnessOrNull(TnCheckboxHarness.with({ label: 'Default Permissions' }))).not.toBeNull();
    });
  });

  describe('auxiliary groups the picker does not offer', () => {
    it('shows a membership in an immutable group by name, so it can be removed', async () => {
      testbed = await setupUserForm();
      testbed.spectator.inject(MockApiService).mockQuery('group.query', [
        { id: 41, group: 'root' },
        { id: 101, group: 'test-group' },
        { id: 102, group: 'test-group-2' },
      ] as unknown as WebUiQueryEntity<'group.query'>[]);
      testbed = await setupUserForm({ editUser: { ...mockEditUser, groups: [101, 41, 102] } as User });
      await (await editable('Groups')).open();

      const chipInput = await loader().getHarness(TnChipInputHarness);
      expect(await chipInput.getChips()).toEqual(['root', 'test-group-2']);

      await chipInput.removeChip('root');
      expect(details().groups).toEqual([102]);
    });
  });

  describe('primary and auxiliary group mutual exclusion', () => {
    beforeEach(async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });
    });

    it('takes the new primary group out of the auxiliary groups, and says so', async () => {
      testbed.tree().details.group().value.set(102);
      await settle();

      expect(details().groups).toEqual([103]);
      expect(testbed.spectator.inject(SnackbarService).open).toHaveBeenCalledWith({
        message: 'test-group-2 was removed from auxiliary groups.',
      });
    });

    it('clears the primary group when it is added to the auxiliary groups, and says so', async () => {
      testbed.tree().details.groups().value.set([101, 103]);
      await settle();

      expect(details().group).toBeNull();
      expect(testbed.spectator.inject(SnackbarService).open).toHaveBeenCalledWith({
        message: 'test-group was removed as primary group.',
      });
    });
  });
});
