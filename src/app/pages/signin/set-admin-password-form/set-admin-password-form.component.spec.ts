import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnBannerHarness, TnButtonHarness, TnFormFieldHarness, TnInputHarness,
} from '@truenas/ui-components';
import { of, Subject, throwError } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import { LoginResult } from 'app/enums/login-result.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { LoginExResponse, LoginExResponseType } from 'app/interfaces/auth.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  SetAdminPasswordFormComponent,
} from 'app/pages/signin/set-admin-password-form/set-admin-password-form.component';
import { SigninStore } from 'app/pages/signin/store/signin.store';
import { ApiCallError } from 'app/services/errors/error.classes';

describe('SetAdminPasswordFormComponent', () => {
  let spectator: Spectator<SetAdminPasswordFormComponent>;
  let loader: HarnessLoader;
  const isLoading = signal(false);
  const createComponent = createComponentFactory({
    component: SetAdminPasswordFormComponent,
    providers: [
      mockApi([
        mockCall('user.setup_local_administrator', null),
      ]),
      mockProvider(SigninStore, {
        // Kept live, like the real store, so the submit button's in-flight label can be asserted.
        setLoadingState: jest.fn((value: boolean) => isLoading.set(value)),
        handleSuccessfulLogin: jest.fn(),
        isLoading,
      }),
      mockProvider(AuthService, {
        login: jest.fn(() => of({
          loginResult: LoginResult.Success,
          loginResponse: { response_type: LoginExResponseType.Success } as LoginExResponse,
        })),
      }),
      mockProvider(SnackbarService),
    ],
  });

  beforeEach(() => {
    isLoading.set(false);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  async function getField(name: string): Promise<TnInputHarness> {
    return loader.getHarness(TnInputHarness.with({ name }));
  }

  it('shows a banner explaining the first-time setup', async () => {
    const banner = await loader.getHarness(
      TnBannerHarness.with({ textContains: /First-time setup/ }),
    );
    expect(await banner.getText()).toContain('No administrator account has been configured yet.');
  });

  it('shows truenas_admin in readonly Username field', async () => {
    const username = await getField('username');
    expect(await username.getValue()).toBe('truenas_admin');
    expect(await username.isReadonly()).toBe(true);
  });

  it('toggles password visibility via the suffix actions', async () => {
    const password = await getField('password');
    expect(await (await password.getSuffixIcon())!.getName()).toBe('mdi-eye-off');
    await password.clickSuffixAction();
    expect(await (await password.getSuffixIcon())!.getName()).toBe('mdi-eye');

    const password2 = await getField('password2');
    expect(await (await password2.getSuffixIcon())!.getName()).toBe('mdi-eye-off');
    await password2.clickSuffixAction();
    expect(await (await password2.getSuffixIcon())!.getName()).toBe('mdi-eye');
  });

  it('sets new admin password when form is submitted', async () => {
    await (await getField('password')).setValue('12345678');
    await (await getField('password2')).setValue('12345678');

    const submitButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }));
    await submitButton.click();

    const api = spectator.inject(ApiService);
    expect(api.callUnauthenticated).toHaveBeenCalledWith('user.setup_local_administrator', ['truenas_admin', '12345678']);
    const authService = spectator.inject(AuthService);
    expect(authService.login).toHaveBeenCalledWith('truenas_admin', '12345678');

    const signinStore = spectator.inject(SigninStore);
    expect(signinStore.setLoadingState).toHaveBeenCalledWith(true);
    expect(signinStore.handleSuccessfulLogin).toHaveBeenCalled();
  });

  it('keeps Sign In disabled until both passwords match', async () => {
    const submitButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }));
    expect(await submitButton.isDisabled()).toBe(true);

    await (await getField('password')).setValue('12345678');
    await (await getField('password2')).setValue('1234');

    const confirmField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Confirm Password' }));
    expect(await confirmField.getErrorMessage()).toBe('Passwords do not match');
    expect(await submitButton.isDisabled()).toBe(true);

    // Fixed from the other field: the check follows both.
    await (await getField('password')).setValue('1234');
    expect(await confirmField.hasError()).toBe(false);
    expect(await submitButton.isDisabled()).toBe(false);
  });

  it('shows a refused password under its field until it is edited', async () => {
    jest.spyOn(spectator.inject(ApiService), 'callUnauthenticated').mockReturnValue(throwError(() => new ApiCallError({
      code: JsonRpcErrorCode.CallError,
      message: 'Validation error',
      data: {
        error: 22,
        errname: ApiErrorName.Validation,
        reason: 'Validation error',
        trace: null,
        extra: [['setup_local_administrator.password', 'Too weak', 22]],
      } as ApiErrorDetails,
    })));

    await (await getField('password')).setValue('1234');
    await (await getField('password2')).setValue('1234');
    const submitButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }));
    await submitButton.click();

    const passwordField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Password' }));
    expect(await passwordField.getErrorMessage()).toBe('Too weak');

    await (await getField('password')).setValue('12345678');
    await (await getField('password2')).setValue('12345678');
    expect(await passwordField.hasError()).toBe(false);
    expect(await submitButton.isDisabled()).toBe(false);
  });

  it('shows progress on the submit button while the setup is in flight', async () => {
    const login$ = new Subject<{ loginResult: LoginResult }>();
    jest.spyOn(spectator.inject(AuthService), 'login').mockReturnValue(login$);

    await (await getField('password')).setValue('12345678');
    await (await getField('password2')).setValue('12345678');
    await (await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }))).click();
    spectator.detectChanges();
    await spectator.fixture.whenStable();

    expect(await loader.getHarness(TnButtonHarness.with({ label: 'Logging in...' }))).toBeTruthy();

    // A failure must hand the form back, rather than leave "Logging in..." over an idle form.
    login$.next({ loginResult: LoginResult.NoToken });
    login$.complete();
    spectator.detectChanges();
    await spectator.fixture.whenStable();

    expect(await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }))).toBeTruthy();
  });

  it('shows error message when login fails', async () => {
    jest.spyOn(spectator.inject(AuthService), 'login').mockReturnValue(of({
      loginResult: LoginResult.NoToken,
      loginResponse: { response_type: LoginExResponseType.Success } as LoginExResponse,
    }));

    await (await getField('password')).setValue('12345678');
    await (await getField('password2')).setValue('12345678');

    const submitButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sign In' }));
    await submitButton.click();

    const snackbar = spectator.inject(SnackbarService);
    expect(snackbar.error).toHaveBeenCalledWith('Login error. Please try again.');
  });
});
