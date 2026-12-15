import { HarnessLoader } from '@angular/cdk/testing';
import { TnCheckboxHarness, TnInputHarness, TnSelectHarness } from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { User } from 'app/interfaces/user.interface';
import {
  mockEditUser, setupUserForm, UserFormTestbed,
} from 'app/pages/credentials/users/user-form/user-form.testing';

describe('AllowedAccessSectionComponent', () => {
  let testbed: UserFormTestbed;

  function section(): HarnessLoader {
    return testbed.loader;
  }

  const checkbox = (label: string): Promise<TnCheckboxHarness> => {
    return section().getHarness(TnCheckboxHarness.with({ label }));
  };

  async function checkedStates(): Promise<Record<string, boolean>> {
    const labels = ['SMB Access', 'WebShare Access', 'TrueNAS Access', 'SSH Access', 'Shell Access'];
    const states = await Promise.all(labels.map(async (label) => (await checkbox(label)).isChecked()));
    return Object.fromEntries(labels.map((label, index) => [label, states[index]]));
  }

  describe('when new user', () => {
    beforeEach(async () => {
      testbed = await setupUserForm();
    });

    it('starts with SMB access only', async () => {
      expect(await checkedStates()).toEqual({
        'SMB Access': true,
        'WebShare Access': false,
        'TrueNAS Access': false,
        'SSH Access': false,
        'Shell Access': false,
      });
    });

    it('shows the role field only once TrueNAS access is ticked, and requires a role then', async () => {
      expect(await section().getHarnessOrNull(TnSelectHarness)).toBeNull();

      await (await checkbox('TrueNAS Access')).check();

      expect(await section().getHarness(TnSelectHarness)).toBeTruthy();
      expect(testbed.tree().access.role().errors()).toEqual([expect.objectContaining({ kind: 'required' })]);
    });

    it('hands the picked role to the store while TrueNAS access is on', async () => {
      await (await checkbox('TrueNAS Access')).check();
      await (await section().getHarness(TnSelectHarness)).selectOption('Full Admin');

      expect(testbed.model().access.role).toBe(Role.FullAdmin);
      expect(testbed.store().role()).toBe(Role.FullAdmin);

      await (await checkbox('TrueNAS Access')).uncheck();

      expect(testbed.store().role()).toBeNull();
    });

    it('links to the custom roles docs from one hint sentence', async () => {
      await (await checkbox('TrueNAS Access')).check();

      const hint = testbed.spectator.query('.role-hint');
      expect(hint).toHaveText('Learn about custom roles.');
      expect(hint.querySelector('a')).toHaveAttribute('href', 'https://www.truenas.com/docs/scale/28/credentials/adminroles/');
    });

    it('turns Shell Access on and locks it while SSH access is on', async () => {
      await (await checkbox('SSH Access')).check();

      const shellAccess = await checkbox('Shell Access');
      expect(await shellAccess.isChecked()).toBe(true);
      expect(await shellAccess.isDisabled()).toBe(true);

      await (await checkbox('SSH Access')).uncheck();

      expect(await shellAccess.isDisabled()).toBe(false);
    });

    it('does not ask for a password to enable SMB on a new user', () => {
      expect(testbed.spectator.query('.smb-access-error')).toBeNull();
    });
  });

  describe('when a create flow presets the section', () => {
    it('turns SMB access off and locks the checkbox', async () => {
      testbed = await setupUserForm({ preset: { values: { smb: false }, locked: ['smb'] } });

      const smb = await checkbox('SMB Access');
      expect(await smb.isChecked()).toBe(false);
      expect(await smb.isDisabled()).toBe(true);
      expect(testbed.model().access.smb).toBe(false);
    });

    it('sets the value without locking it when the flow names no lock', async () => {
      testbed = await setupUserForm({ preset: { values: { smb: false } } });

      const smb = await checkbox('SMB Access');
      expect(await smb.isChecked()).toBe(false);
      expect(await smb.isDisabled()).toBe(false);

      await smb.check();
      expect(await smb.isChecked()).toBe(true);
    });

    it('leaves the checkbox alone without a preset', async () => {
      testbed = await setupUserForm();

      const smb = await checkbox('SMB Access');
      expect(await smb.isChecked()).toBe(true);
      expect(await smb.isDisabled()).toBe(false);
    });
  });

  describe('when existing user', () => {
    it('shows the access the user has', async () => {
      testbed = await setupUserForm({
        editUser: {
          ...mockEditUser,
          webshare: true,
          sshpubkey: 'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC...',
          roles: [Role.FullAdmin],
        },
      });

      expect(await checkedStates()).toEqual({
        'SMB Access': true,
        'WebShare Access': true,
        'TrueNAS Access': true,
        'SSH Access': true,
        'Shell Access': true,
      });
      expect(await (await section().getHarness(TnSelectHarness)).getDisplayText()).toBe('Full Admin');
    });
  });

  describe('root user restrictions', () => {
    const rootUser = {
      ...mockEditUser, uid: 0, username: 'root', roles: [Role.FullAdmin],
    } as User;

    it('disables WebShare access, TrueNAS access and the role for root', async () => {
      testbed = await setupUserForm({ editUser: rootUser });

      expect(await (await checkbox('WebShare Access')).isDisabled()).toBe(true);
      expect(await (await checkbox('TrueNAS Access')).isDisabled()).toBe(true);
      expect(await (await section().getHarness(TnSelectHarness)).isDisabled()).toBe(true);
    });

    it('keeps root\'s role in the store, though its controls are disabled', async () => {
      testbed = await setupUserForm({ editUser: rootUser });

      expect(testbed.store().role()).toBe(Role.FullAdmin);
    });

    it('allows WebShare and TrueNAS access for non-root users', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });

      expect(await (await checkbox('WebShare Access')).isDisabled()).toBe(false);
      expect(await (await checkbox('TrueNAS Access')).isDisabled()).toBe(false);
    });
  });

  describe('SMB access validation', () => {
    const userWithoutSmb = { ...mockEditUser, smb: false } as User;

    it('asks for a new password when an edit turns SMB on, and holds Save', async () => {
      testbed = await setupUserForm({ editUser: userWithoutSmb });

      await (await checkbox('SMB Access')).check();

      expect(testbed.spectator.query('.smb-access-error')).toHaveText(
        'Password must be reset in order to enable SMB authentication',
      );
      expect(testbed.spectator.component.canSubmit()).toBe(false);
    });

    it('clears the error once a new password is typed', async () => {
      testbed = await setupUserForm({ editUser: userWithoutSmb });
      await (await checkbox('SMB Access')).check();

      await (await section().getHarness(TnInputHarness.with({ name: 'password' }))).setValue('new-password');

      expect(testbed.spectator.query('.smb-access-error')).toBeNull();
    });

    it('does not ask when SMB was already enabled', async () => {
      testbed = await setupUserForm({ editUser: mockEditUser });

      expect(testbed.spectator.query('.smb-access-error')).toBeNull();
    });
  });
});
