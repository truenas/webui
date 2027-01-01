import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { of } from 'rxjs';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Direction } from 'app/enums/direction.enum';
import { RsyncMode } from 'app/enums/rsync-mode.enum';
import { KeychainCredential } from 'app/interfaces/keychain-credential.interface';
import { RsyncTask } from 'app/interfaces/rsync-task.interface';
import { User } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  SshCredentialsSelectComponent,
} from 'app/modules/forms/custom-selects/ssh-credentials-select/ssh-credentials-select.component';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { TooltipHarness } from 'app/modules/tooltip/tooltip.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { UserService } from 'app/services/user.service';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';
import { RsyncTaskFormComponent } from './rsync-task-form.component';

describe('RsyncTaskFormComponent', () => {
  const existingTask = {
    path: '/mnt/x/oooo',
    user: 'root',
    direction: Direction.Push,
    desc: 'My rsync task',

    mode: RsyncMode.Module,
    remotehost: 'pentagon.gov',
    remotemodule: 'module',

    schedule: {
      minute: '0', hour: '*', dom: '*', month: '*', dow: '*',
    },
    recursive: true,
    enabled: true,

    times: true,
    compress: true,
    archive: false,
    delete: false,
    quiet: true,
    preserveperm: false,
    preserveattr: false,
    delayupdates: true,
    extra: ['param=value'],
  } as RsyncTask;

  const slideInRef: SlideInRef<RsyncTask | undefined, unknown> = {
    close: jest.fn(),
    getData: jest.fn((): undefined => undefined),
    requireConfirmationWhen: jest.fn(),
  };

  let spectator: Spectator<RsyncTaskFormComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;
  const createComponent = createComponentFactory({
    component: RsyncTaskFormComponent,
    imports: [
      ReactiveFormsModule,
      SshCredentialsSelectComponent,
    ],
    providers: [
      mockProvider(LocaleService, {
        getShortTimeFormat: () => 'HH:mm',
        timezone: 'America/New_York',
      }),
      mockAuth(),
      mockApi([
        mockCall('rsynctask.create', existingTask),
        mockCall('rsynctask.update', existingTask),
        mockCall('keychaincredential.query', [
          { id: 1, name: 'ssh01' },
          { id: 2, name: 'ssh02' },
        ] as KeychainCredential[]),
      ]),
      mockProvider(SlideIn, {
        open: jest.fn(() => of()),
      }),
      mockProvider(FilesystemService),
      mockProvider(UserService, {
        userQueryDsCache: () => of([
          { username: 'root' },
          { username: 'steven' },
        ] as User[]),
        getUserByName: (username: string) => of({ username } as User),
        getUserByNameCached: (username: string) => of({ username } as User),
      }),
      mockProvider(DialogService),
      provideMockStore({
        selectors: [
          {
            selector: selectTimezone,
            value: 'America/New_York',
          },
        ],
      }),
      mockProvider(SlideInRef, slideInRef),
    ],
  });

  describe('adds a new rsync task', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('adds a new rsync task when new form is saved', async () => {
      await form.fillForm({
        Path: '/mnt/new',
        User: 'steven',
        Direction: 'Pull',
        Description: 'My new task',

        'Remote Host': 'pentagon.gov',
        'Rsync Mode': 'Module',
        'Remote Module Name': 'module',

        Schedule: '0 2 * * *',
        Recursive: false,
        Enabled: true,

        Times: false,
        Compress: true,
        Archive: false,
        Delete: true,
        Quiet: true,
        'Preserve Permissions': true,
        'Preserve Extended Attributes': false,
        'Delay Updates': false,
        'Auxiliary Parameters': ['param=newValue'],
      });

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.create', [{
        archive: false,
        compress: true,
        delayupdates: false,
        delete: true,
        desc: 'My new task',
        direction: Direction.Pull,
        enabled: true,
        extra: ['param=newValue'],
        mode: RsyncMode.Module,
        path: '/mnt/new',
        preserveattr: false,
        preserveperm: true,
        quiet: true,
        recursive: false,
        remotehost: 'pentagon.gov',
        remotemodule: 'module',
        ssh_credentials: null,
        schedule: {
          dom: '*', dow: '*', hour: '2', minute: '0', month: '*',
        },
        times: false,
        user: 'steven',
      }]);
      expect(slideInRef.close).toHaveBeenCalledWith({ response: existingTask });
    });

    // NAS-143522: the panel opened with "User is required" already in red, before the user
    // had reached the field. Errors must wait for the control to be dirty or touched.
    it('shows no validation errors before the user interacts with the form', async () => {
      const errors = await parallel(() => spectator.queryAll('ix-errors .form-error')
        .map((element) => Promise.resolve(element.textContent?.trim())));

      expect(errors.filter(Boolean)).toEqual([]);
      expect(spectator.component.form.controls.user.touched).toBe(false);
      expect(spectator.component.form.controls.user.dirty).toBe(false);
    });

    // NAS-143522: the help bubbles rendered with runs of blank space mid-sentence, from
    // line-continuation indentation baked into the helptext strings.
    it('renders help text without whitespace artifacts', async () => {
      const tooltips = await loader.getAllHarnesses(TooltipHarness);
      const messages = await parallel(() => tooltips.map((tooltip) => tooltip.getMessage()));

      expect(messages.length).toBeGreaterThan(0);
      expect(messages.filter((message) => /\s{2}|\n/.test(message))).toEqual([]);
    });
  });

  describe('edits rsync task', () => {
    beforeEach(async () => {
      spectator = createComponent({
        providers: [
          mockProvider(SlideInRef, { ...slideInRef, getData: jest.fn(() => ({ ...existingTask, id: 1 })) }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('shows values for an existing rsync task when it is open for edit', async () => {
      const values = await form.getValues();

      expect(values).toEqual({
        Path: '/mnt/x/oooo',
        User: 'root',
        Direction: 'Push',
        Description: 'My rsync task',

        'Remote Host': 'pentagon.gov',
        'Rsync Mode': 'Module',
        'Remote Module Name': 'module',

        Schedule: 'Hourly At the start of each hour',
        Recursive: true,
        Enabled: true,

        Times: true,
        Compress: true,
        Archive: false,
        Delete: false,
        Quiet: true,
        'Preserve Permissions': false,
        'Preserve Extended Attributes': false,
        'Delay Updates': true,
        'Auxiliary Parameters': ['param=value'],
      });
    });

    it('saves updated rsync task when form opened for edit is saved', async () => {
      await form.fillForm({
        Path: '/mnt/new',
        Direction: 'Push',

        Times: false,
        Compress: false,
        'Delay Updates': true,
      });

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.update', [
        1,
        {
          ...existingTask,
          path: '/mnt/new',
          direction: Direction.Push,
          ssh_credentials: null,
          times: false,
          compress: false,
          delayupdates: true,
        },
      ]);
      expect(slideInRef.close).toHaveBeenCalledWith({ response: existingTask });
    });

    it('shows SSH fields and saves them when Rsync Mode is SSH and Connect using SSH private key stored in user\'s home directory', async () => {
      await form.fillForm(
        {
          'Rsync Mode': 'SSH',
          'Remote SSH Port': 45,
          'Remote Path': '/mnt/path',
          'Validate Remote Path': true,
        },
      );

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      const existingTaskWithoutModule = { ...existingTask };
      delete existingTaskWithoutModule.remotemodule;

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.update', [
        1,
        {
          ...existingTaskWithoutModule,
          mode: RsyncMode.Ssh,
          remoteport: 45,
          remotepath: '/mnt/path',
          ssh_keyscan: false,
          validate_rpath: true,
          ssh_credentials: null,
        },
      ]);
    });

    it('shows SSH fields and saves them when Rsync Mode is SSH and Connect using SSH connection from the keychain', async () => {
      await form.fillForm(
        {
          'Rsync Mode': 'SSH',
          'Connect using:': 'SSH connection from the keychain',
          'SSH Connection': 'ssh01',
          'Remote Path': '/mnt/path',
        },
      );

      const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
      await saveButton.click();

      const existingTaskWithoutModule = { ...existingTask };
      delete existingTaskWithoutModule.remotemodule;

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('rsynctask.update', [
        1,
        {
          ...existingTaskWithoutModule,
          mode: RsyncMode.Ssh,
          ssh_credentials: 1,
          remotehost: null,
          remoteport: null,
          remotepath: '/mnt/path',
          validate_rpath: true,
        },
      ]);
    });
  });
});
