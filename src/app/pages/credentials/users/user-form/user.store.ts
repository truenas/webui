import { computed, Injectable, signal, inject } from '@angular/core';
import { tapResponse } from '@ngrx/operators';
import { patchState, signalState } from '@ngrx/signals';
import { rxMethod } from '@ngrx/signals/rxjs-interop';
import { TnDialog } from '@truenas/ui-components';
import {
  map, Observable, of, pipe, switchMap,
} from 'rxjs';
import { Role } from 'app/enums/role.enum';
import {
  toUser, toUserCreateArgs, User, UserUpdate,
} from 'app/interfaces/user.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { OneTimePasswordCreatedDialog } from 'app/pages/credentials/users/one-time-password-created-dialog/one-time-password-created-dialog.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

export enum UserStigPasswordOption {
  DisablePassword = 'disable_password',
  OneTimePassword = 'one_time_password',
}

export const defaultHomePath = '/var/empty';
export const defaultRole = 'prompt' as Role;

export interface UserFormSetupDetails {
  role: Role | null;
  stigPassword: UserStigPasswordOption;
  homeModeOldValue: string;
}

export interface UserFormState {
  isStigMode: boolean;
  setupDetails: UserFormSetupDetails;
}

const initialState: UserFormState = {
  isStigMode: false,
  setupDetails: {
    role: null,
    stigPassword: UserStigPasswordOption.DisablePassword,
    homeModeOldValue: '',
  },
};

@Injectable()
export class UserFormStore {
  private api = inject(ApiService);
  private tnDialog = inject(TnDialog);
  private errorHandler = inject(ErrorHandlerService);

  private readonly state = signalState(initialState);

  readonly isStigMode = this.state.isStigMode;
  readonly setupDetails = this.state.setupDetails;
  readonly homeModeOldValue = computed(() => this.setupDetails().homeModeOldValue);
  /**
   * The role the form acts on: the picked one while TrueNAS Access is on. Additional Details adds its
   * group to the auxiliary groups, and drops it again when that group is taken out.
   */
  readonly role = computed(() => this.setupDetails().role);

  /**
   * Whether the Home Directory editable is open. Its rules live in the form's schema, which the
   * Additional Details section does not own, so the section reports it here.
   */
  readonly homeEditorOpen = signal(false);

  /** Whether Home Directory Permissions can be changed; see the Additional Details section. */
  readonly homeModeLocked = signal(false);

  readonly isNewUser = signal<boolean>(true);

  readonly loadStigMode = rxMethod<void>(pipe(
    switchMap(() => this.api.call('system.security.config').pipe(
      tapResponse({
        next: (config) => patchState(this.state, { isStigMode: config.enable_gpos_stig }),
        // The form works without the flag, so a failed lookup is logged and the form stays non-STIG.
        error: (error: unknown) => this.errorHandler.handleError(error),
      }),
    )),
  ));

  private generateOneTimePasswordIfNeeded(user: User, username: string): Observable<User> {
    if (this.isNewUser() && this.setupDetails().stigPassword === UserStigPasswordOption.OneTimePassword) {
      return this.api.call('auth.generate_onetime_password', [{ username }]).pipe(
        switchMap((password) => {
          this.tnDialog.open(OneTimePasswordCreatedDialog, { data: password });
          return of(user);
        }),
      );
    }
    return of(user);
  }

  createUser(userConfig: UserUpdate): Observable<User> {
    const oneTimePassword = this.setupDetails().stigPassword === UserStigPasswordOption.OneTimePassword;
    let payload = { ...userConfig };
    payload = {
      ...payload,
      full_name: payload.full_name || payload.username,
      sudo_commands: payload.sudo_commands || [] as string[],
      sudo_commands_nopasswd: payload.sudo_commands_nopasswd || [] as string[],
      uid: payload.uid || null,
      password: oneTimePassword || payload.password_disabled ? null : payload.password,
      random_password: oneTimePassword,
    };

    if (!oneTimePassword) {
      delete payload.random_password;
    }

    return this.api.call('user.create', [toUserCreateArgs(payload)]).pipe(
      switchMap((user) => this.generateOneTimePasswordIfNeeded(toUser(user), payload.username)),
    );
  }

  updateUser(id: number, payload: UserUpdate): Observable<User> {
    if (payload.home_create) {
      return this.api.call('user.update', [id,
        {
          home_create: true,
          home: payload.home,
        },
      ]).pipe(
        switchMap(() => {
          delete payload.home_create;
          delete payload.group_create;
          delete payload.home;
          return this.api.call('user.update', [id, payload]);
        }),
        map(toUser),
      );
    }
    return this.api.call('user.update', [id, payload]).pipe(map(toUser));
  }

  updateSetupDetails(setupDetails: Partial<UserFormSetupDetails>): void {
    patchState(this.state, (state) => ({
      setupDetails: { ...state.setupDetails, ...setupDetails },
    }));
  }
}
