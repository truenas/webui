import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Cronjob } from 'app/interfaces/cronjob.interface';
import { User } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { IxUserComboboxHarness } from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { LocaleService } from 'app/modules/language/locale.service';
import { SchedulerHarness } from 'app/modules/scheduler/components/scheduler/scheduler.harness';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { CronFormComponent } from 'app/pages/system/advanced/cron/cron-form/cron-form.component';
import { PrincipalOption, UserDirectoryService } from 'app/services/user-directory.service';
import { UserService } from 'app/services/user.service';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

describe('CronFormComponent', () => {
  let spectator: Spectator<CronFormComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;
  let form: IxFormHarness;

  const existingCronJob = {
    id: 234,
    schedule: {
      dom: '12',
      dow: '1,2,3',
      hour: '*',
      minute: '30',
      month: '*',
    },
    description: 'Important cron job',
    enabled: true,
    command: 'ls -la',
    user: 'root',
  } as Cronjob;

  const getInput = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getRunAsUser = (): Promise<IxUserComboboxHarness> => loader.getHarness(
    IxUserComboboxHarness.with({ selector: 'ix-user-combobox' }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  // `ix-scheduler` renders a `tn-form-field` of its own under the same label, which shadows it in
  // `IxFormHarness`'s by-label index — so the scheduler is driven through its own harness, the way
  // `rsync-task-form` does. Only this harness accepts a raw crontab; the inner select offers presets.
  const getSchedule = (): Promise<SchedulerHarness> => loader.getHarness(
    SchedulerHarness.with({ label: 'Schedule' }),
  );

  const createComponent = createComponentFactory({
    component: CronFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockProvider(LocaleService, {
        getShortTimeFormat: () => 'HH:mm',
        timezone: 'America/New_York',
      }),
      mockProvider(DialogService),
      mockApi([
        mockCall('cronjob.create', null),
        mockCall('cronjob.update', null),
      ]),
      provideMockStore({
        selectors: [
          {
            selector: selectTimezone,
            value: 'America/New_York',
          },
        ],
      }),
      mockProvider(UserService, {
        userQueryDsCache: () => of([
          { username: 'root' },
          { username: 'steven' },
        ] as User[]),
        getUserByNameCached: (username: string) => of({ username } as User),
      }),
      mockProvider(UserDirectoryService, {
        pageSize: 50,
        queryUsers: () => of(['root', 'steven'].map((name) => ({
          label: ignoreTranslation(name), value: name,
        }) as PrincipalOption)),
        userExists: (name: string) => of(name !== 'ghost'),
      }),
      mockAuth(),
    ],
  });

  describe('adds new cron job', () => {
    beforeEach(async () => {
      spectator = createComponent();
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('adds a new cron job entry', async () => {
      await (await getInput('Description')).setValue('Final cron job');
      await (await getInput('Command')).setValue('rm -rf /');
      await (await getCheckbox('Hide Standard Output')).check();
      await (await getCheckbox('Hide Standard Error')).check();
      await (await getCheckbox('Enabled')).check();
      // `ix-user-combobox` is its own CVA, so IxFormHarness — which resolves
      // only ix-* controls — cannot reach it by label.
      await (await getRunAsUser()).setInputValue('root');
      await (await getRunAsUser()).blur();
      await (await getSchedule()).setValue('0 0 * * *');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cronjob.create', [{
        command: 'rm -rf /',
        description: 'Final cron job',
        enabled: true,
        schedule: {
          minute: '0',
          hour: '0',
          dom: '*',
          dow: '*',
          month: '*',
        },
        stderr: true,
        stdout: true,
        user: 'root',
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });

    it('marks a user the directory does not know, and blocks Save on it', async () => {
      jest.useFakeTimers();
      try {
        await (await getInput('Command')).setValue('ls');
        await (await getRunAsUser()).setInputValue('ghost');
        await (await getRunAsUser()).blur();
        jest.advanceTimersByTime(1000);
        await spectator.fixture.whenStable();
        spectator.detectChanges();

        expect(spectator.query('tn-form-field:has(ix-user-combobox)')).toHaveText('User "ghost" does not exist');
        expect(spectator.component.canSubmit()).toBe(false);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe('edits a cron job whose user no longer exists', () => {
    // Installed before the form loads: the existence check's debounce starts with the loaded user.
    beforeEach(() => {
      jest.useFakeTimers();
      spectator = createComponent({ props: { editCronjob: { ...existingCronJob, user: 'ghost' } } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    afterEach(() => jest.useRealTimers());

    /** Runs every debounce and lookup the form has queued, so the user check has its verdict. */
    async function settleChecks(): Promise<void> {
      for (let i = 0; i < 50 && jest.getTimerCount() > 0; i++) {
        await jest.advanceTimersByTimeAsync(100);
      }
      await spectator.fixture.whenStable();
      spectator.detectChanges();
    }

    it('still saves it as loaded, since only a user picked in the form is checked', async () => {
      await settleChecks();
      await (await getCheckbox('Enabled')).uncheck();
      await settleChecks();

      expect(spectator.query('tn-form-field:has(ix-user-combobox)')).not.toHaveText('does not exist');
      expect(spectator.component.canSubmit()).toBe(true);

      spectator.component.submit();
      await settleChecks();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cronjob.update', [234, expect.objectContaining({
        user: 'ghost',
        enabled: false,
      })]);
    });
  });

  describe('edits cron job', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { editCronjob: existingCronJob } });
      closedSpy = jest.spyOn(spectator.component.closed, 'emit');
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('shows existing values when cron form is opened to edit existing record', async () => {
      expect(await (await getInput('Description')).getValue()).toBe('Important cron job');
      expect(await (await getInput('Command')).getValue()).toBe('ls -la');
      expect(await (await getCheckbox('Hide Standard Output')).isChecked()).toBe(true);
      expect(await (await getCheckbox('Hide Standard Error')).isChecked()).toBe(false);
      expect(await (await getCheckbox('Enabled')).isChecked()).toBe(true);

      expect(await (await getRunAsUser()).getInputValue()).toBe('root');

      const values = await form.getValues();
      expect(values.Schedule).toBe(
        'Custom At 30 minutes past the hour, every hour, on day 12 of the month, and on Monday, Tuesday, and Wednesday',
      );
    });

    it('edits an existing cron job entry when it is open for editing', async () => {
      await (await getInput('Description')).setValue('Updated cron job');
      await (await getCheckbox('Enabled')).uncheck();
      await (await getSchedule()).setValue('* */2 * * 0-4');

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

      spectator.component.submit();
      await spectator.fixture.whenStable();

      spectator.detectChanges();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cronjob.update', [234, {
        command: 'ls -la',
        description: 'Updated cron job',
        enabled: false,
        schedule: {
          minute: '*',
          hour: '*/2',
          dom: '*',
          month: '*',
          dow: 'mon,tue,wed,thu,sun',
        },
        stderr: false,
        stdout: true,
        user: 'root',
      }]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });
});
