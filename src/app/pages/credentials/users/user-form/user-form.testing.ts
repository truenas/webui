import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import { TnDialog } from '@truenas/ui-components';
import { of } from 'rxjs';
import { allCommands } from 'app/constants/all-commands.constant';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Choices } from 'app/interfaces/choices.interface';
import { SystemInfo } from 'app/interfaces/system-info.interface';
import { User, UserFormPreset } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { selectUsers } from 'app/pages/credentials/users/store/user.selectors';
import { UserFormComponent } from 'app/pages/credentials/users/user-form/user-form.component';
import { UserFormModel } from 'app/pages/credentials/users/user-form/user-form.model';
import { UserFormStore } from 'app/pages/credentials/users/user-form/user.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';

/**
 * The user form's sections render groups of one model the form owns, so their specs mount the whole form:
 * a section on its own has no tree to bind. This is the setup they share.
 */

/** A local, mutable user with shell access, sudo, a real home, and a primary plus two auxiliary groups. */
export const mockEditUser = {
  id: 69,
  uid: 1004,
  username: 'test',
  home: '/home/test',
  shell: '/usr/bin/bash',
  full_name: 'test',
  builtin: false,
  smb: true,
  webshare: false,
  ssh_password_enabled: false,
  password_disabled: false,
  locked: false,
  sudo_commands_nopasswd: ['/usr/bin/rm'],
  sudo_commands: [allCommands],
  email: null,
  sshpubkey: null,
  group: {
    id: 101,
    bsdgrp_group: 'test-group',
  },
  groups: [101, 102, 103],
  roles: [],
  immutable: false,
} as User;

export const userFormFactory = createComponentFactory({
  component: UserFormComponent,
  providers: [
    ...ixFormTestingProviders(),
    mockAuth(),
    mockApi([
      mockQuery('group.query', [
        { id: 101, group: 'test-group' },
        { id: 102, group: 'test-group-2' },
        { id: 103, group: 'test-group-3' },
        { id: 40, group: 'builtin_administrators' },
      ] as unknown as WebUiQueryEntity<'group.query'>[]),
      mockCall('user.shell_choices', {
        '/usr/sbin/nologin': 'nologin',
        '/usr/bin/bash': 'bash',
        '/usr/bin/zsh': 'zsh',
      } as Choices),
      mockQuery('sharing.smb.query', []),
      mockCall('filesystem.stat', {
        mode: 16832,
      } as unknown as CallResponse<WebUiApiDirectory, 'filesystem.stat'>),
      mockCall('user.create', { id: 70, username: 'new-user' } as unknown as CallResponse<WebUiApiDirectory, 'user.create'>),
      mockCall('user.update', { id: 69, username: 'test' } as unknown as CallResponse<WebUiApiDirectory, 'user.update'>),
      mockCall('system.security.config', {
        enable_gpos_stig: false,
      } as unknown as CallResponse<WebUiApiDirectory, 'system.security.config'>),
      mockCall('auth.generate_onetime_password', 'one-time-secret'),
    ]),
    mockProvider(TnDialog),
    mockProvider(ErrorHandlerService),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
    }),
    mockProvider(SnackbarService),
    mockProvider(FilesystemService),
    provideTnFormFieldErrors(),
    provideMockStore({
      selectors: [
        { selector: selectUsers, value: [] },
        { selector: selectSystemInfo, value: { version: '28.0.0-BETA.1' } as SystemInfo },
      ],
    }),
  ],
});

export interface UserFormTestbed {
  spectator: Spectator<UserFormComponent>;
  loader: HarnessLoader;
  /** The form's model, read off its field tree. */
  model: () => UserFormModel;
  /** The form's field tree, for the field state (disabled, errors) a harness cannot read. */
  tree: () => FieldTree<UserFormModel>;
  /** The store the form provides for itself. */
  store: () => UserFormStore;
}

export async function setupUserForm(
  props: { editUser?: User; preset?: UserFormPreset } = {},
): Promise<UserFormTestbed> {
  // `ix-editable` scrolls its editor into view, which jsdom does not implement.
  Element.prototype.scrollIntoView = jest.fn();
  const spectator = userFormFactory({ props });
  const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  await spectator.fixture.whenStable();

  const tree = (): FieldTree<UserFormModel> => {
    return (spectator.component as unknown as { form: FieldTree<UserFormModel> }).form;
  };
  return {
    spectator,
    loader,
    tree,
    model: () => tree()().value(),
    store: () => spectator.fixture.debugElement.injector.get(UserFormStore),
  };
}

/** Waits out the form's debounced reactions (shell choices, role groups), which run on timers. */
export async function settleUserForm(spectator: Spectator<UserFormComponent>): Promise<void> {
  await new Promise((resolve) => {
    setTimeout(resolve, 350);
  });
  spectator.detectChanges();
  await spectator.fixture.whenStable();
}
