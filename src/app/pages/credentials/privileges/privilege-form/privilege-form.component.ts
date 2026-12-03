import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, OnInit, computed, signal, inject,
  DestroyRef, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, required,
} from '@angular/forms/signals';
import { Store } from '@ngrx/store';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import {
  Observable, combineLatest, finalize, map, of, switchMap,
} from 'rxjs';
import { DirectoryServiceStatus } from 'app/enums/directory-services.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { Role, roleNames } from 'app/enums/role.enum';
import { helptextPrivilege } from 'app/helptext/account/priviledge';
import { DirectoryServicesStatus, toDirectoryServicesStatus } from 'app/interfaces/directoryservices-status.interface';
import { Privilege, PrivilegeUpdate, toPrivilegeRole } from 'app/interfaces/privilege.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupChipsComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-chips.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { ApiService } from 'app/modules/websocket/api.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { DirectoryQueryOptions } from 'app/services/user-directory.service';
import { AppState } from 'app/store';
import { generalConfigUpdated } from 'app/store/system-config/system-config.actions';
import { waitForGeneralConfig } from 'app/store/system-config/system-config.selectors';

interface PrivilegeFormModel {
  name: string;
  local_groups: string[];
  ds_groups: string[];
  web_shell: boolean;
  roles: Role[];
}

@Component({
  selector: 'ix-privilege-form',
  templateUrl: './privilege-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    IxGroupChipsComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TnButtonComponent,
    TranslateModule,
    AsyncPipe,
  ],
  providers: [SignalFormErrors],
})
export class PrivilegeFormComponent extends IxFormHostForm<boolean, PrivilegeFormModel> implements OnInit {
  private destroyRef = inject(DestroyRef);
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private entitlements = inject(EntitlementsService);
  private serverErrors = inject(SignalFormErrors);
  private store$ = inject<Store<AppState>>(Store);

  protected readonly requiredRoles = [Role.PrivilegeWrite];

  /** Row to edit, passed in by `FormSidePanelService.open`. Absent for Add. */
  readonly editPrivilege = input<Privilege | undefined>(undefined);

  protected isEnablingDsAuth = signal(false);
  protected dsAuthEnabled = signal(false);
  private dsStatus = signal<DirectoryServicesStatus | null>(null);

  /**
   * Local groups only, built-ins included: a privilege can legitimately be
   * granted to a built-in local group, so this deliberately does not ask for
   * `mutableOnly`.
   */
  protected readonly localGroupsOptions: DirectoryQueryOptions = { localOnly: true };

  protected readonly helptext = helptextPrivilege;
  protected readonly hasDirectoryServices = this.entitlements.entitled(EntitlementFeature.DirectoryServicesAuth);

  private readonly model = signal<PrivilegeFormModel>({
    name: '',
    local_groups: [],
    ds_groups: [],
    web_shell: false,
    roles: [],
  });

