import {
  ChangeDetectionStrategy, Component, DestroyRef,
  afterRenderEffect, computed, effect, inject, input, linkedSignal, signal, viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, FormRoot, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnBannerComponent, TnButtonComponent, TnFormFieldComponent, TnInputComponent, TnTestIdDirective,
  tnIconMarker,
} from '@truenas/ui-components';
import { LoginResult } from 'app/enums/login-result.enum';
import { WINDOW } from 'app/helpers/window.helper';
import { LoginExResponse, LoginRedirectResponse } from 'app/interfaces/auth.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { SigninStore } from 'app/pages/signin/store/signin.store';

@Component({
  selector: 'ix-signin-form',
  templateUrl: './signin-form.component.html',
  styleUrls: ['./signin-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    TnBannerComponent,
    TnButtonComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnTestIdDirective,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class SigninFormComponent {
  private serverErrors = inject(SignalFormErrors);
  private signinStore = inject(SigninStore);
  private snackbar = inject(SnackbarService);
  private translate = inject(TranslateService);
  private authService = inject(AuthService);
  private window = inject<Window>(WINDOW);
  private destroyRef = inject(DestroyRef);

  disabled = input.required<boolean>();

  protected hasTwoFactor = signal(false);
  protected showSecurityWarning = signal(false);

  private readonly model = signal({ username: '', password: '', otp: '' });

  /** Set by a failed login, and cleared by the next change to any field. */
  protected isLastLoginAttemptFailed = linkedSignal({ source: this.model, computation: () => false });
  protected lastLoginError = signal<TranslatedString | null>(null);

  protected isPasswordVisible = signal(false);

  protected readonly tnIconMarker = tnIconMarker;
  protected readonly InputType = InputType;

  private readonly otpInput = viewChild<TnInputComponent>('otpInput');

  protected isLoading = this.signinStore.isLoading;
  readonly isFormDisabled = computed(() => this.disabled() || this.isLoading());

  protected readonly form = form(this.model, (path) => {
    disabled(path, { when: () => this.isFormDisabled() });
    required(path.otp);
    this.serverErrors.apply(path);
  });

  /**
   * True from the moment credentials are submitted until the store leaves its loading state -
   * either because the login failed, or because the card took over with "Logging in...".
   * Derived rather than cleared by hand so no failure path can leave the button mid-flight;
   * gated on `hasSubmitted` because `isLoading` is also true while the page boots.
   */
  private hasSubmitted = signal(false);
  protected isSubmitting = computed(() => this.hasSubmitted() && this.isLoading());

  protected readonly otpErrorMessages = {
    required: this.translate.instant('{field} is required', {
      field: this.translate.instant('Two-Factor Authentication Code'),
    }),
  };

  constructor() {
    this.serverErrors.connect(this.form);

    if (this.window.location.protocol !== 'https:') {
      this.showSecurityWarning.set(true);
    }

    // The code is read off another device, so the field has to be ready to type into when the user looks back.
    afterRenderEffect(() => {
      const otpInput = this.otpInput();
      if (!otpInput || otpInput.isDisabled()) {
        return;
      }

      otpInput.inputEl().nativeElement.focus();
    });

    const pageReadyRef = effect(() => {
      if (this.isLoading()) {
        return;
      }

      pageReadyRef.destroy();
      performance.mark('Login page ready');
      performance.measure('Getting to login page', 'index.html', 'Login page ready');
    });
  }

  protected login(event?: Event): void {
    event?.preventDefault();
    if (this.isLoading()) {
      return;
    }
    performance.mark('Login Start');
    this.isLastLoginAttemptFailed.set(false);
    this.signinStore.setLoadingState(true);
    this.hasSubmitted.set(true);
    const formValues = this.model();
    this.authService.login(formValues.username, formValues.password).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ loginResult, loginResponse }) => {
        if (loginResult === LoginResult.Success) {
          this.signinStore.handleSuccessfulLogin();
        } else {
          this.signinStore.setLoadingState(false);
          this.handleFailedLogin(loginResult, loginResponse);
        }
      },
      error: (error: unknown) => {
        // Enabled again first: a disabled field takes no errors.
        this.signinStore.setLoadingState(false);
        this.serverErrors.handleValidationErrors(error);
      },
    });
  }

  protected handleFailedLogin(loginResult: LoginResult, loginResponse: LoginExResponse): void {
    this.isLastLoginAttemptFailed.set(true);

    if (loginResult === LoginResult.NoOtp) {
      this.hasTwoFactor.set(true);
      this.model.update((model) => ({ ...model, password: '' }));
      return;
    }

    if (loginResult === LoginResult.Redirect) {
      const links = (loginResponse as LoginRedirectResponse).urls.map((url) => {
        return `<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`;
      }).join(', ');

      this.lastLoginError.set(this.translate.instant(
        'Logging in at the current URL is not possible.<br>To log in, please navigate to: {links}',
        { links },
      ));
      this.snackbar.error(this.translate.instant('Logging in at the current URL is not possible.'));

      return;
    }

    const errorMessage = this.signinStore.getLoginErrorMessage(loginResult);
    this.handleError(errorMessage);
  }

  /**
   * Middleware ends the pending two-factor step on any code it checks, right or
   * wrong, so a second code sent from the same step is refused with
   * `OTP_TOKEN: no authentication in progress`. The only way on is the password
   * again, so a failed code goes back to that step and says why.
   */
  protected handleFailedOtpLogin(loginResult: LoginResult): void {
    const errorMessage = this.signinStore.getLoginErrorMessage(loginResult, true);

    // Before the flags below: clearing the fields resets them.
    this.cancelOtpLogin();

    this.handleError(errorMessage);
  }

  protected clearForm(): void {
    this.model.update((model) => ({ ...model, password: '', otp: '' }));
  }

  protected cancelOtpLogin(): void {
    this.hasTwoFactor.set(false);
    this.clearForm();
  }

  protected loginWithOtp(event?: Event): void {
    event?.preventDefault();
    this.signinStore.setLoadingState(true);
    this.hasSubmitted.set(true);
    const formValues = this.model();
    this.authService.login(formValues.username, formValues.password, formValues.otp).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ loginResult }) => {
        if (loginResult === LoginResult.Success) {
          this.signinStore.handleSuccessfulLogin();
        } else {
          this.handleFailedOtpLogin(loginResult);
          this.signinStore.setLoadingState(false);
        }
      },
      error: (error: unknown) => {
        // Enabled again first: a disabled field takes no errors.
        this.signinStore.setLoadingState(false);
        this.serverErrors.handleValidationErrors(error);
      },
    });
  }

  protected togglePasswordVisibility(): void {
    this.isPasswordVisible.update((isVisible) => !isVisible);
  }

  protected handleError(errorMessage: TranslatedString): void {
    this.signinStore.setLoadingState(false);
    this.lastLoginError.set(errorMessage);
    this.isLastLoginAttemptFailed.set(true);
    this.snackbar.error(errorMessage);
  }
}
