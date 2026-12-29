import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, signal, inject, DestroyRef, DOCUMENT,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  form, max, min, SchemaPath, validate,
} from '@angular/forms/signals';
import { Router } from '@angular/router';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnProgressBarComponent, TnSelectComponent, TnSlideToggleComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { omit } from 'lodash-es';
import {
  filter, finalize, map, Observable, of, switchMap, tap, forkJoin, zip,
} from 'rxjs';
import { stigPasswordRequirements } from 'app/constants/stig-password-requirements.constants';
import { NavigateAndHighlightService } from 'app/directives/navigate-and-interact/navigate-and-highlight.service';
import { DockerStatus } from 'app/enums/docker-status.enum';
import { PasswordComplexityRuleset, passwordComplexityRulesetLabels } from 'app/enums/password-complexity-ruleset.enum';
import { Role } from 'app/enums/role.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { toAuthSession } from 'app/interfaces/auth-session.interface';
import { CredentialType } from 'app/interfaces/credential-type.interface';
import { toDockerStatusData } from 'app/interfaces/docker-config.interface';
import { toLoggedInUser } from 'app/interfaces/ds-cache.interface';
import {
  SystemSecurityConfig, toSystemSecurityConfig, toSystemSecurityUpdateArgs,
} from 'app/interfaces/system-security-config.interface';
import { GlobalTwoFactorConfig } from 'app/interfaces/two-factor-config.interface';
import { toUser, User } from 'app/interfaces/user.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { UserFormComponent } from 'app/pages/credentials/users/user-form/user-form.component';
import {
  getGlobalTwoFactorFormConfig,
} from 'app/pages/system/advanced/global-two-factor-auth/global-two-factor-form/global-two-factor.form-config';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { RebootInfoDialogSuppressionService } from 'app/services/reboot-info-dialog-suppression.service';
import { refreshRebootInfo } from 'app/store/reboot-info/reboot-info.actions';

/** time to wait in milliseconds between opening a slidein and highlighting an element on it */
const slideInAnimationDuration = 600;

interface SystemSecurityFormModel {
  enable_fips: boolean;
  enable_gpos_stig: boolean;
  require_nts: boolean;
  min_password_age: number | null;
  max_password_age: number | null;
  password_complexity_ruleset: PasswordComplexityRuleset[] | null;
  min_password_length: number | null;
  password_history_length: number | null;
}

/**
 * helper type representing all requirements for enabling STIG mode
 * and their fulfillment status.
 */
interface StigEnablementRequirements {
  /** the current user can't be root, since the root user's password must be disabled */
  currentUserIsNotRoot: boolean;
  /** two factor auth must be globally enabled in advanced system settings */
  twoFactorAuthGloballyEnabled: boolean;
  /** two factor auth must be required for SSH globally in advanced system settings */
  twoFactorSshGloballyEnabled: boolean;
  /** the apps service must be completely unconfigured (i.e. no pool set) */
  dockerServiceDisabled: boolean;
  /** the root user's password must be disabled */
  rootPasswordDisabled: [boolean, User | undefined];
  /** the truenas_admin user's password must be disabled */
  adminPasswordDisabled: [boolean, User | undefined];
  /**
   * all users must have 2FA required in order to access the truenas webUI.
   * this is not a hard requirement, but all users that don't have 2FA enabled
   * will be unable to access the webUI after STIG mode is enabled.
   */
  allUsersHave2fa: boolean;
  /**
   * the currently logged-in user has a 2FA secret configured.
   */
  currentUserIs2fa: boolean;
  /**
   * the currently logged-in user's session was initiated with 2FA.
   */
  currentSessionIs2fa: boolean;
}

/**
 * helper type that represents a missing STIG requirement.
 * if neither `navigateTo` nor `action` is present, the `Configure` button will
 * not be shown in the requirements list.
 */
interface MissingStigRequirement {
  /** stable, untranslated key for this requirement; the test id of its link is built on it */
  id: string;
  /** what text to display on the action/navigation link */
  configureTitle: string;
  /** message to display when requirement is unfulfilled */
  message: string;
  /** route to navgiate to when clicking the configure button. */
  navigateTo?: string[];
  /** element to highlight when navigating */
  highlightElement?: string;
  /** the action to perform upon navigation */
  action?: () => void;
}

