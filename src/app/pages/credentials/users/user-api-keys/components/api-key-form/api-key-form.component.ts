import {
  ChangeDetectionStrategy, Component, computed, DestroyRef, input, OnInit, signal, inject,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import {
  disabled, form, hidden, maxLength, required,
} from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnCheckboxComponent, TnDateInputComponent, TnDialog, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent,
} from '@truenas/ui-components';
import { startOfTomorrow } from 'date-fns';
import { filter, map } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { helptextApiKeys } from 'app/helptext/api-keys';
import {
  ApiKey, toApiKey, toApiKeyCreateArgs, toApiKeyUpdateArgs,
} from 'app/interfaces/api-key.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { validateFutureDate, validateNotIn } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  KeyCreatedDialog,
} from 'app/pages/credentials/users/user-api-keys/components/key-created-dialog/key-created-dialog.component';
import { DirectoryQueryOptions } from 'app/services/user-directory.service';

interface ApiKeyFormModel {
  name: string;
  username: string;
  expires_at: Date | null;
  nonExpiring: boolean;
  reset: boolean;
}

@Component({
  selector: 'ix-api-key-form',
  templateUrl: './api-key-form.component.html',
  styleUrls: ['./api-key-form.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    IxUserComboboxComponent,
    TnCheckboxComponent,
    TnDateInputComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ApiKeyFormComponent extends IxFormHostForm<boolean, ApiKeyFormModel> implements OnInit {
  private tnDialog = inject(TnDialog);
  private api = inject(ApiService);
  private authService = inject(AuthService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);
  private destroyRef = inject(DestroyRef);

  /** API key being edited; absent when adding. Supplied by the `<tn-side-panel>` host. */
  readonly editingKey = input<ApiKey | undefined>(undefined);
  /** Pre-selected username (e.g. opened from a user's access card). */
  readonly presetUsername = input<string | undefined>(undefined);

  /** A picked day is midnight, which middleware already counts as past when it is today. */
  protected readonly minExpiryDate = startOfTomorrow();
  protected readonly editingRow = signal<ApiKey | undefined>(undefined);
  protected readonly isNew = computed(() => !this.editingRow());
  protected readonly requiredRoles = [Role.ApiKeyWrite, Role.SharingAdmin, Role.ReadonlyAdmin];
  protected readonly isFullAdmin = toSignal(this.authService.hasRole([Role.FullAdmin]));
  /**
   * Reset is offered to a full admin only. The check used to compare the signed-in user with the form's
   * username as well, but the username is disabled while editing, which is the only time Reset shows,
   * so that half never matched.
   */
  protected readonly isAllowedToReset = computed(() => Boolean(this.isFullAdmin()));

  protected readonly currentUsername$ = this.authService.user$.pipe(
    filter((user) => !!user),
    map((user) => user.pw_name),
  );

  protected readonly username = toSignal(this.currentUsername$);
  protected readonly tooltips = {
    reset: helptextApiKeys.reset.tooltip,
    nonExpiring: helptextApiKeys.nonExpiring.tooltip,
  };

  /** Names of the existing keys, loaded when adding one: a new key may not reuse them. */
  private readonly forbiddenNames = signal<string[]>([]);

  private readonly model = signal<ApiKeyFormModel>({
    name: '',
    username: '',
    expires_at: null,
    nonExpiring: true,
    reset: false,
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    maxLength(path.name, 200);
    // Filled for a new key only; a renamed key is left to middleware, as before.
    validateNotIn(path.name, () => this.forbiddenNames());
    required(path.username);
    disabled(path.username, { when: () => !this.isNew() });
    hidden(path.expires_at, { when: ({ valueOf }) => valueOf(path.nonExpiring) });
    validateFutureDate(path.expires_at);
    this.serverErrors.apply(path);
  });

  /**
   * Local users are narrowed to those that actually have a role, but directory service users are
   * matched on `local` instead: group membership is not available from nss_winbind during
   * getpwall/getgrall, so `roles` in `user.query` output is always empty for them and cannot be
   * treated as authoritative. Their roles come from the privileges of their directory service groups.
   *
   * The picker pages this query (50 per page, filtered by the typed username), so a directory
   * service with thousands of users is never enumerated in one go.
   */
  /**
   * Narrows the field to users that have a role, and is also what its "Add New"
   * row creates against. The field is only rendered for a full admin, so no
   * query can be issued for a user who could never see the result.
   */
  protected readonly userDirectoryOptions: DirectoryQueryOptions = {
    queryParams: [
      [['OR', [[['roles', '!=', []]], [['local', '=', false]]]]],
      { select: ['username', 'id', 'uid', 'local'], order_by: ['username'] },
    ],
  };

  ngOnInit(): void {
    const editingKey = this.editingKey();

    if (editingKey) {
      this.editingRow.set(editingKey);
      this.model.set({
        name: editingKey.name,
        username: editingKey.username ?? '',
        expires_at: editingKey.expires_at?.$date ? new Date(editingKey.expires_at.$date) : null,
        nonExpiring: !editingKey.expires_at?.$date,
        reset: false,
      });
      this.form().reset();
    } else {
      this.loadForbiddenNames();
      const username = this.presetUsername() || this.username();
      if (username) {
        this.model.update((model) => ({ ...model, username }));
      }
    }
  }

  private loadForbiddenNames(): void {
    this.api.query('api_key.query', [], { select: ['name'], order_by: ['name'] }).pipe(
      map((keys) => keys.map((key) => key.name)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: (names) => this.forbiddenNames.set(names),
      // As before: a failed lookup leaves the check to middleware.
      error: (error: unknown) => console.error(error),
    });
  }

  protected handleSubmit = (): SubmitResult<boolean, ApiKey> => {
    const { name, username, reset } = this.model();
    // Hidden while the key is non-expiring, so an earlier pick is left out.
    const expiresAtValue = activeValue(this.form).expires_at;
    const expiresAt = expiresAtValue ? { $date: expiresAtValue.getTime() } : null;

    const editingRow = this.editingRow();
    const request$ = (editingRow
      ? this.api.call('api_key.update', [editingRow.id, toApiKeyUpdateArgs({ name, reset, expires_at: expiresAt })])
      : this.api.call('api_key.create', [toApiKeyCreateArgs({ name, username, expires_at: expiresAt })])
    ).pipe(map(toApiKey));

    return {
      request$,
      // A freshly generated key is reported by the dialog below, which is a stronger
      // confirmation than a snackbar — only a save that produced no key needs one.
      successMessage: (result) => (result.key ? null : this.translate.instant('API Key Updated')),
      onSuccess: (result) => {
        if (result.key) {
          this.tnDialog.open(KeyCreatedDialog, { data: result.key });
        }
      },
    };
  };
}
