import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked,
} from '@angular/core';
import {
  disabled, FieldTree, required, SchemaPathTree, validate,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnRadioComponent,
  TnTestIdDirective,
} from '@truenas/ui-components';
import { isEmptyHomeDirectory } from 'app/helpers/user.helper';
import { helptextUsers } from 'app/helptext/account/user-form';
import { User, UserFormPreset } from 'app/interfaces/user.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { AuthModel } from 'app/pages/credentials/users/user-form/user-form.model';
import { defaultHomePath, UserStigPasswordOption } from 'app/pages/credentials/users/user-form/user.store';

/** What the Authentication rules read from outside the section. */
export interface AuthSchemaContext {
  editingUser: () => User | undefined;
  /** Creating a user on a STIG system, where the STIG password options replace the password inputs. */
  isStigCreate: () => boolean;
  smbAccess: () => boolean;
  sshAccess: () => boolean;
  homeDirectory: () => string;
  shell: () => string | null;
}

/** The kinds of the section-wide SSH errors, which render under the SSH fields rather than on one field. */
export const sshPasswordErrorKind = 'ssh_password_enabled';
export const sshAccessRequiredErrorKind = 'sshAccessRequired';

/** Rules for the Authentication group. The user form applies them to `path.auth`. */
export function authSchema(path: SchemaPathTree<AuthModel>, context: AuthSchemaContext): void {
  const translate = inject(TranslateService);

  // Not shown on a STIG create, and moot once the password is disabled.
  disabled(path.password, { when: ({ valueOf }) => context.isStigCreate() || valueOf(path.password_disabled) });
  disabled(path.password_confirm, {
    when: ({ valueOf }) => context.isStigCreate() || valueOf(path.password_disabled),
  });
  required(path.password, { when: () => !context.editingUser() });
  // While editing, Confirm Password only appears (and is only needed) once a new password is typed.
  required(path.password_confirm, {
    when: ({ valueOf }) => !context.editingUser() || Boolean(valueOf(path.password)),
  });
  validate(path.password_confirm, ({ value, valueOf }) => {
    if (value() === valueOf(path.password)) {
      return null;
    }
    return { kind: 'matchOther', message: translate.instant('Passwords do not match') };
  });

  // SMB authentication needs a password, and so does an SSH password login.
  disabled(path.password_disabled, {
    when: ({ valueOf }) => (!context.isStigCreate() && context.smbAccess()) || valueOf(path.ssh_password_enabled),
  });
  disabled(path.ssh_password_enabled, { when: ({ valueOf }) => valueOf(path.password_disabled) });
  required(path.stig_password, { when: () => context.isStigCreate() });

  validate(path, ({ value }) => {
    const { ssh_password_enabled: sshPasswordEnabled, sshpubkey } = value();
    if (!context.sshAccess() || sshPasswordEnabled || sshpubkey?.trim()) {
      return null;
    }
    return {
      kind: sshAccessRequiredErrorKind,
      message: translate.instant('SSH access requires either password authentication or an SSH public key'),
    };
  });

  validate(path, ({ value }) => {
    if (!context.sshAccess() || !value().ssh_password_enabled) {
      return null;
    }
    const home = context.homeDirectory();
    const shell = context.shell();
    const hasValidHome = home && !isEmptyHomeDirectory(home) && home !== defaultHomePath;
    const hasValidShell = shell && shell !== '/usr/sbin/nologin';
    if (hasValidHome && hasValidShell) {
      return null;
    }
    return {
      kind: sshPasswordErrorKind,
      message: translate.instant('Cannot be enabled without a valid home path and login shell.'),
    };
  });
}

@Component({
  selector: 'ix-auth-section',
  styleUrl: './auth-section.component.scss',
  templateUrl: './auth-section.component.html',
  imports: [
    signalFormImports,
    TnInputComponent,
    TnFormFieldComponent,
    TnRadioComponent,
    TnCheckboxComponent,
    TnFormSectionComponent,
    TnTestIdDirective,
    TranslateModule,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthSectionComponent {
  private translate = inject(TranslateService);

  /** This section's group of the user form; its rules are {@link authSchema}. */
  readonly form = input.required<FieldTree<AuthModel>>();
  readonly editingUser = input<User>();
  readonly isStigCreate = input(false);
  readonly smbAccess = input(false);
  readonly sshAccess = input(false);
  /** What a create flow wants this section to start as. Ignored while editing. */
  readonly preset = input<UserFormPreset | undefined>(undefined);

  protected readonly InputType = InputType;

  protected readonly tooltips = {
    password: helptextUsers.passwordTooltip,
    password_edit: helptextUsers.passwordTooltip,
    password_confirm: helptextUsers.passwordConfirmTooltip,
    sshpubkey: helptextUsers.publicKeyTooltip,
  };

  protected passwordDisabledTooltip = computed(() => {
    if (this.smbAccess()) {
      return this.translate.instant('Password cannot be disabled when SMB access is enabled. SMB authentication requires a password.');
    }
    return helptextUsers.disablePasswordTooltip;
  });

  protected readonly sshPasswordError = computed(() => this.sectionError(sshPasswordErrorKind));
  protected readonly sshAccessRequiredError = computed(() => this.sectionError(sshAccessRequiredErrorKind));

  protected readonly stigPasswordOptions = [
    {
      label: this.translate.instant('Disable Password'),
      value: UserStigPasswordOption.DisablePassword,
      tooltip: this.translate.instant(helptextUsers.disablePasswordTooltip),
    },
    {
      label: this.translate.instant('Generate Temporary One-Time Password'),
      value: UserStigPasswordOption.OneTimePassword,
      tooltip: this.translate.instant(helptextUsers.oneTimePasswordTooltip),
    },
  ];

  constructor() {
    // Taking SSH access away takes its logins with it.
    effect(() => {
      if (!this.sshAccess()) {
        untracked(() => {
          this.form().ssh_password_enabled().value.set(false);
          this.form().sshpubkey().value.set('');
        });
      }
    });

    // SMB authentication needs a password, so SMB access turns Disable Password off (the rules lock it).
    effect(() => {
      if (!this.isStigCreate() && this.smbAccess()) {
        untracked(() => this.form().password_disabled().value.set(false));
      }
    });

    // No password, no SSH password login.
    effect(() => {
      if (this.form().password_disabled().value()) {
        untracked(() => this.form().ssh_password_enabled().value.set(false));
      }
    });

    // While editing, clearing the new password hides Confirm Password; its old value must go with it.
    effect(() => {
      if (this.editingUser() && !this.form().password().value()) {
        untracked(() => this.form().password_confirm().value.set(''));
      }
    });

    this.applyPreset();
  }

  /**
   * Applies the create flow's preset to Disable Password, once, and only after SMB access is off: SMB
   * access holds the control off, silently undoing an earlier value. Applying once keeps it a starting
   * point the user can change.
   */
  private applyPreset(): void {
    let applied = false;

    effect(() => {
      const passwordDisabled = this.preset()?.values?.password_disabled;
      if (applied || passwordDisabled === undefined || this.editingUser() || this.smbAccess()) {
        return;
      }
      applied = true;
      untracked(() => this.form().password_disabled().value.set(passwordDisabled));
    });
  }

  private sectionError(kind: string): string | undefined {
    return this.form()().errors().find((error) => error.kind === kind)?.message;
  }
}
