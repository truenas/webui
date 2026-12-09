import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { allCommands } from 'app/constants/all-commands.constant';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, settleApi } from 'app/core/testing/utils/mock-api.utils';
import { Role } from 'app/enums/role.enum';
import { Choices } from 'app/interfaces/choices.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { UserFormStore, UserStigPasswordOption } from 'app/pages/credentials/users/user-form/user.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

describe('UserFormStore', () => {
  let spectator: SpectatorService<UserFormStore>;
  const createComponent = createServiceFactory({
    service: UserFormStore,
    providers: [
      mockApi([
        mockCall('system.security.config', {
          enable_gpos_stig: false,
        } as unknown as CallResponse<WebUiApiDirectory, 'system.security.config'>),
        mockCall('user.get_next_uid', 1004),
        mockCall('user.create', { id: 1000 } as CallResponse<WebUiApiDirectory, 'user.create'>),
        mockCall('user.update', { id: 1000 } as CallResponse<WebUiApiDirectory, 'user.update'>),
        mockCall('user.shell_choices', {
          '/usr/bin/bash': 'bash',
          '/usr/bin/zsh': 'zsh',
        } as Choices),
      ]),
      mockProvider(ErrorHandlerService),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
  });

  it('checks initial value', () => {
    expect(spectator.service.isStigMode()).toBe(false);
    expect(spectator.service.homeEditorOpen()).toBe(false);
    expect(spectator.service.homeModeLocked()).toBe(false);
    expect(spectator.service.setupDetails()).toEqual({
      homeModeOldValue: '',
      role: null,
      stigPassword: UserStigPasswordOption.DisablePassword,
    });
  });

  it('checks payload on submit', () => {
    spectator.service.loadStigMode();
    spectator.service.createUser({
      username: 'operator',
      full_name: 'Operator',
      group: 1001,
      password: 'password123',
      email: 'operator@truenas.local',
      shell: '/usr/bin/zsh',
      smb: true,
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.create', [{
      full_name: 'Operator',
      password: 'password123',
      email: 'operator@truenas.local',
      shell: '/usr/bin/zsh',
      group: 1001,
      smb: true,
      sudo_commands: [],
      sudo_commands_nopasswd: [],
      uid: null,
      username: 'operator',
    }]);
  });

  it('checks payload on edit user', () => {
    spectator.service.loadStigMode();
    spectator.service.updateUser(1000, {
      uid: 1004,
      username: 'test',
      full_name: 'Test User',
      home: '/home/test',
      shell: '/usr/bin/bash',
      smb: true,
      webshare: false,
      ssh_password_enabled: true,
      password_disabled: false,
      sudo_commands_nopasswd: ['rm -rf /'],
      sudo_commands: [allCommands],
      group: 101,
      groups: [101],
    });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.update', [1000, {
      full_name: 'Test User',
      home: '/home/test',
      shell: '/usr/bin/bash',
      smb: true,
      webshare: false,
      group: 101,
      groups: [101],
      ssh_password_enabled: true,
      password_disabled: false,
      sudo_commands: [allCommands],
      sudo_commands_nopasswd: ['rm -rf /'],
      uid: 1004,
      username: 'test',
    }]);
  });

  describe('STIG mode', () => {
    it('should return correct isStigMode value', () => {
      spectator.service.loadStigMode();
      expect(spectator.service.isStigMode()).toBe(false);
    });

    it('turns isStigMode on when the system runs in STIG mode', async () => {
      spectator.inject(MockApiService).mockCall('system.security.config', {
        enable_gpos_stig: true,
      } as unknown as CallResponse<WebUiApiDirectory, 'system.security.config'>);

      spectator.service.loadStigMode();
      await settleApi();

      expect(spectator.service.isStigMode()).toBe(true);
    });

    it('logs a failed STIG lookup instead of opening an error modal, and stays non-STIG', async () => {
      spectator.inject(MockApiService).mockCallError('system.security.config');

      spectator.service.loadStigMode();
      await settleApi();

      const errorHandler = spectator.inject(ErrorHandlerService);
      expect(errorHandler.handleError).toHaveBeenCalled();
      expect(errorHandler.showErrorModal).not.toHaveBeenCalled();
      expect(spectator.service.isStigMode()).toBe(false);
    });
  });

  describe('updateSetupDetails', () => {
    it('should update setup details partially', () => {
      spectator.service.updateSetupDetails({
        homeModeOldValue: '755',
      });

      expect(spectator.service.setupDetails().homeModeOldValue).toBe('755');
      // Other fields should remain unchanged
      expect(spectator.service.setupDetails().stigPassword).toBe(UserStigPasswordOption.DisablePassword);
    });

    it('should update homeModeOldValue', () => {
      spectator.service.updateSetupDetails({
        homeModeOldValue: '755',
      });

      expect(spectator.service.homeModeOldValue()).toBe('755');
    });

    it('should update role', () => {
      spectator.service.updateSetupDetails({
        role: 'readonly_admin' as Role,
      });

      expect(spectator.service.role()).toBe('readonly_admin');
    });

    it('should update stigPassword option', () => {
      spectator.service.updateSetupDetails({
        stigPassword: UserStigPasswordOption.OneTimePassword,
      });

      expect(spectator.service.setupDetails().stigPassword).toBe(UserStigPasswordOption.OneTimePassword);
    });
  });

  describe('createUser with STIG mode', () => {
    it('should create user with disabled password in STIG mode', () => {
      spectator.service.loadStigMode();
      spectator.service.updateSetupDetails({
        stigPassword: UserStigPasswordOption.DisablePassword,
      });
      spectator.service.createUser({
        username: 'operator',
        full_name: 'Operator',
        password_disabled: true,
      });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.create', [{
        full_name: 'Operator',
        password: null,
        password_disabled: true,
        sudo_commands: [],
        sudo_commands_nopasswd: [],
        uid: null,
        username: 'operator',
      }]);
    });

    it('should create user with one-time password in STIG mode', () => {
      spectator.service.loadStigMode();
      spectator.service.updateSetupDetails({
        stigPassword: UserStigPasswordOption.OneTimePassword,
      });
      spectator.service.createUser({
        username: 'operator',
        full_name: 'Operator',
      });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.create', [{
        full_name: 'Operator',
        password: null,
        random_password: true,
        sudo_commands: [],
        sudo_commands_nopasswd: [],
        uid: null,
        username: 'operator',
      }]);
    });
  });

  describe('updateUser with home_create', () => {
    it('should make two API calls when home_create is true', async () => {
      spectator.service.loadStigMode();
      spectator.service.updateUser(1000, {
        username: 'test',
        home: '/mnt/tank/home/test',
        home_create: true,
        shell: '/usr/bin/bash',
      }).subscribe();
      await settleApi();

      // First call to create home directory
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.update', [1000, {
        home_create: true,
        home: '/mnt/tank/home/test',
      }]);

      // Second call should update user without home_create
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.update', [1000, {
        username: 'test',
        shell: '/usr/bin/bash',
      }]);
    });

    it('should make single API call when home_create is false', () => {
      spectator.service.loadStigMode();
      spectator.service.updateUser(1000, {
        username: 'test',
        home: '/mnt/tank/home/test',
        shell: '/usr/bin/bash',
      }).subscribe();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('user.update', [1000, {
        username: 'test',
        home: '/mnt/tank/home/test',
        shell: '/usr/bin/bash',
      }]);
    });
  });

  describe('isNewUser signal', () => {
    it('should be true by default', () => {
      expect(spectator.service.isNewUser()).toBe(true);
    });

    it('should be settable', () => {
      spectator.service.isNewUser.set(false);
      expect(spectator.service.isNewUser()).toBe(false);
    });
  });
});
