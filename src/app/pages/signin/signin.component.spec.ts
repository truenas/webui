import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import {
  byRole, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { TnCardComponent, TnIconHarness } from '@truenas/ui-components';
import { MockComponents } from 'ng-mocks';
import { BehaviorSubject, of } from 'rxjs';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { CopyrightLineComponent } from 'app/modules/layout/copyright-line/copyright-line.component';
import {
  DisconnectedMessageComponent,
} from 'app/pages/signin/disconnected-message/disconnected-message.component';
import {
  SetAdminPasswordFormComponent,
} from 'app/pages/signin/set-admin-password-form/set-admin-password-form.component';
import { SigninFormComponent } from 'app/pages/signin/signin-form/signin-form.component';
import { SigninComponent } from 'app/pages/signin/signin.component';
import { SigninStore } from 'app/pages/signin/store/signin.store';
import {
  TrueCommandStatusComponent,
} from 'app/pages/signin/true-command-status/true-command-status.component';
import { TokenLastUsedService } from 'app/services/token-last-used.service';
import { WebSocketStatusService } from 'app/services/websocket-status.service';

describe('SigninComponent', () => {
  let spectator: Spectator<SigninComponent>;
  const wasAdminSet = signal<boolean>(true);
  const canLogin = signal<boolean>(true);
  const isConnected$ = new BehaviorSubject<boolean>(true);
  const loginBanner = signal<string>('');
  const isTokenWithinTimeline$ = new BehaviorSubject<boolean>(true);
  const isLoading = signal<boolean>(false);
  const isLoggingIn = signal<boolean>(false);
  const isLoggingInWithQueryToken = signal<boolean>(false);
  const isReconnectAllowed$ = new BehaviorSubject<boolean>(false);
  const isFailoverRestart$ = new BehaviorSubject<boolean>(false);

  const createComponent = createComponentFactory({
    component: SigninComponent,
    imports: [
      MockComponents(
        SigninFormComponent,
        DisconnectedMessageComponent,
        SetAdminPasswordFormComponent,
        TrueCommandStatusComponent,
        CopyrightLineComponent,
      ),
    ],
    componentProviders: [
      mockProvider(SigninStore, {
        wasAdminSet,
        canLogin,
        loginBanner,
        isLoading,
        isLoggingIn,
        isLoggingInWithQueryToken,
        init: jest.fn(),
      }),
    ],
    providers: [
      mockProvider(DialogService, {
        fullScreenDialog: jest.fn(() => of()),
      }),
      mockProvider(AuthService, {
        hasAuthToken: true,
      }),
      mockProvider(TokenLastUsedService, {
        isTokenWithinTimeline$,
      }),
      mockProvider(WebSocketStatusService, {
        isConnected$,
        isReconnectAllowed$,
        setReconnectAllowed: jest.fn(),
        isFailoverRestart$,
        setFailoverStatus: jest.fn(),
      }),
    ],
  });

  beforeEach(() => {
    wasAdminSet.set(true);
    canLogin.set(true);
    isConnected$.next(true);
    loginBanner.set('');
    isTokenWithinTimeline$.next(false);
    isLoading.set(false);
    isLoggingIn.set(false);
    isLoggingInWithQueryToken.set(false);

    spectator = createComponent();
  });

  it('initializes SigninStore on component init', () => {
    expect(spectator.inject(SigninStore, true).init).toHaveBeenCalled();
  });

  describe('disconnected', () => {
    afterEach(() => {
      jest.useRealTimers();
    });

    it('shows DisconnectedMessageComponent when there is no websocket connection', async () => {
      // isConnectedDelayed$ is only subscribed (and its delay scheduled) once the connection drops.
      jest.useFakeTimers();
      isConnected$.next(false);

      spectator.detectChanges();
      await jest.advanceTimersByTimeAsync(1000); // Wait for isConnectedDelayed$ delay
      spectator.detectChanges();

      expect(spectator.query(DisconnectedMessageComponent)).toExist();
    });
  });

  describe('connected', () => {
    it('shows SetRootPasswordFormComponent when root password is not set', () => {
      wasAdminSet.set(false);
      spectator.detectChanges();

      expect(spectator.query(SetAdminPasswordFormComponent)).toExist();
    });

    it('initializes SigninStore when component is initialized', () => {
      expect(spectator.inject(SigninStore, true).init).toHaveBeenCalled();
    });

    it('shows SigninFormComponent when root password is set,', () => {
      expect(spectator.query(SigninFormComponent)).toExist();
    });

    it('shows TrueCommandStatusComponent', () => {
      expect(spectator.query(TrueCommandStatusComponent)).toExist();
    });

    it('shows the logo when waiting for connection status', async () => {
      spectator.detectChanges();

      const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      const logo = await loader.getHarness(TnIconHarness.with({ ancestor: '.logo-wrapper' }));
      expect(logo).toBeTruthy();
    });

    it('shows the logo mark, not a sign-in card, while a stored token within the timeline logs in', async () => {
      isConnected$.next(true);
      isTokenWithinTimeline$.next(true);

      spectator.detectChanges();

      const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      expect(await loader.getHarness(TnIconHarness.with({ name: 'tn-truenas-logo-mark' }))).toBeTruthy();
      // Screen readers still hear what the sign-in card used to say.
      expect(spectator.query(byRole('status'))).toHaveText('Logging in...');
      expect(spectator.query(TnCardComponent)).not.toExist();
      expect(spectator.query(SigninFormComponent)).not.toExist();
    });

    it('keeps the sign-in form once the stored token has been cleared, whatever the token timeline says', () => {
      // A refused token login clears the token while this page is up; the page must not go on
      // reading it as a session being restored and swap the form out from under the user.
      Object.defineProperty(spectator.inject(AuthService), 'hasAuthToken', { get: () => false });
      isTokenWithinTimeline$.next(true);

      spectator.detectChanges();

      expect(spectator.query('.logging-in')).not.toExist();
      expect(spectator.query(SigninFormComponent)).toExist();
    });

    it('shows "Logging in..." message while a submitted login is still completing', () => {
      // A first login has no auth token yet, so this state is the only thing covering the
      // post-login sequence - otherwise the sign-in form sits there looking idle.
      isTokenWithinTimeline$.next(false);
      isLoggingIn.set(true);

      spectator.detectChanges();

      const loggingInMessage = spectator.query('.logging-in');
      expect(loggingInMessage).toExist();
      expect(loggingInMessage).toHaveText('Logging in...');
      // Announced and focusable, since it replaces the submit button that held focus.
      expect(loggingInMessage).toHaveAttribute('role', 'status');
      expect(loggingInMessage).toHaveAttribute('tabindex', '-1');
    });

    it('keeps the sign-in form alive, but hidden, while a submitted login is completing', () => {
      // A post-login failure comes back to this form, so it must not lose the entered
      // credentials or a two-factor step the user already passed.
      isTokenWithinTimeline$.next(false);
      isLoggingIn.set(true);

      spectator.detectChanges();

      expect(spectator.query(SigninFormComponent)).toExist();
      expect(spectator.query('.form-card')).toHaveClass('hidden');
    });

    it('shows the logo mark, not a sign-in card, while a token from the URL logs in', async () => {
      // A fresh browser has no stored token and no token timeline, so only this state covers it.
      isTokenWithinTimeline$.next(false);
      Object.defineProperty(spectator.inject(AuthService), 'hasAuthToken', { get: () => false });
      isLoggingInWithQueryToken.set(true);

      spectator.detectChanges();

      const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      expect(await loader.getHarness(TnIconHarness.with({ name: 'tn-truenas-logo-mark' }))).toBeTruthy();
      expect(spectator.query(byRole('status'))).toHaveText('Logging in...');
      expect(spectator.query(TnCardComponent)).not.toExist();
      expect(spectator.query(SigninFormComponent)).not.toExist();
    });

    it('shows the sign-in form once a token from the URL has been refused', () => {
      isTokenWithinTimeline$.next(false);
      Object.defineProperty(spectator.inject(AuthService), 'hasAuthToken', { get: () => false });
      isLoggingInWithQueryToken.set(true);
      spectator.detectChanges();

      isLoggingInWithQueryToken.set(false);
      spectator.detectChanges();

      expect(spectator.query('.logging-in')).not.toExist();
      expect(spectator.query(SigninFormComponent)).toExist();
    });

    it('checks login banner and shows full dialog if set', () => {
      loginBanner.set('HELLO USER');
      spectator.detectChanges();

      expect(spectator.inject(DialogService).fullScreenDialog).toHaveBeenCalled();
    });

    it('checks signin store is initialized when isFailoverStart$ is true', () => {
      isFailoverRestart$.next(true);
      spectator.detectChanges();

      expect(spectator.inject(SigninStore, true).init).toHaveBeenCalled();
      expect(spectator.inject(WebSocketStatusService).setFailoverStatus).toHaveBeenCalledWith(false);
    });
  });
});
