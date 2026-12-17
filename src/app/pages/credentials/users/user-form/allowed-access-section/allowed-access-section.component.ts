import {
  ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked,
} from '@angular/core';
import {
  disabled, FieldTree, required, SchemaPathTree, validate,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnCheckboxLabelDirective, TnFormErrorsComponent, TnFormSectionComponent, TnIconComponent,
  TnSelectComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { Role, roleNames } from 'app/enums/role.enum';
import { User, UserFormPreset } from 'app/interfaces/user.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SplitTagPipe } from 'app/modules/pipes/split-tag/split-tag.pipe';
import { AllowedAccessModel } from 'app/pages/credentials/users/user-form/user-form.model';
import { UserFormStore } from 'app/pages/credentials/users/user-form/user.store';
import { DocsUrlService } from 'app/services/docs-url.service';

/** What the Allow Access rules read from outside the section. */
export interface AllowedAccessSchemaContext {
  editingUser: () => User | undefined;
  preset: () => UserFormPreset | undefined;
  /** The new password, which turning SMB on for an edited user needs. */
  password: () => string;
}

/** The kind of the error an edited user gets for turning SMB on without a new password. */
export const smbPasswordErrorKind = 'smb';

/** Rules for the Allow Access group. The user form applies them to `path.access`. */
export function allowedAccessSchema(
  path: SchemaPathTree<AllowedAccessModel>,
  context: AllowedAccessSchemaContext,
): void {
  const translate = inject(TranslateService);
  // The root user may not be in the WebShare group or hold any role but Full Admin.
  const isRoot = (): boolean => context.editingUser()?.uid === 0;

  disabled(path.webshare, { when: isRoot });
  disabled(path.truenas_access, { when: isRoot });
  disabled(path.role, { when: isRoot });
  disabled(path.smb, { when: () => !context.editingUser() && Boolean(context.preset()?.locked?.includes('smb')) });
  // SSH logins need a shell, so SSH access holds Shell Access on.
  disabled(path.shell_access, { when: ({ valueOf }) => valueOf(path.ssh_access) });
  required(path.role, { when: ({ valueOf }) => valueOf(path.truenas_access) });

  // The API wants the password reset when an edit turns SMB on: SMB authentication needs a hash of it.
  validate(path, ({ value }) => {
    const user = context.editingUser();
    if (!value().smb || !user || user.smb || context.password()?.trim()) {
      return null;
    }
    return {
      kind: smbPasswordErrorKind,
      message: translate.instant('Password must be reset in order to enable SMB authentication'),
    };
  });
}

@Component({
  selector: 'ix-allowed-access-section',
  templateUrl: './allowed-access-section.component.html',
  styleUrl: './allowed-access-section.component.scss',
  imports: [
    signalFormImports,
    TnIconComponent,
    TnSelectComponent,
    TnFormSectionComponent,
    TnFormErrorsComponent,
    TnTestIdDirective,
    TnCheckboxComponent,
    TnCheckboxLabelDirective,
    TranslateModule,
    SplitTagPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllowedAccessSectionComponent {
  private userFormStore = inject(UserFormStore);
  private docsUrl = inject(DocsUrlService);

  /** This section's group of the user form; its rules are {@link allowedAccessSchema}. */
  readonly form = input.required<FieldTree<AllowedAccessModel>>();
  readonly editingUser = input<User>();

  // One sentence for translators; `splitTag` renders the <link> part as the docs link.
  protected readonly customRolesHint = T('Learn about <link>custom roles</link>.');
  protected readonly customRolesUrl = computed(() => {
    return this.docsUrl.versioned('https://www.truenas.com/docs/scale/credentials/adminroles/');
  });

  protected readonly roles = [
    { label: roleNames.get(Role.FullAdmin), value: Role.FullAdmin },
    { label: roleNames.get(Role.SharingAdmin), value: Role.SharingAdmin },
    { label: roleNames.get(Role.ReadonlyAdmin), value: Role.ReadonlyAdmin },
  ];

  protected readonly smbPasswordError = computed(() => {
    return this.form()().errors().find((error) => error.kind === smbPasswordErrorKind)?.message;
  });

  /**
   * The access role dropdown is shown if the TrueNAS access checkbox is checked OR the user being edited
   * is root, just to show that the root user does have a role.
   */
  protected readonly showAccessRoleControl = computed(() => {
    return this.form().truenas_access().value() || this.editingUser()?.uid === 0;
  });

  constructor() {
    // SSH logins need a shell, so granting SSH grants Shell Access too (and the rules lock it on).
    effect(() => {
      if (this.form().ssh_access().value()) {
        untracked(() => this.form().shell_access().value.set(true));
      }
    });

    // The role the rest of the form acts on (the role's group, its name in Additional Details) is only
    // the picked one while TrueNAS Access is on.
    effect(() => {
      const access = this.form();
      const role = access.truenas_access().value() ? access.role().value() : null;
      untracked(() => this.userFormStore.updateSetupDetails({ role }));
    });

    // Additional Details drops the role when its group is taken out of the auxiliary groups. A new user's
    // picker follows; an edited one keeps showing the role the account was loaded with.
    effect(() => {
      const role = this.userFormStore.role();
      if (!role && !this.editingUser()) {
        untracked(() => this.form().role().value.set(null));
      }
    });
  }
}
