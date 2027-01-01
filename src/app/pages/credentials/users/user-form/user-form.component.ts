import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, input, OnInit, signal, inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  apply, disabled, form, maxLength, pattern, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { TnFormFieldComponent, TnFormSectionComponent, TnInputComponent } from '@truenas/ui-components';
import {
  filter, Observable, of, switchMap,
} from 'rxjs';
import { allCommands } from 'app/constants/all-commands.constant';
import { Role } from 'app/enums/role.enum';
import { isEmptyHomeDirectory } from 'app/helpers/user.helper';
import { helptextUsers } from 'app/helptext/account/user-form';
import { User, UserFormPreset, UserUpdate } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import { TranslatedString } from 'app/modules/translate/translate.helper';
import { selectUsers } from 'app/pages/credentials/users/store/user.selectors';
import {
  additionalDetailsSchema, AdditionalDetailsSectionComponent,
} from 'app/pages/credentials/users/user-form/additional-details-section/additional-details-section.component';
import {
  allowedAccessSchema, AllowedAccessSectionComponent,
} from 'app/pages/credentials/users/user-form/allowed-access-section/allowed-access-section.component';
import { authSchema, AuthSectionComponent } from 'app/pages/credentials/users/user-form/auth-section/auth-section.component';
import {
  editUserFormModel, newUserFormModel, UserFormModel, userFormFieldsMap,
} from 'app/pages/credentials/users/user-form/user-form.model';
import {
  defaultHomePath, UserFormStore, UserStigPasswordOption,
} from 'app/pages/credentials/users/user-form/user.store';
import { UserService } from 'app/services/user.service';
import { AppState } from 'app/store';

