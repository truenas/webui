import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  form, FormRoot, required, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnBannerComponent, TnButtonComponent, TnFormFieldComponent, TnInputComponent, tnIconMarker,
} from '@truenas/ui-components';
import { switchMap } from 'rxjs/operators';
import { LoginResult } from 'app/enums/login-result.enum';
import { AuthService } from 'app/modules/auth/auth.service';
import { IxReadonlyInputDirective } from 'app/modules/forms/signal-forms/ix-readonly-input.directive';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { SigninStore } from 'app/pages/signin/store/signin.store';

// The one name `user.setup_local_administrator` accepts besides `root`.
const adminUsername = 'truenas_admin' as const;

@Component({
  selector: 'ix-set-admin-password-form',
  templateUrl: './set-admin-password-form.component.html',
  styleUrls: ['./set-admin-password-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    FormRoot,
    IxReadonlyInputDirective,
    TnBannerComponent,
    TnButtonComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class SetAdminPasswordFormComponent {
  private api = inject(ApiService);
  private authService = inject(AuthService);
  private serverErrors = inject(SignalFormErrors);
  private translate = inject(TranslateService);
  private signinStore = inject(SigninStore);
  private snackbar = inject(SnackbarService);
  private destroyRef = inject(DestroyRef);

  protected isLoading = this.signinStore.isLoading;

  protected isPasswordVisible = signal(false);
  protected isPassword2Visible = signal(false);

  /**
   * True from the moment the form is submitted until the store leaves its loading state - either
   * because the setup or login failed, or because the card took over with "Logging in...".
   * Derived rather than cleared by hand so no failure path can leave the button mid-flight.
   */
  private hasSubmitted = signal(false);
  protected isSubmitting = computed(() => this.hasSubmitted() && this.isLoading());

  protected readonly tnIconMarker = tnIconMarker;
  protected readonly InputType = InputType;

  protected readonly passwordErrorMessages = {
    required: this.translate.instant('{field} is required', {
      field: this.translate.instant('Password'),
    }),
  };

  protected readonly password2ErrorMessages = {
    required: this.translate.instant('{field} is required', {
      field: this.translate.instant('Confirm Password'),
    }),
    matchOther: this.translate.instant('Passwords do not match'),
  };

  private readonly model = signal({ username: adminUsername, password: '', password2: '' });

  protected readonly form = form(this.model, (path) => {
    // Username has no required rule: the field is read-only and always prefilled, and a rule here would
    // render a required asterisk in tn-form-field.
    required(path.password);
    required(path.password2);
    validate(path.password2, ({ value, valueOf }) => {
      return value() === valueOf(path.password) ? null : { kind: 'matchOther' };
    });
    this.serverErrors.apply(path);
  });

  constructor() {
    this.serverErrors.connect(this.form);
  }

  protected onSubmit(): void {
    const { username, password } = this.model();
    this.signinStore.setLoadingState(true);
    this.hasSubmitted.set(true);

    const request$ = this.api.callUnauthenticated('user.setup_local_administrator', [username, password]);

    request$.pipe(
      switchMap(() => this.authService.login(username, password)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ loginResult }) => {
        if (loginResult === LoginResult.Success) {
          this.signinStore.handleSuccessfulLogin();
          return;
        }

        this.signinStore.setLoadingState(false);
        this.snackbar.error(this.translate.instant('Login error. Please try again.'));
      },
      error: (error: unknown) => {
        this.serverErrors.handleValidationErrors(error);
        this.signinStore.setLoadingState(false);
      },
    });
  }
}
