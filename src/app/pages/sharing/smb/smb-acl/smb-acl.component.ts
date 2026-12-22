import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, DestroyRef, OnInit, signal, inject, input,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  applyEach, form, hidden, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnFormErrorsComponent, TnFormFieldComponent, TnFormListComponent, TnFormListItemComponent, TnFormSectionComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { isNumber } from 'lodash-es';
import {
  concatMap, firstValueFrom, from, map, mergeMap, Observable, of, toArray,
} from 'rxjs';
import { ComboboxQueryType } from 'app/enums/combobox.enum';
import { NfsAclTag, smbAclTagLabels } from 'app/enums/nfs-acl.enum';
import { Role } from 'app/enums/role.enum';
import { SmbSharesecPermission, SmbSharesecType } from 'app/enums/smb-sharesec.enum';
import { mapToOptions } from 'app/helpers/options.helper';
import { helptextSharingSmb } from 'app/helptext/sharing';
import { Group, toGroup } from 'app/interfaces/group.interface';
import { Option } from 'app/interfaces/option.interface';
import { SmbSharesecAce } from 'app/interfaces/smb-share.interface';
import { toUser, User } from 'app/interfaces/user.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxGroupComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-group-combobox.component';
import { IxUserComboboxComponent } from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validatePrincipalExists } from 'app/modules/forms/signal-forms/validate-principal-exists';
import { ApiService } from 'app/modules/websocket/api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { DirectoryQueryOptions, PrincipalOption } from 'app/services/user-directory.service';
import { UserService } from 'app/services/user.service';

type NameOrId = string | number | null;

interface FormAclEntry {
  ae_who_sid: string;
  ae_who: NfsAclTag.Everyone | NfsAclTag.UserGroup | NfsAclTag.User | null;
  ae_perm: SmbSharesecPermission;
  ae_type: SmbSharesecType;
  user: NameOrId;
  group: NameOrId;
  both: NameOrId;
}

interface SmbAclFormModel {
  entries: FormAclEntry[];
}

function emptyEntry(): FormAclEntry {
  return {
    ae_who_sid: '',
    ae_who: null,
    both: null,
    user: null,
    group: null,
    ae_perm: null,
    ae_type: null,
  };
}

