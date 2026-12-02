import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnBannerHarness, TnButtonHarness, TnCheckboxHarness,
} from '@truenas/ui-components';
import { when } from 'jest-when';
import { of, throwError } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { HardwareType } from 'app/enums/hardware-type.enum';
import { JobState } from 'app/enums/job-state.enum';
import { MailSecurity } from 'app/enums/mail-security.enum';
import { WINDOW } from 'app/helpers/window.helper';
import { MailConfig, MailOauthConfig } from 'app/interfaces/mail-config.interface';
import { OauthMessage } from 'app/interfaces/oauth-message.interface';
import { User } from 'app/interfaces/user.interface';
import { OauthButtonComponent } from 'app/modules/buttons/oauth-button/oauth-button.component';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';
import { EmailFormComponent } from './email-form.component';

const fakeEmailConfig: MailConfig = {
  id: 1,
  fromemail: 'from@ixsystems.com',
  fromname: 'John Smith',
  oauth: {},
  outgoingserver: 'smtp.gmail.com',
  pass: '12345678',
  port: 587,
  security: MailSecurity.Tls,
  validate_certificate: true,
  smtp: true,
  user: 'authuser@ixsystems.com',
};

describe('EmailFormComponent', () => {
  let spectator: Spectator<EmailFormComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;
  let api: ApiService;

  const fieldLabels: Record<string, string> = {
    fromemail: 'From Email',
    fromname: 'From Name',
    outgoingserver: 'Outgoing Mail Server',
    port: 'Mail Server Port',
    security: 'Security',
    user: 'Username',
    pass: 'Password',
  };
  const checkboxLabels: Record<string, string> = {
    smtp: 'SMTP Authentication',
    validate_certificate: 'Validate the SMTP server certificate',
  };
  const getField = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: fieldLabels[name] }),
  );
  const getCheckbox = (name: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: checkboxLabels[name] }),
  );

  // pattern to click a footer action borrowed from:
  // src/app/pages/system/alert-service/alert-service/alert-service.component.spec.ts
  const clickSendTestMail = (): void => {
    spectator.component.footerActions[0].onClick();
    spectator.detectChanges();
  };

  const createComponent = createComponentFactory({
    component: EmailFormComponent,
    imports: [
      OauthButtonComponent,
    ],
    providers: [
      provideMockStore({
        initialState: {
          systemInfo: {
            systemInfo: { hostname: 'host.truenas.com' },
            entitlementFacts: { hardware_type: HardwareType.Community, license_type: null },
            isIxHardware: false,
            buildYear: 2024,
          },
        },
        selectors: [
          { selector: selectSystemInfo, value: { hostname: 'host.truenas.com' } },
        ],
      }),
      mockApi([
        mockCall('mail.local_administrator_email', 'authuser@ixsystems.com'),
        mockCall('mail.update', null),
        mockQuery('user.query', [
          { email: 'root@truenas.com' },
        ] as User[] as unknown as WebUiQueryEntity<'user.query'>[]),
        mockJob('mail.send', { state: JobState.Success }),
      ]),
      mockProvider(DialogService, {
        jobDialog: () => ({
          afterClosed: () => of(null),
        }),
      }),
      ...ixFormTestingProviders(),
      mockAuth(),
      mockWindow({
        open: jest.fn(),
        location: {
          toString: () => 'http://truenas.com/system/email',
        } as Location,
        addEventListener: jest.fn((_, listener: EventListener) => {
          listener({
            data: {
              oauth_portal: true,
              result: {
                refresh_token: 'new_token',
                client_secret: 'new_secret',
                client_id: 'new_client_id',
              },
            },
          } as OauthMessage<MailOauthConfig>);
        }),
        removeEventListener: jest.fn(),
      }),
    ],
  });

  describe('form checks', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { config: fakeEmailConfig } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('checks if root email is set when Send Test Mail is pressed and shows a warning if it\'s not', async () => {
      spectator.inject(MockApiService).mockCall('mail.local_administrator_email', null);

      clickSendTestMail();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('mail.local_administrator_email');
      expect(spectator.inject(DialogService).info).toHaveBeenCalledWith(
        'Email',
        'No email address is set for root user or any other local administrator. Please configure such an email address first.',
      );
    });

    it('opens new window with OAuth page when user presses Log In To Gmail', async () => {
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Gmail' }));
      await logInButton.click();

      const window = spectator.inject<Window>(WINDOW);
      expect(window.open).toHaveBeenCalledWith(
        'https://truenas.com/oauth/gmail?origin=http%3A%2F%2Ftruenas.com%2Fsystem%2Femail',
        '_blank',
        'width=640,height=480',
      );
      expect(window.addEventListener).toHaveBeenCalledWith(
        'message',
        expect.any(Function),
        false,
      );
    });

    it('calls removeEventListener when gmail oAuth callback is called', async () => {
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Gmail' }));
      await loginButton.click();

      expect(spectator.inject<Window>(WINDOW).removeEventListener)
        .toHaveBeenCalledWith('message', expect.any(Function), false);
    });

    it('does not count switching the send method alone as an unsaved change', async () => {
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      expect(spectator.component.hasUnsavedChanges()).toBe(false);
    });

    it('enables Save button after switching from SMTP to Gmail and completing OAuth', async () => {
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      expect(spectator.component.canSubmit()).toBe(false);

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Gmail' }));
      await logInButton.click();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('saves Gmail Oauth config when user authorizes via Gmail and saves the form', async () => {
      await (await getField('fromemail')).setValue('newfrom@ixsystems.com');
      await (await getField('fromname')).setValue('Johnny');
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Gmail' }));
      await logInButton.click();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [{
        fromemail: 'newfrom@ixsystems.com',
        fromname: 'Johnny',
        oauth: {
          client_id: 'new_client_id',
          client_secret: 'new_secret',
          refresh_token: 'new_token',
          provider: 'gmail',
        },
      }]);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Email settings updated.',
      );
    });

    it('sends test email with Gmail Oauth config when Gmail used and Send Test Mail is pressed', async () => {
      await form.fillForm({ 'Send Mail Method': 'GMail OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Gmail' }));
      await logInButton.click();

      clickSendTestMail();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'mail.send',
        [
          {
            subject: 'Test Message',
            text: 'This is a test message from TrueNAS Community Edition.',
          },
          {
            fromemail: 'from@ixsystems.com',
            fromname: 'John Smith',
            oauth: {
              client_id: 'new_client_id',
              client_secret: 'new_secret',
              refresh_token: 'new_token',
              provider: 'gmail',
            },
          },
        ],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Test email sent.',
      );
    });

    it('opens new window with OAuth page when user presses Log In To Outlook', async () => {
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Outlook' }));
      await logInButton.click();

      const window = spectator.inject<Window>(WINDOW);
      expect(window.open).toHaveBeenCalledWith(
        'https://www.truenas.com/oauth/outlook?origin=http%3A%2F%2Ftruenas.com%2Fsystem%2Femail',
        '_blank',
        'width=640,height=480',
      );
      expect(window.addEventListener).toHaveBeenCalledWith(
        'message',
        expect.any(Function),
        false,
      );
    });

    it('disables Save button when no From Email is provided for Outlook OAuth', async () => {
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });
      await (await getField('fromemail')).setValue('');
      spectator.detectChanges();

      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('calls removeEventListener when outlook oAuth callback is called', async () => {
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });

      const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Outlook' }));
      await loginButton.click();

      expect(spectator.inject<Window>(WINDOW).removeEventListener)
        .toHaveBeenCalledWith('message', expect.any(Function), false);
    });

    it('saves Outlook Oauth config when user authorizes via Outlook and saves the form', async () => {
      await (await getField('fromemail')).setValue('newfrom@ixsystems.com');
      await (await getField('fromname')).setValue('Johnny');
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Outlook' }));
      await logInButton.click();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [{
        fromemail: 'newfrom@ixsystems.com',
        fromname: 'Johnny',
        outgoingserver: 'smtp-mail.outlook.com',
        port: 587,
        security: 'TLS',
        validate_certificate: true,
        oauth: {
          client_id: 'new_client_id',
          client_secret: 'new_secret',
          refresh_token: 'new_token',
          provider: 'outlook',
        },
      }]);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Email settings updated.',
      );
    });

    it('sends test email with Outlook Oauth config when Outlook used and Send Test Mail is pressed', async () => {
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Outlook' }));
      await logInButton.click();

      clickSendTestMail();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'mail.send',
        [
          {
            subject: 'Test Message',
            text: 'This is a test message from TrueNAS Community Edition.',
          },
          {
            fromemail: 'from@ixsystems.com',
            fromname: 'John Smith',
            outgoingserver: 'smtp-mail.outlook.com',
            port: 587,
            security: 'TLS',
            validate_certificate: true,
            oauth: {
              client_id: 'new_client_id',
              client_secret: 'new_secret',
              refresh_token: 'new_token',
              provider: 'outlook',
            },
          },
        ],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Test email sent.',
      );
    });
  });

  describe('SMTP config', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { config: fakeEmailConfig } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('saves SMTP config when form is filled and Save is pressed', async () => {
      await (await getField('fromemail')).setValue('newfrom@ixsystems.com');
      await (await getField('fromname')).setValue('Jeremy');
      await (await getField('outgoingserver')).setValue('smtp.ixsystems.com');
      await (await getField('port')).setValue('21');
      await (await getField('security')).setValue('SSL (Implicit TLS)');
      await (await getCheckbox('smtp')).uncheck();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [{
        fromemail: 'newfrom@ixsystems.com',
        fromname: 'Jeremy',
        oauth: null,
        outgoingserver: 'smtp.ixsystems.com',
        port: 21,
        security: MailSecurity.Ssl,
        validate_certificate: true,
        smtp: false,
      }]);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Email settings updated.',
      );
    });

    it('loads and shows current SMTP config when SMTP is selected', async () => {
      expect(await (await getField('fromemail')).getValue()).toBe('from@ixsystems.com');
      expect(await (await getField('fromname')).getValue()).toBe('John Smith');
      expect(await (await getField('outgoingserver')).getValue()).toBe('smtp.gmail.com');
      expect(await (await getField('port')).getValue()).toBe('587');
      expect(await (await getField('security')).getValue()).toBe('TLS (STARTTLS)');
      expect(await (await getCheckbox('smtp')).isChecked()).toBe(true);
      expect(await (await getField('pass')).getValue()).toBe('12345678');
      expect(await (await getField('user')).getValue()).toBe('authuser@ixsystems.com');
    });

    it('sends test email with SMTP settings when SMTP form is used and Send Test Mail is pressed', async () => {
      clickSendTestMail();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith(
        'mail.send',
        [
          {
            subject: 'Test Message',
            text: 'This is a test message from TrueNAS Community Edition.',
          },
          {
            fromemail: 'from@ixsystems.com',
            fromname: 'John Smith',
            oauth: null,
            outgoingserver: 'smtp.gmail.com',
            pass: '12345678',
            port: 587,
            security: MailSecurity.Tls,
            validate_certificate: true,
            smtp: true,
            user: 'authuser@ixsystems.com',
          },
        ],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'Test email sent.',
      );
    });

    it('shows Validate Certificate checked for an encrypted connection and hides it for Plain', async () => {
      expect(await (await getCheckbox('validate_certificate')).isChecked()).toBe(true);
      expect(await (await getCheckbox('validate_certificate')).getLabelText())
        .toBe('Validate the SMTP server certificate');

      await (await getField('security')).setValue('Plain (No Encryption)');

      expect(await loader.getAllHarnesses(
        TnCheckboxHarness.with({ label: checkboxLabels['validate_certificate'] }),
      )).toHaveLength(0);
    });

    it('warns and saves validate_certificate as false when certificate validation is turned off', async () => {
      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);

      await (await getCheckbox('validate_certificate')).uncheck();

      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Certificate validation is disabled.');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [
        expect.objectContaining({ validate_certificate: false }),
      ]);
    });

    it('blocks Save on a From Email middleware would refuse', async () => {
      await (await getField('fromemail')).setValue('root@localhost');

      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('requires the port only with SMTP authentication', async () => {
      await (await getField('port')).setValue('');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getCheckbox('smtp')).uncheck();
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('hides the warning when security is switched to Plain', async () => {
      await (await getCheckbox('validate_certificate')).uncheck();
      await (await getField('security')).setValue('Plain (No Encryption)');

      expect(await loader.getAllHarnesses(TnBannerHarness)).toHaveLength(0);
    });
  });

  describe('middleware without validate_certificate', () => {
    const legacyEmailConfig: MailConfig = { ...fakeEmailConfig };
    delete legacyEmailConfig.validate_certificate;

    beforeEach(async () => {
      spectator = createComponent({ props: { config: legacyEmailConfig } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('hides the option and leaves validate_certificate out of the saved SMTP config', async () => {
      expect(await loader.getAllHarnesses(
        TnCheckboxHarness.with({ label: checkboxLabels['validate_certificate'] }),
      )).toHaveLength(0);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [
        expect.not.objectContaining({ validate_certificate: expect.anything() }),
      ]);
    });

    it('leaves validate_certificate out of the saved Outlook config', async () => {
      await form.fillForm({ 'Send Mail Method': 'Outlook OAuth' });

      const logInButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Outlook' }));
      await logInButton.click();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('mail.update', [
        expect.not.objectContaining({ validate_certificate: expect.anything() }),
      ]);
      expect(api.call).toHaveBeenCalledWith('mail.update', [
        expect.objectContaining({ security: 'TLS', outgoingserver: 'smtp-mail.outlook.com' }),
      ]);
    });
  });

  describe('Gmail OAuth', () => {
    const fakeGmailEmailConfig = {
      ...fakeEmailConfig,
      oauth: {
        client_id: 'client_id',
        client_secret: 'secret',
        refresh_token: 'token',
        provider: 'gmail',
      },
    };

    beforeEach(async () => {
      spectator = createComponent({ props: { config: fakeGmailEmailConfig as MailConfig } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('shows current Gmail config when Gmail is set', async () => {
      expect(await (await getField('fromemail')).getValue()).toBe('from@ixsystems.com');
      expect(await (await getField('fromname')).getValue()).toBe('John Smith');
      expect(spectator.query('.oauth-message')).toHaveText('Gmail credentials have been applied.');
    });

    it('has Save button enabled when Gmail config is loaded', () => {
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('opened from alerts panel without data', () => {
    describe('with Gmail config', () => {
      const fakeGmailConfig = {
        ...fakeEmailConfig,
        oauth: {
          client_id: 'client_id',
          client_secret: 'secret',
          refresh_token: 'token',
          provider: 'gmail',
        },
      } as MailConfig;

      beforeEach(async () => {
        spectator = createComponent({ detectChanges: false });
        spectator.inject(MockApiService).mockCall('mail.config', fakeGmailConfig);
        spectator.detectChanges();
        loader = TestbedHarnessEnvironment.loader(spectator.fixture);
        form = await loader.getHarness(IxFormHarness);
      });

      it('fetches email config from API and shows Gmail config with Save enabled', async () => {
        expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('mail.config');

        expect(await (await getField('fromemail')).getValue()).toBe('from@ixsystems.com');
        expect(await (await getField('fromname')).getValue()).toBe('John Smith');
        expect(spectator.query('.oauth-message')).toHaveText('Gmail credentials have been applied.');

        expect(spectator.component.canSubmit()).toBe(true);
      });
    });

    describe('with SMTP config', () => {
      beforeEach(async () => {
        spectator = createComponent({ detectChanges: false });
        spectator.inject(MockApiService).mockCall('mail.config', fakeEmailConfig);
        spectator.detectChanges();
        await spectator.fixture.whenStable();
        spectator.detectComponentChanges();
        loader = TestbedHarnessEnvironment.loader(spectator.fixture);
        form = await loader.getHarness(IxFormHarness);
        api = spectator.inject(ApiService);
      });

      it('fetches email config from API and shows SMTP config', async () => {
        expect(api.call).toHaveBeenCalledWith('mail.config');

        expect(await (await getField('fromemail')).getValue()).toBe('from@ixsystems.com');
        expect(await (await getField('fromname')).getValue()).toBe('John Smith');
        expect(await (await getField('outgoingserver')).getValue()).toBe('smtp.gmail.com');
        expect(await (await getField('port')).getValue()).toBe('587');
        expect(await (await getField('security')).getValue()).toBe('TLS (STARTTLS)');
        expect(await (await getCheckbox('smtp')).isChecked()).toBe(true);
        expect(await (await getField('pass')).getValue()).toBe('12345678');
        expect(await (await getField('user')).getValue()).toBe('authuser@ixsystems.com');
      });

      it('saves SMTP config when form is filled and Save is pressed', async () => {
        await (await getField('fromemail')).setValue('newfrom@ixsystems.com');
        await (await getField('fromname')).setValue('Jeremy');

        spectator.component.submit();
        await spectator.fixture.whenStable();

        expect(api.call).toHaveBeenCalledWith('mail.update', [{
          fromemail: 'newfrom@ixsystems.com',
          fromname: 'Jeremy',
          oauth: null,
          outgoingserver: 'smtp.gmail.com',
          port: 587,
          security: MailSecurity.Tls,
          validate_certificate: true,
          smtp: true,
          user: 'authuser@ixsystems.com',
          pass: '12345678',
        }]);
      });
    });
  });

  describe('opened from alerts panel with API error', () => {
    it('shows error modal and keeps form open when mail.config request fails', () => {
      spectator = createComponent({ detectChanges: false });
      const closeSpy = jest.spyOn(spectator.component.closed, 'emit');

      when(spectator.inject(MockApiService).call)
        .calledWith('mail.config')
        .mockReturnValue(throwError(() => new Error('Connection error')));

      spectator.detectChanges();

      expect(closeSpy).not.toHaveBeenCalled();
    });
  });

  describe('Outlook OAuth', () => {
    const fakeOutlookEmailConfig = {
      ...fakeEmailConfig,
      oauth: {
        client_id: 'client_id',
        client_secret: 'secret',
        refresh_token: 'token',
        provider: 'outlook',
      },
    };

    beforeEach(async () => {
      spectator = createComponent({ props: { config: fakeOutlookEmailConfig as MailConfig } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('shows current Outlook config when Outlook is set', async () => {
      expect(await (await getField('fromemail')).getValue()).toBe('from@ixsystems.com');
      expect(await (await getField('fromname')).getValue()).toBe('John Smith');
      expect(spectator.query('.oauth-message')).toHaveText('Outlook credentials have been applied.');
    });
  });
});