@Component({
  selector: 'ix-user-form',
  templateUrl: './user-form.component.html',
  styleUrls: ['./user-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TranslateModule,
    TnFormFieldComponent,
    TnInputComponent,
    AllowedAccessSectionComponent,
    AuthSectionComponent,
    AdditionalDetailsSectionComponent,
  ],
  providers: [
    UserFormStore,
    SignalFormErrors,
  ],
})
export class UserFormComponent extends IxFormHostForm<User, UserFormModel> implements OnInit {
  private userFormStore = inject(UserFormStore);
  private serverErrors = inject(SignalFormErrors);
  private store$ = inject<Store<AppState>>(Store);
  private dialog = inject(DialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  /** Record being edited, supplied by the `<tn-side-panel>` host via the `editUser` input. */
  readonly editUser = input<User | undefined>(undefined);

  /**
   * What a create flow wants this form to start as, for an account that is not
   * a general-purpose one — see {@link UserFormPreset}. Ignored while editing.
   *
   * SMB access is part of the new model, and its lock is a rule; Disable Password waits in the auth
   * section until SMB access is off, which is what lets it be ticked at all.
   */
  readonly preset = input<UserFormPreset | undefined>(undefined);

  protected isStigMode = this.userFormStore.isStigMode;
  // The host applies the `editUser` input after construction, so the edited record is
  // resolved in ngOnInit rather than eagerly here.
  protected editingUser = signal<User | undefined>(undefined);

  protected readonly Role = Role;
  protected readonly helptext = helptextUsers;
  protected readonly requiredRoles = [Role.AccountWrite];

  protected isNewUser = computed(() => !this.editingUser());
  protected isStigCreate = computed(() => this.isStigMode() && this.isNewUser());

  /** Names in use, which a new name may not take; an edited user's own name is left out. */
  private readonly namesInUse = signal<string[]>([]);

  private readonly model = signal<UserFormModel>(newUserFormModel());

  /**
   * One model for the whole form. Each section renders its group and exports the rules for it; they are
   * applied here, where the values they read from other sections are at hand.
   */
  protected readonly form = form(this.model, (path) => {
    required(path.username);
    pattern(path.username, UserService.usernamePattern, {
      message: this.translate.instant(UserService.usernameInvalidMessage),
    });
    maxLength(path.username, 32);
    // Catches a clash with an existing name as you type instead of after a middleware round trip.
    validateNotIn(path.username, () => this.namesInUse());
    disabled(path.username, { when: () => Boolean(this.editingUser()?.immutable) });

    apply(path.access, (access) => allowedAccessSchema(access, {
      editingUser: this.editingUser,
      preset: this.preset,
      password: () => this.model().auth.password,
    }));
    apply(path.auth, (auth) => authSchema(auth, {
      editingUser: this.editingUser,
      isStigCreate: this.isStigCreate,
      smbAccess: () => this.model().access.smb,
      sshAccess: () => this.model().access.ssh_access,
      homeDirectory: () => this.model().details.home || defaultHomePath,
      shell: () => this.model().details.shell,
    }));
    apply(path.details, (details) => additionalDetailsSchema(details, {
      editingUser: this.editingUser,
      homeEditorOpen: this.userFormStore.homeEditorOpen,
      homeModeLocked: this.userFormStore.homeModeLocked,
    }));

    this.serverErrors.apply(path);
  });

  /** The values the sections read from one another. */
  protected readonly smbAccess = computed(() => this.form.access.smb().value());
  protected readonly sshAccess = computed(() => this.form.access.ssh_access().value());
  protected readonly shellAccess = computed(() => this.form.access.shell_access().value());
  protected readonly username = computed(() => this.form.username().value());

  /**
   * Whether the edit form's home fields differ from what the record was loaded with.
   *
   * `user.update` acts on every home key it is given: a `home` that differs relocates the account
   * and copies the old directory over (`user.do_home_copy`), and a `home_mode` re-applies
   * permissions on it (`filesystem.setperm`, stripping ACLs). So an untouched home must leave the
   * payload entirely — see {@link handleSubmit} — or saving an unrelated change would move and
   * re-permission the user's home.
   */
  private hasHomeDirectoryChanges(editingUser: User): boolean {
    const { home_create: homeCreate, home, home_mode: homeMode } = this.model().details;
    // Empty while the directory's current mode is still being read (or could not be read at all):
    // permissions we never learned are not permissions the user changed.
    const loadedHomeMode = this.userFormStore.homeModeOldValue();

    return Boolean(homeCreate)
      || home !== editingUser.home
      || (!!homeMode && !!loadedHomeMode && loadedHomeMode !== homeMode);
  }

  /**
   * Whether the auxiliary groups differ from the ones the record was loaded with.
   *
   * `user.update` validates every membership it is sent, and some it will no longer accept: root may
   * only be in builtin_administrators, and a legacy builtin membership may not be altered. Resending
   * an untouched list would fail a save that only changed, say, the email — see {@link handleSubmit}.
   *
   * A stored membership in the primary group is not shown, and is no difference while it stays primary.
   */
  private hasGroupChanges(editingUser: User, groups: number[] | undefined): boolean {
    // Read off the model: the payload leaves the primary group out while its field is disabled.
    const isPrimaryKept = this.model().details.group === editingUser.group?.id;
    const loaded = new Set((editingUser.groups ?? []).filter((id) => !isPrimaryKept || id !== editingUser.group?.id));
    const current = new Set(groups ?? []);
    return current.size !== loaded.size || [...current].some((id) => !loaded.has(id));
  }

  protected getHomeCreateWarning(): TranslatedString {
    const { home_create: homeCreate, home } = this.model().details;
    const editingUser = this.editingUser();
    if (editingUser) {
      if (editingUser.immutable || isEmptyHomeDirectory(home) || homeCreate) {
        return '';
      }
      if (this.hasHomeDirectoryChanges(editingUser)) {
        return this.translate.instant(
          'Operation will change permissions on path: {path}',
          { path: `'${String(home)}'` },
        );
      }
    } else if (!homeCreate && home !== defaultHomePath) {
      return this.translate.instant(
        'With this configuration, the existing directory {path} will be used as a home directory without creating a new directory for the user.',
        { path: `'${String(home)}'` },
      );
    }
    return '';
  }

  constructor() {
    super();
    this.userFormStore.loadStigMode();
  }

  ngOnInit(): void {
    // The panel host applies `editUser` after construction; pick it up here.
    const user = this.editUser();
    this.editingUser.set(user);
    this.model.set(user ? editUserFormModel(user) : newUserFormModel(this.preset()));
    this.form().reset();
    this.listenForNamesInUse(user?.username);
  }

  /**
   * The list comes from `userPageEntered`, so opened from a picker it may be empty or stale; an
   * async validator over `user.query` would cover both entry points.
   */
  private listenForNamesInUse(currentName?: string): void {
    this.store$.select(selectUsers).pipe(takeUntilDestroyed(this.destroyRef)).subscribe((users) => {
      this.namesInUse.set(users.map((user) => user.username).filter((name) => name !== currentName));
    });
  }

  private getHomeCreateConfirmation(): Observable<boolean> {
    const warning = this.getHomeCreateWarning();
    if (warning) {
      return this.dialog.confirm({
        title: this.translate.instant('Warning!'),
        message: warning,
      });
    }
    return of(true);
  }

  /**
   * The `user.create` / `user.update` payload. Additional Details leaves out what it holds disabled (an
   * edited user's UID, an immutable user's home), as a Reactive form's value did; the access and
   * authentication values go out whole.
   */
  private buildPayload(): UserUpdate {
    const { username, access, auth } = this.model();
    const details = activeValue(this.form.details);

    return {
      username,
      smb: access.smb,
      webshare: access.webshare,
      ssh_password_enabled: auth.ssh_password_enabled,
      password_disabled: auth.password_disabled,
      password: auth.password,
      sshpubkey: auth.sshpubkey,
      group_create: details.group_create,
      home_create: details.home_create,
      full_name: details.full_name,
      groups: details.groups?.map((group) => +group),
      group: details.group_create ? null : details.group,
      home: details.home,
      home_mode: details.home_mode,
      email: details.email,
      uid: details.uid,
      shell: details.shell,
      sudo_commands: details.sudo_commands_all ? [allCommands] : details.sudo_commands,
      sudo_commands_nopasswd: details.sudo_commands_nopasswd_all ? [allCommands] : details.sudo_commands_nopasswd,
      locked: this.editingUser()?.locked,
    };
  }

  private submitUserRequest(payload: UserUpdate): Observable<User> {
    const editingUser = this.editingUser();
    if (editingUser) {
      return this.userFormStore.updateUser(editingUser.id, payload);
    }
    return this.userFormStore.createUser(payload);
  }

  protected handleSubmit = (): SubmitResult<User, User> => {
    const { stig_password: stigPassword } = this.model().auth;
    let payload = this.buildPayload();

    const isStigCreate = this.isStigCreate();
    const disablePassword = isStigCreate
      ? stigPassword === UserStigPasswordOption.DisablePassword
      : payload.password_disabled;

    if (isStigCreate) {
      // The store decides from this whether to ask for a one-time password once the user exists.
      this.userFormStore.updateSetupDetails({ stigPassword });
    }

    payload = {
      ...payload,
      locked: disablePassword ? false : payload.locked,
      password_disabled: disablePassword,
    };

    if (!payload.password) {
      delete payload.password;
    }

    const editingUser = this.editingUser();
    if (editingUser && !this.hasHomeDirectoryChanges(editingUser)) {
      // Nothing home-related was touched, so say nothing about it: `user.update` would otherwise
      // act on the keys it is handed, relocating and re-permissioning the home directory on a save
      // that was only meant to change, say, shell access.
      delete payload.home;
      delete payload.home_create;
      delete payload.home_mode;
    }

    if (editingUser && !this.hasGroupChanges(editingUser, payload.groups)) {
      delete payload.groups;
    }

    return {
      // Declining the home-directory warning completes without emitting, which `<ix-form>` reads as
      // "nothing happened": no snackbar, no close, Save re-enables.
      request$: this.getHomeCreateConfirmation().pipe(
        filter(Boolean),
        switchMap(() => this.submitUserRequest(payload)),
      ),
      successMessage: this.isNewUser()
        ? this.translate.instant('User created')
        : this.translate.instant('User updated'),
      // Middleware names fields as `user_create.sshpubkey`; the field lives in a section's group.
      onError: (error) => {
        this.serverErrors.handleValidationErrors(error, userFormFieldsMap);
        return true;
      },
      // Hand the created/updated record back to the opener. Most callers just reload, but some
      // (e.g. the API key form's "Add New" username) select the returned User.
      closeWith: (user) => user,
    };
  };
}