@Component({
  selector: 'ix-smb-acl',
  templateUrl: './smb-acl.component.html',
  styleUrls: ['./smb-acl.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    IxFormComponent,
    TnFormFieldComponent,
    TnFormSectionComponent,
    TnSelectComponent,
    TnFormListComponent,
    TnFormListItemComponent,
    TnFormErrorsComponent,
    IxUserComboboxComponent,
    IxGroupComboboxComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class SmbAclComponent extends IxFormHostForm<boolean, SmbAclFormModel> implements OnInit {
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);
  private errorHandler = inject(ErrorHandlerService);
  private translate = inject(TranslateService);
  private userService = inject(UserService);
  private destroyRef = inject(DestroyRef);

  /** Share name supplied by the `<tn-side-panel>` host. */
  readonly shareName = input<string | undefined>(undefined);

  private readonly model = signal<SmbAclFormModel>({ entries: [] });

  // Every entry needs Who, Permission and Type, plus the user or group that Who points at. The hidden one of
  // the two does not count, so an Everyone entry only needs the first three.
  readonly form = form(this.model, (path) => {
    applyEach(path.entries, (entry) => {
      required(entry.ae_who);
      required(entry.ae_perm);
      required(entry.ae_type);
      hidden(entry.user, { when: ({ valueOf }) => valueOf(entry.ae_who) !== NfsAclTag.User });
      hidden(entry.group, { when: ({ valueOf }) => valueOf(entry.ae_who) !== NfsAclTag.UserGroup });
      required(entry.user);
      required(entry.group);
      validatePrincipalExists(entry.user, { kind: 'user', editedOnly: true });
      validatePrincipalExists(entry.group, { kind: 'group', editedOnly: true });
    });
    this.serverErrors.apply(path);
  });

  protected isLoading = signal(false);

  private resolvedShareName: string | undefined;
  private shareAclName: string;

  readonly tags$ = of(mapToOptions(smbAclTagLabels, this.translate));
  readonly requiredRoles = [Role.SharingSmbWrite, Role.SharingWrite];
  readonly permissions$ = of([
    {
      label: 'FULL',
      value: SmbSharesecPermission.Full,
    },
    {
      label: 'CHANGE',
      value: SmbSharesecPermission.Change,
    },
    {
      label: 'READ',
      value: SmbSharesecPermission.Read,
    },
  ] as Option[]);

  readonly types$ = of([
    {
      label: 'ALLOWED',
      value: SmbSharesecType.Allowed,
    },
    {
      label: 'DENIED',
      value: SmbSharesecType.Denied,
    },
  ] as Option[]);

  readonly helptext = helptextSharingSmb;

  /**
   * Names for the ids already on the ACL, resolved once when it loads. The
   * search cannot produce them — an entry holds a uid/gid, not a name — so they
   * are pinned into each field's list with `[extraOptions]`, which is what the
   * old provider's `initialOptions` did.
   */
  protected readonly initialUserOptions = signal<PrincipalOption[]>([]);
  protected readonly initialGroupOptions = signal<PrincipalOption[]>([]);

  /** SMB ACL entries hold uids/gids, and only SMB-capable principals qualify. */
  protected readonly smbUserOptions: DirectoryQueryOptions = {
    queryType: ComboboxQueryType.Smb,
    valueField: 'uid',
  };

  protected readonly smbGroupOptions: DirectoryQueryOptions = {
    queryType: ComboboxQueryType.Smb,
    valueField: 'gid',
  };

  ngOnInit(): void {
    // Share name arrives via the `shareName` input from the side-panel host.
    this.resolvedShareName = this.shareName();
    if (this.resolvedShareName) {
      this.loadSmbAcl(this.resolvedShareName);
    }
  }

  addAce(): void {
    this.model.update((model) => ({ entries: [...model.entries, emptyEntry()] }));
  }

  removeAce(index: number): void {
    this.model.update((model) => ({ entries: model.entries.filter((_, i) => i !== index) }));
  }

  protected handleSubmit = (): SubmitResult => {
    const request$ = of(undefined).pipe(
      mergeMap(() => this.getAclEntriesFromForm()),
      mergeMap((acl) => this.api.call('sharing.smb.setacl', [{ share_name: this.shareAclName, share_acl: acl }])),
    );

    return {
      request$,
      successMessage: this.translate.instant('Share ACL updated'),
    };
  };

  private loadSmbAcl(shareName: string): void {
    this.isLoading.set(true);
    this.api.call('sharing.smb.getacl', [{ share_name: shareName }])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shareAcl) => {
          this.shareAclName = shareAcl.share_name;
          const shareAces = shareAcl.share_acl ?? [];
          // An entry names a user or group through `ae_who_id`, and everyone without one. Fresh rows, so
          // nothing frozen reaches the model.
          this.model.set({
            entries: shareAces.map((ace) => ({
              ...emptyEntry(),
              ae_who_sid: ace.ae_who_sid ?? '',
              ae_who: ((ace.ae_who_id?.id_type || ace.ae_who_str) ?? null) as FormAclEntry['ae_who'],
              ae_perm: ace.ae_perm as SmbSharesecPermission,
              ae_type: ace.ae_type as SmbSharesecType,
              both: ace.ae_who_id?.id ?? null,
              group: ace.ae_who_id?.id ?? null,
              user: ace.ae_who_id?.id ?? null,
            })),
          });
          this.extractOptionFromAcl(shareAces);
        },
        error: (error: unknown) => {
          this.errorHandler.showErrorModal(error);
          this.isLoading.set(false);
        },
      });
  }

  private async getAclEntriesFromForm(): Promise<SmbSharesecAce[]> {
    const results = [] as SmbSharesecAce[];
    for (const ace of this.model().entries) {
      let whoIdOrName = ace.both;
      if (ace.ae_who === NfsAclTag.User) {
        whoIdOrName = ace.user;
      } else if (ace.ae_who === NfsAclTag.UserGroup) {
        whoIdOrName = ace.group;
      }

      const result = { ae_perm: ace.ae_perm, ae_type: ace.ae_type } as SmbSharesecAce;

      if (ace.ae_who === NfsAclTag.Everyone) {
        result.ae_who_sid = 'S-1-1-0';
      } else {
        // Explicit null check to fail fast with clear error instead of calling API with "null" string
        if (!whoIdOrName && whoIdOrName !== 0) {
          throw new Error(`ACE entry requires a user/group identifier but got: ${whoIdOrName}`);
        }

        let id: number;
        if (isNumber(whoIdOrName)) {
          id = Number(whoIdOrName);
        } else if (ace.ae_who === NfsAclTag.UserGroup) {
          id = (await firstValueFrom(this.userService.getGroupByNameCached(String(whoIdOrName))))
            .gid;
        } else {
          id = (await firstValueFrom(this.userService.getUserByNameCached(String(whoIdOrName))))
            .uid;
        }

        result.ae_who_id = { id_type: ace.ae_who, id };
      }
      results.push(result);
    }
    return results;
  }

  private initialValueDataFromAce(
    ace: SmbSharesecAce,
  ): Observable<Group[]> | Observable<User[]> | Observable<string[]> {
    const idType = ace.ae_who_id?.id_type as NfsAclTag | undefined;
    if (idType === NfsAclTag.UserGroup) {
      return this.api.query('group.query', [['gid', '=', ace.ae_who_id.id], ['smb', '=', true]]).pipe(
        map((groups) => groups.map((group) => toGroup(group))),
      );
    }

    if (idType === NfsAclTag.User) {
      return this.api.query('user.query', [['uid', '=', ace.ae_who_id.id], ['smb', '=', true]]).pipe(
        map((users) => users.map((user) => toUser(user))),
      );
    }

    return of([]);
  }

  private extractOptionFromAcl(shareAcl: SmbSharesecAce[]): void {
    from(shareAcl)
      .pipe(
        concatMap((ace: SmbSharesecAce) => {
          return this.initialValueDataFromAce(ace);
        }),
        toArray(),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((aceData) => {
        const userOptions: Option[] = [];
        const groupOptions: Option[] = [];

        aceData.flat().forEach((item) => {
          if (typeof item === 'string') {
            return;
          }
          if ('gid' in item) {
            groupOptions.push({ label: item.group, value: item.gid } as Option);
          } else if ('uid' in item) {
            userOptions.push({ label: item.username, value: item.uid } as Option);
          }
        });

        this.initialUserOptions.set(userOptions);
        this.initialGroupOptions.set(groupOptions);
        this.isLoading.set(false);
      });
  }
}
