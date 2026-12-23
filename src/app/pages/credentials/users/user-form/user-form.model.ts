import { allCommands } from 'app/constants/all-commands.constant';
import { Role } from 'app/enums/role.enum';
import { hasShellAccess, hasSshAccess } from 'app/helpers/user.helper';
import { User, UserFormPreset } from 'app/interfaces/user.interface';
import { defaultHomePath, defaultRole, UserStigPasswordOption } from 'app/pages/credentials/users/user-form/user.store';

/** Allow Access: what the account may reach. */
export interface AllowedAccessModel {
  smb: boolean;
  webshare: boolean;
  truenas_access: boolean;
  ssh_access: boolean;
  shell_access: boolean;
  role: Role | null;
}

/** Authentication: the password and the SSH logins. */
export interface AuthModel {
  password: string;
  password_confirm: string;
  password_disabled: boolean;
  ssh_password_enabled: boolean;
  sshpubkey: string | null;
  stig_password: UserStigPasswordOption;
}

/** Additional Details: profile, groups, home directory, shell and sudo. */
export interface AdditionalDetailsModel {
  full_name: string;
  group: number | null;
  group_create: boolean;
  groups: number[];
  email: string | null;
  home: string;
  home_mode: string;
  home_create: boolean;
  default_permissions: boolean;
  uid: number | null;
  shell: string | null;
  sudo_commands: string[];
  sudo_commands_all: boolean;
  sudo_commands_nopasswd: string[];
  sudo_commands_nopasswd_all: boolean;
}

/**
 * The user form's one model. Each section renders one group of it, handed to it as a `FieldTree` input,
 * and its rules come from the schema function exported next to it (see `docs/devs/signal-forms.md`).
 */
export interface UserFormModel {
  username: string;
  access: AllowedAccessModel;
  auth: AuthModel;
  details: AdditionalDetailsModel;
}

/** A new account, with whatever the create flow asked the form to start as. */
export function newUserFormModel(preset?: UserFormPreset): UserFormModel {
  return {
    username: '',
    access: {
      smb: preset?.values?.smb ?? true,
      webshare: false,
      truenas_access: false,
      ssh_access: false,
      shell_access: false,
      role: null,
    },
    auth: {
      password: '',
      password_confirm: '',
      password_disabled: false,
      ssh_password_enabled: false,
      sshpubkey: '',
      stig_password: UserStigPasswordOption.DisablePassword,
    },
    details: {
      full_name: '',
      group: null,
      group_create: true,
      groups: [],
      email: null,
      home: defaultHomePath,
      home_mode: '700',
      home_create: true,
      default_permissions: true,
      uid: null,
      // Shell Access starts off, so the shell starts as the no-login one.
      shell: '/usr/sbin/nologin',
      sudo_commands: [],
      sudo_commands_all: false,
      sudo_commands_nopasswd: [],
      sudo_commands_nopasswd_all: false,
    },
  };
}

/** The role an edited user's Access shows: its first one, or the placeholder when it has none. */
export function editedUserRole(user: User): Role {
  return user.roles.length > 0 ? user.roles[0] : defaultRole;
}

/** An existing account, as the form shows it. */
export function editUserFormModel(user: User): UserFormModel {
  const sshAccess = hasSshAccess(user);
  const allSudoCommands = user.sudo_commands.includes(allCommands);
  const allSudoCommandsNoPasswd = user.sudo_commands_nopasswd.includes(allCommands);

  return {
    username: user.username,
    access: {
      smb: user.smb,
      webshare: user.webshare,
      truenas_access: Boolean(user.roles.length),
      ssh_access: sshAccess,
      shell_access: hasShellAccess(user),
      role: editedUserRole(user),
    },
    auth: {
      password: '',
      password_confirm: '',
      // SMB authentication needs a password, so SMB access holds this off.
      password_disabled: user.smb ? false : user.password_disabled,
      // Without SSH access there is nothing for the SSH fields to keep: they are cleared, and saved cleared.
      ssh_password_enabled: sshAccess && !user.password_disabled ? user.ssh_password_enabled : false,
      sshpubkey: sshAccess ? user.sshpubkey : '',
      stig_password: UserStigPasswordOption.DisablePassword,
    },
    details: {
      full_name: user.full_name,
      group: user.group?.id ?? null,
      group_create: false,
      groups: user.groups.filter((id) => id !== user.group?.id),
      email: user.email,
      // No path at all reads as the no-home placeholder, as a cleared path does.
      home: user.home?.trim() ? user.home : defaultHomePath,
      home_mode: '700',
      home_create: false,
      // A real home's mode is read from the directory once the form is open; see the Additional Details section.
      // `/var/empty` has no permissions of its own to keep, so the custom ones are offered.
      default_permissions: user.home !== defaultHomePath,
      uid: user.uid,
      shell: user.shell,
      sudo_commands: allSudoCommands ? [] : [...user.sudo_commands],
      sudo_commands_all: allSudoCommands,
      sudo_commands_nopasswd: allSudoCommandsNoPasswd ? [] : [...user.sudo_commands_nopasswd],
      sudo_commands_nopasswd_all: allSudoCommandsNoPasswd,
    },
  };
}

/**
 * Where a middleware error naming a `user.create` / `user.update` key is pinned: the key's field in its
 * section group. Keys the form has no field for go to the error modal.
 */
export const userFormFieldsMap: Record<string, string> = Object.fromEntries([
  ...Object.keys(newUserFormModel().access).map((key) => [key, `access.${key}`]),
  ...Object.keys(newUserFormModel().auth).map((key) => [key, `auth.${key}`]),
  ...Object.keys(newUserFormModel().details).map((key) => [key, `details.${key}`]),
]) as Record<string, string>;
