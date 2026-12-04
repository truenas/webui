import {
  ChangeDetectionStrategy, ChangeDetectorRef, Component, computed, DestroyRef, effect, input, Injector, OnInit, inject,
  signal, untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, FieldTree, required, SchemaPathTree, validate,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnChipInputComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent, TnTestIdDirective, TnFilePickerComponent,
} from '@truenas/ui-components';
import { isEqual } from 'lodash-es';
import {
  debounceTime, filter, map,
  of,
  shareReplay,
  skip,
  tap,
  take,
  catchError,
  EMPTY,
} from 'rxjs';
import { mntPath } from 'app/enums/mnt-path.enum';
import { Role, roleNames } from 'app/enums/role.enum';
import { extractApiErrorDetails } from 'app/helpers/api.helper';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { isEmptyHomeDirectory } from 'app/helpers/user.helper';
import { Option } from 'app/interfaces/option.interface';
import { User } from 'app/interfaces/user.interface';
import { DetailsItemComponent } from 'app/modules/details-table/details-item/details-item.component';
import { DetailsTableComponent } from 'app/modules/details-table/details-table.component';
import { IxPermissionsComponent } from 'app/modules/forms/controls/ix-permissions/ix-permissions.component';
import { EditableComponent } from 'app/modules/forms/editable/editable.component';
import { CreateDatasetActionPipe } from 'app/modules/forms/file-picker/create-dataset-action.pipe';
import { FilePickerSourcePipe } from 'app/modules/forms/file-picker/file-picker-source.pipe';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { manualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { validateEmail } from 'app/modules/forms/signal-forms/signal-validators';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';
import { AdditionalDetailsModel } from 'app/pages/credentials/users/user-form/user-form.model';
import { defaultHomePath, UserFormStore } from 'app/pages/credentials/users/user-form/user.store';
import { validateSudoCommands } from 'app/pages/credentials/users/user-form/validators/validate-sudo-commands';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { StorageService } from 'app/services/storage.service';
import { DirectoryQueryOptions, PrincipalOption } from 'app/services/user-directory.service';

/** What the Additional Details rules read from outside the section. */
export interface AdditionalDetailsSchemaContext {
  editingUser: () => User | undefined;
  /** Whether the Home Directory editable is open, which is when a new home needs a path. */
  homeEditorOpen: () => boolean;
  /** Whether the home directory has no permissions to change; see {@link AdditionalDetailsSectionComponent}. */
  homeModeLocked: () => boolean;
}

/** Rules for the Additional Details group. The user form applies them to `path.details`. */
export function additionalDetailsSchema(
  path: SchemaPathTree<AdditionalDetailsModel>,
  context: AdditionalDetailsSchemaContext,
): void {
  const translate = inject(TranslateService);
  const isImmutable = (): boolean => Boolean(context.editingUser()?.immutable);

  // An existing user keeps its UID and primary group setup; an immutable one keeps its home too.
  disabled(path.uid, { when: () => Boolean(context.editingUser()) });
  disabled(path.group_create, { when: () => Boolean(context.editingUser()) });
  disabled(path.group, { when: ({ valueOf }) => valueOf(path.group_create) || isImmutable() });
  disabled(path.home, { when: isImmutable });
  disabled(path.home_create, { when: isImmutable });
  disabled(path.home_mode, { when: () => context.homeModeLocked() });
  disabled(path.sudo_commands, { when: ({ valueOf }) => valueOf(path.sudo_commands_all) });
  disabled(path.sudo_commands_nopasswd, { when: ({ valueOf }) => valueOf(path.sudo_commands_nopasswd_all) });

  validateEmail(path.email);
  validateSudoCommands(path.sudo_commands);
  validateSudoCommands(path.sudo_commands_nopasswd);

  // Creating a home directory needs somewhere to create it, once the editable is open to ask for it.
  required(path.home, { when: ({ valueOf }) => valueOf(path.home_create) && context.homeEditorOpen() });
  validate(path.home, ({ value }) => {
    if (value()?.trim().replace(/\/+$/, '') !== mntPath) {
      return null;
    }
    return {
      kind: 'homeAtMntRoot',
      message: translate.instant('Home directory cannot be set to {mntPath}', { mntPath }),
    };
  });
}

@Component({
  selector: 'ix-additional-details-section',
  templateUrl: './additional-details-section.component.html',
  styleUrl: './additional-details-section.component.scss',
  imports: [
    TnFilePickerComponent,
    FilePickerSourcePipe,
    CreateDatasetActionPipe,
    signalFormImports,
    TnFormSectionComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TnChipInputComponent,
    TnFormFieldComponent,
    TnTestIdDirective,
    TranslateModule,
    IxGroupComboboxComponent,
    IxPermissionsComponent,
    DetailsTableComponent,
    DetailsItemComponent,
    EditableComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdditionalDetailsSectionComponent implements OnInit {
  private storageService = inject(StorageService);
  private filesystemService = inject(FilesystemService);
  private api = inject(ApiService);
  private userFormStore = inject(UserFormStore);
  private cdr = inject(ChangeDetectorRef);
  private errorHandler = inject(ErrorHandlerService);
  private translate = inject(TranslateService);
  private snackbar = inject(SnackbarService);
  private destroyRef = inject(DestroyRef);
  private injector = inject(Injector);

  /** This section's group of the user form; its rules are {@link additionalDetailsSchema}. */
  readonly form = input.required<FieldTree<AdditionalDetailsModel>>();
  readonly editingUser = input<User>();
  readonly username = input('');
  readonly shellAccess = input(false);

  protected readonly InputType = InputType;
  protected selectedRoleName = computed(() => {
    const role = this.userFormStore.role();
    return role ? roleNames.get(role) : '';
  });

  private groupNameCache = new Map<number, string>();

  protected homeDirectoryEmptyValue = computed(() => {
    if (this.editingUser()) {
      if (isEmptyHomeDirectory(this.editingUser()?.home)) {
        return this.translate.instant('None');
      }
      return this.editingUser()?.home || '';
    }

    return this.translate.instant('Not Set');
  });

  protected readonly homeDirectoryViewValue = computed(() => {
    const path = this.form().home().value();
    if (this.form().home_create().value()) {
      if (path && path !== defaultHomePath && !isEmptyHomeDirectory(path)) {
        return this.translate.instant('New directory under {path}', { path });
      }
      return defaultHomePath;
    }
    return path || defaultHomePath;
  });

  readonly groupOptions$ = this.api.query('group.query', [
    ['local', '=', true],
    ['immutable', '=', false],
  ]).pipe(
    map((groups) => groups.map((group) => ({ label: group.group, value: group.id }))),
    tap((options) => {
      options.forEach((option) => this.groupNameCache.set(option.value, option.label));
    }),
    shareReplay({ bufferSize: 1, refCount: true }),
  );

  /**
   * The edited user's own auxiliary groups, named.
   *
   * `groupOptions$` offers mutable groups only, so a membership in an immutable one (root's `root`
   * group, a legacy builtin) would otherwise be a bare id. It is still part of the list `user.update`
   * is sent, and may be what the backend refuses, so it has to be recognisable to be removed.
   */
  private readonly membershipOptions = signal<Option[]>([]);

  private readonly mutableGroupOptions = toSignal(this.groupOptions$);

  protected readonly auxGroupOptions = computed(() => {
    const options = this.mutableGroupOptions() ?? [];
    const offered = new Set<Option['value']>(options.map((option) => option.value));
    return [...options, ...this.membershipOptions().filter((option) => !offered.has(option.value))];
  });

  /**
   * The group the user already has, so the field names it on load.
   *
   * The value is a group id and the directory is not queried until the field is
   * focused, so without this an edit form opens showing the raw number. The
   * loaded user carries the name alongside the id, which is all it takes.
   */
  protected readonly primaryGroupExtraOptions = signal<PrincipalOption[]>([]);

  /**
   * The primary group is stored by id, and only a local, editable group can be
   * one. A plain object rather than the old stateful provider: the field owns
   * the paging cursor, so nothing has to be reconstructed to reset it.
   */
  protected readonly primaryGroupOptions: DirectoryQueryOptions = {
    valueField: 'id',
    localOnly: true,
    mutableOnly: true,
  };

  protected readonly roleGroupMap = new Map<Role, string>([
    [Role.FullAdmin, 'builtin_administrators'],
    [Role.SharingAdmin, 'truenas_sharing_administrators'],
    [Role.ReadonlyAdmin, 'truenas_readonly_administrators'],
  ]);

  readonly treeNodeProvider = this.filesystemService.getFilesystemNodeProvider({ directoriesOnly: true });

  protected readonly shouldShowPermissions = computed(() => this.form().home().value() !== defaultHomePath);

  protected readonly hasRealHomePath = computed(() => {
    const home = this.form().home().value();
    return !!home && home !== defaultHomePath && !isEmptyHomeDirectory(home);
  });

  protected readonly shellOptions = signal<Option[]>([]);

  constructor() {
    // Reruns on role changes only; the group list is read, not tracked, and a role picked before it loads is skipped.
    effect(() => {
      const selectedRole = this.userFormStore.role();
      untracked(() => this.applyRoleGroups(selectedRole, this.mutableGroupOptions()));
    });
  }

  ngOnInit(): void {
    const editingUser = this.editingUser();
    if (editingUser) {
      this.setupEditUserForm(editingUser);
    } else {
      this.setHomeSharePath();
    }
    this.setupShellUpdate();
    this.detectHomeDirectoryChanges();
    this.listenValueChanges();
  }

  protected onHomeEditableOpened(): void {
    this.userFormStore.homeEditorOpen.set(true);
    if (this.editingUser()) return;

    // Opened to show a server error on the path: leave the path as it is, so the error still applies.
    if (this.form().home().errors().some((error) => error.kind === manualValidateErrorKey)) return;

    this.syncHomePath(this.form().home_create().value(), true);
  }

  protected onHomeEditableClosed(): void {
    this.userFormStore.homeEditorOpen.set(false);
    if (this.editingUser()) return;

    this.syncHomePath(this.form().home_create().value(), false);
  }

  /**
   * A new home needs a path picked while the editable is open, so the `/var/empty` placeholder gives way
   * to an empty field; once it closes, or no home is being created, an empty path falls back to it.
   */
  private syncHomePath(isCreating: boolean, isOpen: boolean): void {
    const home = this.form().home().value;
    if (isCreating && isOpen) {
      if (home() === defaultHomePath) {
        home.set('');
      }
    } else if (!home()) {
      home.set(defaultHomePath);
    }
  }

  protected getPrimaryGroupName(): string {
    if (this.form().group_create().value()) {
      return this.translate.instant('New {username} group', { username: this.username() });
    }

    const id = this.form().group().value();
    if (id) {
      return this.translate.instant('Primary Group: {groupName}', { groupName: this.groupNameCache.get(id) || String(id) });
    }

    return '';
  }

  protected getAuxGroupNames(): string[] {
    const ids = this.form().groups().value() || [];
    return ids.map((id) => this.groupNameCache.get(id) || String(id));
  }

  protected ensureAllGroupNames(): void {
    const ids = new Set<number>(this.form().groups().value() || []);
    if (!this.form().group_create().value()) {
      const id = this.form().group().value();
      if (id) {
        ids.add(id);
      }
    }

    this.resolveGroupNames(Array.from(ids));
  }

  protected getSudoCommands(): string {
    if (this.form().sudo_commands_all().value()) {
      return this.translate.instant('All');
    }

    return this.form().sudo_commands().value()?.join(', ') || '';
  }

  protected getSudoCommandsNoPasswd(): string {
    if (this.form().sudo_commands_nopasswd_all().value()) {
      return this.translate.instant('All');
    }

    return this.form().sudo_commands_nopasswd().value()?.join(', ') || '';
  }

  private resolveGroupNames(ids: number[]): void {
    const missingIds = ids.filter((groupId) => !this.groupNameCache.has(groupId));
    if (!missingIds.length) {
      return;
    }

    missingIds.forEach((missingId) => this.groupNameCache.set(missingId, ''));
    this.api.query('group.query', [['id', 'in', missingIds]]).pipe(
      take(1),
      tap((groups) => {
        groups.forEach((group) => {
          const name = group.group || group.name;
          this.groupNameCache.set(group.id, name);
        });
        this.cdr.markForCheck();
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe();
  }

  /**
   * The edited record's values are already in the model (`editUserFormModel`). What is left is what has to
   * be looked up: group names, and the home directory's current mode.
   */
  private setupEditUserForm(user: User): void {
    const auxGroups = user.groups.filter((id) => id !== user.group?.id);
    // Only with a name to pin: an id paired with nothing to call it is what the
    // field would have shown anyway.
    if (user.group?.bsdgrp_group) {
      this.primaryGroupExtraOptions.set([{
        label: ignoreTranslation(user.group.bsdgrp_group),
        value: user.group.id,
      }]);
    }

    // Permissions can only be changed on a real directory the account may move.
    this.userFormStore.homeModeLocked.set(
      Boolean(user.immutable) || isEmptyHomeDirectory(user.home) || user.home === defaultHomePath,
    );

    if (user?.home && !isEmptyHomeDirectory(user.home) && user.home !== defaultHomePath) {
      // For real home directories, check actual filesystem permissions
      this.storageService.filesystemStat(user.home)
        .pipe(
          take(1),
          catchError((error: unknown) => {
            const apiError = extractApiErrorDetails(error);
            if (apiError?.reason?.includes('[ENOENT]')) {
              return of(null);
            }
            this.errorHandler.showErrorModal(error);
            // The mode could not be read, so the field keeps what the form was built with.
            // Record that as the baseline anyway: left unset, an untouched form would look
            // like a permissions change forever, and a deliberate one could not be told apart
            // from it — see `hasHomeDirectoryChanges` in the user form.
            this.userFormStore.updateSetupDetails({
              homeModeOldValue: this.form().home_mode().value(),
            });
            return EMPTY;
          }),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe((stat) => {
          if (stat) {
            const homeMode = stat.mode.toString(8).substring(2, 5);
            this.form().home_mode().value.set(homeMode);
            this.form().default_permissions().value.set(homeMode === '700');
            this.userFormStore.updateSetupDetails({ homeModeOldValue: homeMode });
          } else {
            // The directory is gone, so there are no permissions to change on it.
            this.form().home_mode().value.set('700');
            this.form().default_permissions().value.set(true);
            this.userFormStore.homeModeLocked.set(true);
            this.userFormStore.updateSetupDetails({ homeModeOldValue: '700' });
          }
          // The mode read off disk is what the record was loaded with, not an edit.
          this.form().home_mode().reset();
          this.form().default_permissions().reset();
        });
    } else {
      // `/var/empty`, or no home at all: nothing to read, so the baseline is the mode the form shows.
      this.userFormStore.updateSetupDetails({ homeModeOldValue: '700' });
    }

    this.loadMembershipOptions(auxGroups);
    if (user.group?.id) {
      this.resolveGroupNames([user.group.id]);
    }
  }

  private loadMembershipOptions(ids: number[]): void {
    if (!ids.length) {
      return;
    }

    ids.filter((id) => !this.groupNameCache.has(id)).forEach((id) => this.groupNameCache.set(id, ''));
    this.api.query('group.query', [['id', 'in', ids]]).pipe(
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((groups) => {
      const options = groups.map((group) => ({ label: group.group || group.name, value: group.id }));
      options.forEach((option) => this.groupNameCache.set(option.value, option.label));
      this.membershipOptions.set(options);
      this.cdr.markForCheck();
    });
  }

  /**
   * Calls `handler` with each new value of `source`, not with the one it starts with: the edited record is
   * in the model before this section starts, and loading it is not a change to react to.
   */
  private onChange<T>(source: () => T, handler: (value: T) => void): void {
    const value = computed<T>(source, { equal: (a: T, b: T) => isEqual(a, b) });
    toObservable(value, { injector: this.injector }).pipe(
      skip(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((current: T) => handler(current));
  }

  private listenValueChanges(): void {
    this.onChange(() => this.form().group().value(), (primaryGroupId) => {
      if (primaryGroupId == null) return;
      const auxGroups = this.form().groups().value();
      const filtered = auxGroups.filter((id) => id !== primaryGroupId);
      if (filtered.length !== auxGroups.length) {
        this.form().groups().value.set(filtered);
        const groupName = this.groupNameCache.get(primaryGroupId) || String(primaryGroupId);
        this.snackbar.open({
          message: this.translate.instant('{groupName} was removed from auxiliary groups.', { groupName }),
        });
      }
    });

    this.onChange(() => this.form().groups().value(), (auxGroupIds) => {
      const primaryGroupId = this.form().group().value();
      if (primaryGroupId != null && auxGroupIds.includes(primaryGroupId)) {
        const groupName = this.groupNameCache.get(primaryGroupId) || String(primaryGroupId);
        this.form().group().value.set(null);
        this.snackbar.open({
          message: this.translate.instant('{groupName} was removed as primary group.', { groupName }),
        });
      }
    });

    // Taking the role's group out of the auxiliary groups takes the role away. Checked on load too, as
    // before: a role whose group the account is not in is not one it holds.
    toObservable(this.form().groups().value, { injector: this.injector }).pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((groups) => {
      const currentRole = this.userFormStore.role();
      const requiredGroup = this.roleGroupMap.get(currentRole);
      const groupNames = groups.map((id) => this.groupNameCache.get(id));

      if (groupNames.includes('')) {
        return;
      }

      if ((requiredGroup && !groupNames.includes(requiredGroup)) || !groups.length) {
        this.userFormStore.updateSetupDetails({ role: null });
      }
    });

    // Default Permissions is the 700 mode; picking another mode unticks it, and ticking it picks 700.
    this.onChange(() => this.form().home_mode().value(), (homeMode) => {
      const isDefaultPermissions = homeMode === '700';
      if (this.form().default_permissions().value() !== isDefaultPermissions) {
        this.form().default_permissions().value.set(isDefaultPermissions);
      }
    });

    this.onChange(() => this.form().default_permissions().value(), (isDefault) => {
      if (isDefault && this.form().home_mode().value() !== '700') {
        this.form().home_mode().value.set('700');
      }
    });
  }

  private applyRoleGroups(selectedRole: Role | null, groupOptions: Option[] | undefined): void {
    if (!groupOptions) {
      return;
    }

    const groups = this.form().groups().value;
    if (selectedRole === null) {
      groups.set(groups().filter((groupId) => {
        const groupName = groupOptions.find((group) => group.value === groupId)?.label as string;
        return !Array.from(this.roleGroupMap.values()).includes(groupName);
      }));
      return;
    }

    const groupLabel = this.roleGroupMap.get(selectedRole);
    const groupId = groupOptions.find((group) => group.label === groupLabel)?.value;
    if (groupId) {
      groups.set([groupId as number]);
    }
  }

  private setupShellUpdate(): void {
    type GroupIds = readonly [number | null, number[]];
    const groupIds = computed<GroupIds>(
      () => [this.form().group().value(), this.form().groups().value()],
      { equal: (a: GroupIds, b: GroupIds) => isEqual(a, b) },
    );
    toObservable(groupIds, { injector: this.injector }).pipe(
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(([group, groups]: GroupIds) => {
      this.updateShellOptions(group, groups);
    });

    // A new user with Shell Access gets the default shell; an edited one only when it had no login shell.
    // Taking Shell Access away always leaves the no-login one.
    this.onChange(() => this.shellAccess(), (shellAccess) => {
      if (!shellAccess) {
        this.setNoLoginShell();
      } else if (!this.editingUser() || this.form().shell().value()?.includes('nologin')) {
        this.setFirstShellOption();
      }
    });
  }

  private updateShellOptions(group: number | null, groups: number[]): void {
    const ids = new Set<number>(groups);
    if (group) {
      ids.add(group);
    }

    this.api.call('user.shell_choices', [Array.from(ids)])
      .pipe(choicesToOptions(), takeUntilDestroyed(this.destroyRef))
      .subscribe((options) => {
        const filtered = options.filter((option) => !(option.value as string).includes('nologin'));
        this.shellOptions.set(filtered.toSorted((a, b) => a.label.localeCompare(b.label)));
      });
  }

  private setFirstShellOption(): void {
    this.api.call('user.shell_choices', [this.form().groups().value()]).pipe(
      choicesToOptions(),
      filter((shells) => shells.length > 0),
      take(1),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((shells) => {
      const defaultShell = (shells.find((shell) => shell.label.includes('zsh'))?.value || shells[0].value) as string;
      const shell = this.form().shell().value;

      if (!shell() || shell().includes('nologin')) {
        shell.set(defaultShell);
      }
    });
  }

  private setNoLoginShell(): void {
    this.form().shell().value.set('/usr/sbin/nologin');
  }

  private detectHomeDirectoryChanges(): void {
    this.onChange(() => this.form().home().value(), (home) => {
      // Without a new directory to create, an emptied path means no home: the `/var/empty` placeholder.
      if ((!home || home.trim() === '') && !this.form().home_create().value()) {
        this.form().home().value.set(defaultHomePath);
      }

      const normalizedHome = this.form().home().value();
      this.userFormStore.homeModeLocked.set(
        isEmptyHomeDirectory(normalizedHome)
        || normalizedHome === defaultHomePath
        || Boolean(this.editingUser()?.immutable),
      );
    });

    this.onChange(() => this.form().home_create().value(), (checked) => {
      this.syncHomePath(checked, this.userFormStore.homeEditorOpen());
      if (checked) {
        this.form().home_mode().value.set('700');
        this.form().default_permissions().value.set(true);
      }
    });
  }

  private setHomeSharePath(): void {
    this.api.query('sharing.smb.query', [
      ['enabled', '=', true],
      ['options.home', '=', true],
    ]).pipe(
      filter((shares) => !!shares?.length),
      map((shares) => shares[0].path),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((homeSharePath) => {
      this.form().home().value.set(homeSharePath);
    });
  }
}