  /** A built-in privilege keeps its name and roles; disabled fields are left out of the update. */
  private readonly isBuiltin = computed(() => Boolean(this.editPrivilege()?.builtin_name));

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    disabled(path.name, { when: () => this.isBuiltin() });
    disabled(path.roles, { when: () => this.isBuiltin() });
    // The field only renders with the entitlement. When it renders, its chips look names up as they are typed.
    hidden(path.ds_groups, { when: () => !this.hasDirectoryServices() });
    validatePrincipalExists(path.ds_groups, { kind: 'group' });
    this.serverErrors.apply(path);
  });

  protected existingPrivilege: Privilege | undefined;

  readonly rolesOptions$ = this.api.query('privilege.roles').pipe(
    map((roles) => {
      const sortedRoles = roles.map(toPrivilegeRole).toSorted((a, b) => {
        // Show compound roles first, then sort by name.
        if (a.builtin === b.builtin) {
          return a.name.localeCompare(b.name);
        }

        return a.builtin ? 1 : -1;
      });

      return sortedRoles.map((role) => ({
        label: this.translate.instant(roleNames.get(role.name) || role.name),
        value: role.name,
      }));
    }),
  );


  ngOnInit(): void {
    this.existingPrivilege = this.editPrivilege();

    if (this.existingPrivilege) {
      this.setPrivilegeForEdit(this.existingPrivilege);
    }

    // Load current ds_auth status
    this.store$.pipe(
      waitForGeneralConfig,
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((generalConfig) => {
      this.dsAuthEnabled.set(generalConfig.ds_auth);
    });

    // Load directory services status once on init (cache it)
    this.api.call('directoryservices.status').pipe(
      map(toDirectoryServicesStatus),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((status) => {
      this.dsStatus.set(status);
    });
  }

  private setPrivilegeForEdit(existingPrivilege: Privilege): void {
    this.model.set({
      name: existingPrivilege.name,
      local_groups: existingPrivilege.local_groups.map(
        (group) => group.group || this.translate.instant('Missing group - {gid}', { gid: group.gid }),
      ),
      ds_groups: existingPrivilege.ds_groups.map((group) => group.group),
      web_shell: existingPrivilege.web_shell,
      roles: [...existingPrivilege.roles],
    });
    this.form().reset();
  }

  /**
   * Whether to offer turning on directory service authentication: the privilege has directory service
   * groups, the system is entitled to the feature, ds_auth is still off, and a directory service is enabled.
   * Recomputed whenever the groups, the general config or the directory services status change, so editing
   * a privilege that already has directory service groups shows it once both answers arrive.
   */
  protected readonly showDsAuthButton = computed(() => {
    if (!this.model().ds_groups.length || !this.hasDirectoryServices() || this.dsAuthEnabled()) {
      return false;
    }
    const status = this.dsStatus();
    return Boolean(status?.type && status.status !== DirectoryServiceStatus.Disabled);
  });

  /**
   * Enables DS authentication immediately when the button is clicked.
   * This is a separate operation from saving the privilege.
   */
  protected enableDsAuth(): void {
    this.isEnablingDsAuth.set(true);

    this.api.call('system.general.update', [{ ds_auth: true }]).pipe(
      finalize(() => {
        this.isEnablingDsAuth.set(false);
        this.store$.dispatch(generalConfigUpdated());
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: () => {
        // Update local state to hide the button
        this.dsAuthEnabled.set(true);
      },
      error: (error: unknown) => {
        this.serverErrors.handleValidationErrors(error);
      },
    });
  }

  protected handleSubmit = (): SubmitResult => {
    // Resolve all group names to UIDs before submitting.
    const request$ = combineLatest([this.localGroupsUids$, this.dsGroupsUids$]).pipe(
      switchMap(([localGroups, dsGroups]) => {
        // Name and roles of a built-in privilege are disabled, so they are left out of the update.
        const active = activeValue(this.form);
        const values: PrivilegeUpdate = {
          name: active.name,
          local_groups: localGroups,
          ds_groups: dsGroups,
          web_shell: active.web_shell,
          roles: active.roles,
        };

        return this.existingPrivilege
          ? this.api.call('privilege.update', [this.existingPrivilege.id, values])
          : this.api.call('privilege.create', [values]);
      }),
    );

    return {
      request$,
      successMessage: this.existingPrivilege
        ? this.translate.instant('Privilege updated')
        : this.translate.instant('Privilege created'),
    };
  };

  /**
   * Resolves local group names to GIDs.
   *
   * Uses a single batch query with 'group in' filter to avoid N+1 queries.
   * This is more efficient than querying each group individually.
   *
   * Throws an error if any requested groups are not found, preventing silent data loss.
   *
   * @returns Observable of group IDs (gids)
   * @throws Error if any requested groups don't exist
   */
  private get localGroupsUids$(): Observable<number[]> {
    const groupNames = this.model().local_groups;
    if (!groupNames.length) {
      return of([]);
    }

    // Fetch all groups in a single batch query
    return this.api.query('group.query', [
      ['local', '=', true],
      ['group', 'in', groupNames],
    ]).pipe(
      map((groups) => {
        // Validate that all requested groups were found
        const foundNames = new Set(groups.map((group) => group.group));
        const missingGroups = groupNames.filter((name) => !foundNames.has(name));

        if (missingGroups.length > 0) {
          throw new Error(this.translate.instant(
            'The following local groups were not found: {groups}. They may have been deleted.',
            { groups: missingGroups.join(', ') },
          ));
        }

        return groups.map((group) => group.gid);
      }),
    );
  }

  /**
   * Resolves directory service group names to GIDs.
   *
   * Uses a single batch query with 'group in' filter to avoid N+1 queries.
   * This is more efficient than querying each group individually.
   *
   * Throws an error if any requested groups are not found, preventing silent data loss.
   *
   * @returns Observable of group IDs (gids)
   * @throws Error if any requested groups don't exist
   */
  private get dsGroupsUids$(): Observable<number[]> {
    const groupNames = this.model().ds_groups;
    if (!groupNames.length) {
      return of([]);
    }

    // Fetch all groups in a single batch query
    return this.api.query('group.query', [
      ['local', '=', false],
      ['group', 'in', groupNames],
    ]).pipe(
      map((groups) => {
        // Validate that all requested groups were found
        const foundNames = new Set(groups.map((group) => group.group));
        const missingGroups = groupNames.filter((name) => !foundNames.has(name));

        if (missingGroups.length > 0) {
          throw new Error(this.translate.instant(
            'The following directory service groups were not found: {groups}. They may have been deleted.',
            { groups: missingGroups.join(', ') },
          ));
        }

        return groups.map((group) => group.gid);
      }),
    );
  }
}