@Component({
  selector: 'ix-system-security-form',
  templateUrl: './system-security-form.component.html',
  styleUrls: ['./system-security-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSlideToggleComponent,
    TnInputComponent,
    TnSelectComponent,
    TnProgressBarComponent,
    TranslateModule,
    AsyncPipe,
    TnTestIdDirective,
  ],
  providers: [SignalFormErrors],
})
export class SystemSecurityFormComponent extends IxFormHostForm<boolean, SystemSecurityFormModel> implements OnInit {
  private destroyRef = inject(DestroyRef);
  private translate = inject(TranslateService);
  private dialogService = inject(DialogService);
  private store$ = inject(Store);
  private api = inject(ApiService);
  private authService = inject(AuthService);
  private errorHandler = inject(ErrorHandlerService);
  private formPanel = inject(FormSidePanelService);
  private navigateAndHighlightService = inject(NavigateAndHighlightService);
  private document = inject(DOCUMENT);
  private router = inject(Router);
  private rebootInfoSuppression = inject(RebootInfoDialogSuppressionService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly InputType = InputType;
  protected readonly requiredRoles = [Role.SystemSecurityWrite];
  protected readonly stigRequirements = stigPasswordRequirements;

  private readonly model = signal<SystemSecurityFormModel>({
    enable_fips: false,
    enable_gpos_stig: false,
    require_nts: false,
    min_password_age: null,
    max_password_age: null,
    password_complexity_ruleset: null,
    min_password_length: null,
    password_history_length: null,
  });

  /** While STIG is on (saved or just switched on), the password policy may not go below its minimums. */
  protected readonly isStigEnabled = computed(() => this.model().enable_gpos_stig);

  protected readonly form = form(this.model, (path) => {
    // if STIG is enabled, then FIPS mode *must* also be enabled since FIPS is part of STIG
    this.validateUnderStig(path.enable_fips, (value) => (value
      ? null
      : {
          kind: 'stigRequiresFips',
          message: this.translate.instant('STIG requires FIPS to be enabled.'),
        }));
    validate(path.enable_gpos_stig, ({ value }) => (value() && this.missingStigRequirements().length > 0
      ? {
          kind: 'stigRequirementsNotMet',
          message: this.translate.instant('STIG mode cannot be enabled until the requirements below are met.'),
        }
      : null));

    min(path.min_password_age, 1);
    max(path.min_password_age, 365);
    this.validateUnderStig(path.min_password_age, (value) => (
      value !== null && value < stigPasswordRequirements.minPasswordAge
        ? {
            kind: 'stigMinPasswordAge',
            message: this.translate.instant(
              'STIG requires minimum password age of {days} days.',
              { days: stigPasswordRequirements.minPasswordAge },
            ),
          }
        : null
    ));

    min(path.max_password_age, 7);
    max(path.max_password_age, 365);
    this.validateUnderStig(path.max_password_age, (value) => (
      value !== null && value > stigPasswordRequirements.maxPasswordAge
        ? {
            kind: 'stigMaxPasswordAge',
            message: this.translate.instant(
              'STIG requires maximum password age of {days} days.',
              { days: stigPasswordRequirements.maxPasswordAge },
            ),
          }
        : null
    ));

    this.validateUnderStig(path.password_complexity_ruleset, (value) => {
      const hasAllRequired = stigPasswordRequirements.passwordComplexity.every((req) => value?.includes(req));
      return !value || hasAllRequired
        ? null
        : {
            kind: 'stigPasswordComplexity',
            message: this.translate.instant('STIG requires Upper, Lower, Number, and Special complexity rules.'),
          };
    });

    min(path.min_password_length, 8);
    max(path.min_password_length, 128);
    this.validateUnderStig(path.min_password_length, (value) => (
      value !== null && value < stigPasswordRequirements.minPasswordLength
        ? {
            kind: 'stigMinPasswordLength',
            message: this.translate.instant(
              'STIG requires minimum password length of {length} characters.',
              { length: stigPasswordRequirements.minPasswordLength },
            ),
          }
        : null
    ));

    min(path.password_history_length, 1);
    max(path.password_history_length, 10);
    this.validateUnderStig(path.password_history_length, (value) => (
      value !== null && value < stigPasswordRequirements.passwordHistoryLength
        ? {
            kind: 'stigPasswordHistoryLength',
            message: this.translate.instant(
              'STIG requires password history length of {length} passwords.',
              { length: stigPasswordRequirements.passwordHistoryLength },
            ),
          }
        : null
    ));

    this.serverErrors.apply(path);
  });

  complexityRulesetLabels$ = of(passwordComplexityRulesetLabels).pipe(
    map((rulesets) => mapToOptions(rulesets, this.translate)),
  );

  private systemSecurityConfig = signal<SystemSecurityConfig | null>(null);
  loadingStigRequirements = signal<boolean>(false);
  protected missingStigRequirements = signal<MissingStigRequirement[]>([]);
  protected missingStigWarnings = signal<MissingStigRequirement[]>([]);
  private twoFactorConfig = signal<GlobalTwoFactorConfig | null>(null);

  /** Folds the STIG requirement probe into the panel's progress bar alongside the base's own load. */
  override isBusy(): boolean {
    return super.isBusy() || this.loadingStigRequirements();
  }

  /** The probe decides whether STIG may be enabled at all, so Save must wait for its verdict. */
  override canSubmit(): boolean {
    return !this.loadingStigRequirements() && super.canSubmit();
  }

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('system.security.config').pipe(map(toSystemSecurityConfig)), (config) => {
      this.systemSecurityConfig.set(config);
      this.initSystemSecurityForm();
      if (config.enable_gpos_stig) {
        this.setupStigRequirements();
      }
    });
  }

  /**
   * make all API calls necessary to determine whether or not we can enable STIG mode.
   * will set the `loadingStigRequirements` signal for the form and unset it when the requirements
   * have been retrieved from the API.
   */
  private setupStigRequirements(): void {
    // bail early if stig mode is already enabled, since all requirements must already be satisfied.
    if (this.systemSecurityConfig()?.enable_gpos_stig) {
      return;
    }

    // also, if we're already loading STIG requirements, then don't do anything since
    // we don't want to make duplicate API calls while waiting on the last ones to finish.
    if (this.loadingStigRequirements()) {
      return;
    }

    this.missingStigRequirements.set([]);
    this.missingStigWarnings.set([]);
    this.loadingStigRequirements.set(true);

    // firstly, get some API data that we need to determine if STIG is even possible to
    // be enabled at this moment.
    const twoFactorConfig$ = this.api.call('auth.twofactor.config').pipe(
      tap((twoFactorConfig) => this.twoFactorConfig.set(twoFactorConfig)),
      map((twoFactorConfig): Partial<StigEnablementRequirements> => ({
        twoFactorAuthGloballyEnabled: twoFactorConfig.enabled,
        twoFactorSshGloballyEnabled: twoFactorConfig.services.ssh ?? false,
      })),
    );
    const dockerServiceConfig$ = this.api.call('docker.status').pipe(
      map(toDockerStatusData),
      map((dockerServiceConfig): Partial<StigEnablementRequirements> => ({
        dockerServiceDisabled: dockerServiceConfig.status === DockerStatus.Unconfigured,
      })),
    );
    const userConfig$ = this.api.query('user.query', [['local', '=', true]]).pipe(
      map((users) => users.map(toUser)),
      map((userConfig): Partial<StigEnablementRequirements> => {
        const rootUser: User | undefined = userConfig.find((user) => user.username === 'root');
        const truenasAdminUser: User | undefined = userConfig.find((user) => user.username === 'truenas_admin');
        return {
          // if either account is missing, then its password is technically disabled and the requirement is met
          rootPasswordDisabled: [rootUser ? rootUser.password_disabled : true, rootUser],
          adminPasswordDisabled: [truenasAdminUser ? truenasAdminUser.password_disabled : true, truenasAdminUser],
        };
      }),
    );
    const user2faConfig$ = this.api.query('user.query', [
      ['builtin', '=', false],
      ['twofactor_auth_configured', '=', false],
      ['locked', '=', false],
      ['password_disabled', '=', false],
      ['roles', '!=', []],
    ]).pipe(
      map((user2faConfig): Partial<StigEnablementRequirements> => ({
        allUsersHave2fa: user2faConfig.length === 0,
      })),
    );
    const userAuthDetails$ = forkJoin([
      this.api.call('auth.me').pipe(map(toLoggedInUser)),
      this.api.query('auth.sessions').pipe(map((sessions) => sessions.map(toAuthSession))),
    ]).pipe(
      map(([myUser, sessionsList]) => ({
        user: myUser,
        session: sessionsList.find((session) => session.current),
      })),
      map((me): Partial<StigEnablementRequirements> => ({
        currentUserIsNotRoot: me.user.pw_name !== 'root' && me.user.pw_name !== 'truenas_admin',
        currentUserIs2fa: me.user.two_factor_config.secret_configured,
        currentSessionIs2fa: me.session.credentials === CredentialType.TwoFactor,
      })),
    );

    // and combine all that data into one big `StigEnablementRequirements` structure
    const combined$ = zip(
      twoFactorConfig$,
      dockerServiceConfig$,
      userConfig$,
      user2faConfig$,
      userAuthDetails$,
    ).pipe(
      map((details: Partial<StigEnablementRequirements>[]): Partial<StigEnablementRequirements> => {
        // merge all details into one big `StigEnablementRequirements`
        return details.reduce((acc, detail) => ({ ...acc, ...detail }), {} as StigEnablementRequirements);
      }),
      this.errorHandler.withErrorHandler(),
      finalize(() => this.loadingStigRequirements.set(false)),
      takeUntilDestroyed(this.destroyRef),
    );

    // then, for each property, check it and push a `MissingStigRequirement` to our internal list
    // when any of them are missing or false.
    combined$.subscribe((enablementRequirements) => {
      const requirements: MissingStigRequirement[] = [];
      const warnings: MissingStigRequirement[] = [];

      if (!enablementRequirements?.currentUserIsNotRoot) {
        requirements.push({
          id: 'root-session',
          configureTitle: this.translate.instant('Log out'),
          message: this.translate.instant('You must log in as a user other than root with admin access, because root must have its password disabled.'),
          action: this.logout.bind(this),
        });
      }

      if (!enablementRequirements?.twoFactorAuthGloballyEnabled) {
        requirements.push({
          id: 'global-2fa',
          configureTitle: this.translate.instant('Enable'),
          message: this.translate.instant('Global Two-Factor Authentication must be enabled.'),
          action: this.openGlobalTwoFactorForm.bind(this, 'global'),
        });
      }

      if (!enablementRequirements.twoFactorSshGloballyEnabled) {
        requirements.push({
          id: 'ssh-2fa',
          configureTitle: this.translate.instant('Enable'),
          message: this.translate.instant('SSH Two-Factor Authentication must be enabled.'),
          action: this.openGlobalTwoFactorForm.bind(this, 'ssh'),
        });
      }

      if (!enablementRequirements.dockerServiceDisabled) {
        requirements.push({
          id: 'apps-service',
          configureTitle: this.translate.instant('Disable'),
          message: this.translate.instant('The apps service must be disabled and the pool unset.'),
          navigateTo: ['/apps'],
          highlightElement: 'app-settings',
        });
      }

      if (!enablementRequirements.rootPasswordDisabled[0]) {
        requirements.push({
          id: 'root-password',
          configureTitle: this.translate.instant('Disable'),
          message: this.translate.instant('The root user must have their password disabled.'),
          action: this.openUserEditForm.bind(this, enablementRequirements.rootPasswordDisabled[1]),
        });
      }

      if (!enablementRequirements.adminPasswordDisabled[0]) {
        requirements.push({
          id: 'admin-password',
          configureTitle: this.translate.instant('Disable'),
          message: this.translate.instant('The truenas_admin user must have their password disabled.'),
          action: this.openUserEditForm.bind(this, enablementRequirements.adminPasswordDisabled[1]),
        });
      }

      if (!enablementRequirements.currentUserIs2fa && !enablementRequirements.currentSessionIs2fa) {
        requirements.push({
          id: 'current-user-2fa',
          configureTitle: this.translate.instant('Configure 2FA'),
          message: this.translate.instant('The current user must be logged in with 2FA. After configuring 2FA, you will have to log out and log back in again.'),
          navigateTo: ['/two-factor-auth'],
        });
      } else if (!enablementRequirements.currentUserIs2fa) {
        requirements.push({
          id: 'user-2fa',
          configureTitle: this.translate.instant('Configure 2FA'),
          message: this.translate.instant('You must have 2FA configured for your user.'),
          navigateTo: ['/two-factor-auth'],
        });
      } else if (!enablementRequirements.currentSessionIs2fa) {
        requirements.push({
          id: 'current-session-2fa',
          configureTitle: this.translate.instant('Log out'),
          message: this.translate.instant('You must be logged in with 2FA. If you have already configured 2FA, you will have to log out and back in again.'),
          action: this.logout.bind(this),
        });
      }

      if (!enablementRequirements.allUsersHave2fa) {
        warnings.push({
          id: 'all-users-2fa',
          configureTitle: this.translate.instant('Configure'),
          message: this.translate.instant('All users must have 2FA enabled and set up.'),
          navigateTo: ['/credentials/users'],
        });
      }

      // ensure that the user hasn't quickly unchecked the button, since if they have,
      // then we need to *not* apply any of the errors.
      if (!this.model().enable_gpos_stig) {
        return;
      }

      // Unmet requirements keep the STIG toggle invalid (see the schema), which prevents saving the form.
      this.missingStigRequirements.set(requirements);
      this.missingStigWarnings.set(warnings);
    });
  }

  /** Adds a STIG minimum to a field; it applies only while STIG is on. */
  private validateUnderStig<T>(
    path: SchemaPath<T>,
    check: (value: T) => { kind: string; message: string } | null,
  ): void {
    validate(path, ({ value }) => (this.isStigEnabled() ? check(value()) : null));
  }

  /** Whether `field` currently fails the rule of this `kind`; the template points `aria-describedby` at it. */
  protected hasError(field: () => { errors: () => { kind: string }[] }, kind: string): boolean {
    return field().errors().some((error) => error.kind === kind);
  }

  protected handleSubmit = (): SubmitResult => {
    const values = this.model() as unknown as SystemSecurityConfig;
    const isEnablingStig = values.enable_gpos_stig && !this.systemSecurityConfig()?.enable_gpos_stig;

    // Declining the lock-out warning completes the request without emitting, which `<ix-form>`
    // reads as "nothing happened": no snackbar, no close, Save re-enables.
    const mayProceed$ = isEnablingStig ? this.confirmStigLockout() : of(true);

    return {
      request$: mayProceed$.pipe(
        filter(Boolean),
        switchMap(() => this.saveSettings(values)),
      ),
      successMessage: this.translate.instant('System Security Settings Updated.'),
      onSuccess: () => {
        if (values.enable_gpos_stig) {
          this.authService.clearAuthToken();
        }
      },
    };
  };

  /** Resolves false when the user backs out of enabling STIG over users who would lose access. */
  private confirmStigLockout(): Observable<boolean> {
    return this.api.query('user.query', [
      ['builtin', '=', false],
      ['twofactor_auth_configured', '=', false],
      ['locked', '=', false],
      ['password_disabled', '=', false],
      ['roles', '!=', []],
    ]).pipe(
      switchMap((users) => (users.length > 0 ? this.showStigWarningDialog(users.map(toUser)) : of(true))),
    );
  }

  private showStigWarningDialog(usersWithoutTwoFactor: User[]): Observable<boolean> {
    const userList = usersWithoutTwoFactor.map((user) => user.username).join(', ');
    const message = this.translate.instant(
      'Warning: The following users have roles but do not have Two-Factor Authentication configured: {userList}. '
      + 'These users will not be able to log in once STIG mode is enabled. '
      + 'Please configure Two-Factor Authentication for these users before enabling STIG mode if you want them to retain access.',
      { userList },
    );

    return this.dialogService.confirm({
      title: this.translate.instant('STIG Mode Warning'),
      message,
      buttonText: this.translate.instant('Enable STIG Mode Anyway'),
      cancelText: this.translate.instant('Cancel'),
      hideCheckbox: true,
    }).pipe(map((result) => !!result));
  }

  private saveSettings(values: SystemSecurityConfig): Observable<unknown> {
    // `require_nts` goes out only when it changes: the update leaves an omitted field as it is, and middleware
    // older than NAS-144162 refuses the field outright.
    const valuesToSave: Partial<SystemSecurityConfig> = Boolean(values.require_nts)
      === Boolean(this.systemSecurityConfig()?.require_nts)
      ? omit(values, 'require_nts')
      : { ...values };
    if (valuesToSave.password_complexity_ruleset) {
      valuesToSave.password_complexity_ruleset = {
        $set: valuesToSave.password_complexity_ruleset as unknown as PasswordComplexityRuleset[],
      };
    } else if (valuesToSave.password_complexity_ruleset === null) {
      // A config with no ruleset leaves it out of the update, as the Reactive form's `undefined` did.
      delete valuesToSave.password_complexity_ruleset;
    }

    this.rebootInfoSuppression.suppress();

    return this.dialogService.jobDialog(
      this.api.job('system.security.update', [toSystemSecurityUpdateArgs(valuesToSave)]),
      {
        title: this.translate.instant('Saving settings'),
      },
    )
      .afterClosed()
      .pipe(
        tap(() => this.store$.dispatch(refreshRebootInfo())),
        finalize(() => this.rebootInfoSuppression.unsuppress()),
      );
  }

  private initSystemSecurityForm(): void {
    const config = this.systemSecurityConfig();
    if (!config) {
      return;
    }

    this.model.set({
      enable_fips: config.enable_fips,
      enable_gpos_stig: config.enable_gpos_stig,
      require_nts: Boolean(config.require_nts),
      min_password_age: config.min_password_age ?? null,
      max_password_age: config.max_password_age ?? null,
      password_complexity_ruleset: config.password_complexity_ruleset?.$set ?? null,
      min_password_length: config.min_password_length ?? null,
      password_history_length: config.password_history_length ?? null,
    });
  }

  /**
   * The user switched STIG on or off. Bound to the toggle rather than watching the model, so loading a saved
   * config with STIG on neither re-checks the requirements nor raises the password policy.
   */
  protected onStigToggled(stigEnabled: boolean): void {
    if (!stigEnabled) {
      this.missingStigRequirements.set([]);
      this.missingStigWarnings.set([]);
      return;
    }

    this.setupStigRequirements();

    const currentValues = this.model();
    const updates: Partial<SystemSecurityFormModel> = {
      enable_fips: true,
    };

    if (
      !currentValues.min_password_age
      || currentValues.min_password_age < stigPasswordRequirements.minPasswordAge
    ) {
      updates.min_password_age = stigPasswordRequirements.minPasswordAge;
    }

    if (
      !currentValues.max_password_age
      || currentValues.max_password_age > stigPasswordRequirements.maxPasswordAge
    ) {
      updates.max_password_age = stigPasswordRequirements.maxPasswordAge;
    }

    if (
      !currentValues.min_password_length
      || currentValues.min_password_length < stigPasswordRequirements.minPasswordLength
    ) {
      updates.min_password_length = stigPasswordRequirements.minPasswordLength;
    }

    if (
      !currentValues.password_history_length
      || currentValues.password_history_length < stigPasswordRequirements.passwordHistoryLength
    ) {
      updates.password_history_length = stigPasswordRequirements.passwordHistoryLength;
    }

    const currentComplexity = currentValues.password_complexity_ruleset || [];
    const requiredComplexity = [...stigPasswordRequirements.passwordComplexity];
    const hasAllRequired = requiredComplexity.every((req) => currentComplexity.includes(req));
    if (!hasAllRequired) {
      updates.password_complexity_ruleset = [...new Set([...currentComplexity, ...requiredComplexity])];
    }

    this.model.update((model) => ({ ...model, ...updates }));
  }

  protected handleRequirementAction(requirement: MissingStigRequirement): void {
    // Mark form as pristine to avoid unsaved changes dialog
    this.form().reset();

    if (requirement.navigateTo) {
      this.navigateAndHighlightService.navigateAndHighlight(
        requirement.navigateTo,
        requirement?.highlightElement,
      );
    } else if (requirement.action) {
      requirement.action();
    }
  }

  /**
   * after `slideInAnimationDuration` milliseconds, highlight the element with ID `elementName`
   * @param elementName the element ID to highlight
   */
  private delayHighlightElement(elementName: string): void {
    setTimeout(() => {
      const htmlElement = this.document.getElementById(elementName);
      if (htmlElement) {
        this.navigateAndHighlightService.scrollIntoView(htmlElement);
      }
    }, slideInAnimationDuration);
  }

  private logout(): void {
    this.authService.logout()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.router.navigate(['/signin']);
      });
  }

  private openGlobalTwoFactorForm(highlight: 'global' | 'ssh'): void {
    const config = this.twoFactorConfig();
    if (config) {
      const elementName = highlight === 'global' ? 'enable-2fa-global' : 'enable-2fa-ssh';
      this.formPanel.openForm(
        getGlobalTwoFactorFormConfig(
          this.api,
          this.translate,
          this.dialogService,
          this.authService,
          this.router,
          config,
        ),
        {
          title: this.translate.instant('Global Two-Factor Authentication'),
          editData: {
            enabled: config.enabled,
            window: config.window,
            ssh: config.services.ssh,
          },
        },
      ).onClose(() => this.setupStigRequirements(), this.destroyRef);
      this.delayHighlightElement(elementName);
    }
  }

  private openUserEditForm(user: User): void {
    this.formPanel.open(UserFormComponent, {
      title: this.translate.instant('Edit User'),
      inputs: { editUser: user },
    }).onClose(() => this.setupStigRequirements(), this.destroyRef);
    this.delayHighlightElement('disablePasswordCheckbox');
  }
}
