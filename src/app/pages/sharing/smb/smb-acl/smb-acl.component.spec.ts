import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnAutocompleteHarness, TnFormListHarness, TnSelectHarness } from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NfsAclTag } from 'app/enums/nfs-acl.enum';
import { SmbSharesecPermission, SmbSharesecType } from 'app/enums/smb-sharesec.enum';
import { Group } from 'app/interfaces/group.interface';
import { SmbSharesec, SmbSharesecAce } from 'app/interfaces/smb-share.interface';
import { User } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { UserService } from 'app/services/user.service';
import { SmbAclComponent } from './smb-acl.component';

describe('SmbAclComponent', () => {
  let spectator: Spectator<SmbAclComponent>;
  let loader: HarnessLoader;
  let entriesList: TnFormListHarness;
  const mockAcl = {
    share_name: 'myshare',
    share_acl: [
      {
        ae_who_sid: 'S-1-1-0',
        ae_type: SmbSharesecType.Allowed,
        ae_who_id: {
          id_type: NfsAclTag.Everyone,
        },
        ae_perm: SmbSharesecPermission.Read,
        // Middleware declares `ae_who_id` for users and groups only; the editor also reads everyone from it.
      } as unknown as SmbSharesecAce,
      {
        ae_who_sid: 'S-1-1-1',
        ae_type: SmbSharesecType.Denied,
        ae_perm: SmbSharesecPermission.Full,
        ae_who_id: {
          id_type: NfsAclTag.User,
          id: 3001,
        },
        ae_who_str: 'myuser',
      },
    ],
  } as SmbSharesec;

  /**
   * All `tn-select`s for one field, in DOM (list-item) order. Each entry renders exactly three selects,
   * Who, Permission and Type, and `[formField]` leaves no attribute to pick one out by.
   */
  const selectOffsets = { ae_who: 0, ae_perm: 1, ae_type: 2 };
  const getSelects = async (controlName: keyof typeof selectOffsets): Promise<TnSelectHarness[]> => {
    const selects = await loader.getAllHarnesses(TnSelectHarness);
    return selects.filter((_, index) => index % 3 === selectOffsets[controlName]);
  };

  /** The `tn-select` for `controlName` belonging to the list item at `index`. */
  const getSelect = async (
    controlName: keyof typeof selectOffsets,
    index: number,
  ): Promise<TnSelectHarness> => {
    const selects = await getSelects(controlName);
    return selects[index];
  };

  /** The user/group `tn-autocomplete` (identified by its placeholder — the field label). */
  const getAutocomplete = (placeholder: 'User' | 'Group'): Promise<TnAutocompleteHarness> => loader.getHarness(
    TnAutocompleteHarness.with({ placeholder }),
  );

  /**
   * Types a name and blurs to commit it. A label match commits the matching
   * option's uid/gid value; zone-based harness stabilization waits out the
   * debounced option fetch before the blur, so no explicit wait is needed.
   */
  const typeNameAndCommit = async (harness: TnAutocompleteHarness, name: string): Promise<void> => {
    await harness.setInputValue(name);
    await harness.blur();
  };

  const createComponent = createComponentFactory({
    component: SmbAclComponent,
    providers: [
      mockAuth(),
      mockApi([
        mockCall('sharing.smb.getacl', mockAcl),
        mockCall('sharing.smb.setacl', mockAcl),
        mockQuery('user.query', [{
          id: 3001, uid: 3001, username: 'myuser', smb: true,
        }] as WebUiQueryEntity<'user.query'>[]),
        mockQuery('group.query', [{
          group: 'wheel', id: 1, gid: 1, smb: true,
        }] as WebUiQueryEntity<'group.query'>[]),
      ]),
      mockProvider(DialogService),
      ...ixFormTestingProviders(),
      mockProvider(UserService, {
        smbUserQueryDsCache: () => of([
          { username: 'root', id: 0, uid: 0 },
          { username: 'trunk' },
        ] as User[]),
        smbGroupQueryDsCache: () => of([
          { group: 'wheel', id: 1, gid: 1 },
          { group: 'vip' },
        ]),
        getGroupByNameCached: (name: string) => {
          if (name === 'wheel') {
            return of({
              group: 'wheel', id: 1, gid: 1, name: 'wheel',
            } as Group);
          }
          return throwError(() => new Error('Group not found'));
        },
        getUserByNameCached: (username: string) => {
          if (username === 'root') {
            return of({ username: 'root', id: 0, uid: 0 } as User);
          }
          return throwError(() => new Error('User not found'));
        },
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent({
      props: { shareName: 'myshare' },
    });
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    entriesList = await loader.getHarness(TnFormListHarness);
  });

  describe('user ace', () => {
    it('shows user combobox when Who is user', async () => {
      await entriesList.add();
      const lastIndex = (await getSelects('ae_who')).length - 1;
      const whoSelect = await getSelect('ae_who', lastIndex);
      await whoSelect.selectOption('User');

      const userAutocomplete = await getAutocomplete('User');
      expect(userAutocomplete).toExist();

      const entries = spectator.component.form.entries().value();
      expect(entries[entries.length - 1]).toEqual(
        expect.not.objectContaining({ user: 0 }),
      );
    });

    it('allows custom values in User autocomplete', async () => {
      const lastIndex = (await getSelects('ae_who')).length - 1;
      const whoSelect = await getSelect('ae_who', lastIndex);
      await whoSelect.selectOption('User');

      const userAutocomplete = await getAutocomplete('User');
      await typeNameAndCommit(userAutocomplete, 'root');

      const entries = spectator.component.form.entries().value();
      expect(entries[entries.length - 1]).toEqual(
        expect.objectContaining({ user: 0 }),
      );
    });
  });

  describe('group ace', () => {
    it('shows group combobox when Who is group', async () => {
      await entriesList.add();
      const lastIndex = (await getSelects('ae_who')).length - 1;
      const whoSelect = await getSelect('ae_who', lastIndex);
      await whoSelect.selectOption('Group');

      const groupAutocomplete = await getAutocomplete('Group');
      expect(groupAutocomplete).toExist();

      const entries = spectator.component.form.entries().value();
      expect(entries[entries.length - 1]).toEqual(
        expect.not.objectContaining({ group: 1 }),
      );
    });

    it('allows custom values in Group autocomplete', async () => {
      const lastIndex = (await getSelects('ae_who')).length - 1;
      const whoSelect = await getSelect('ae_who', lastIndex);
      await whoSelect.selectOption('Group');

      const groupAutocomplete = await getAutocomplete('Group');
      await typeNameAndCommit(groupAutocomplete, 'wheel');

      const entries = spectator.component.form.entries().value();
      expect(entries[entries.length - 1]).toEqual(
        expect.objectContaining({ group: 1 }),
      );
    });
  });

  it('explains that Denied entries take precedence over Allowed ones', () => {
    expect(spectator.query('tn-form-section')).toHaveText(
      'Denied entries take precedence over Allowed entries, wherever they are in the list',
    );
  });

  it('loads and shows current acl for a share', async () => {
    expect(spectator.inject(ApiService).call)
      .toHaveBeenCalledWith('sharing.smb.getacl', [{ share_name: 'myshare' }]);

    const whoSelects = await getSelects('ae_who');
    const permSelects = await getSelects('ae_perm');
    const typeSelects = await getSelects('ae_type');

    expect(await whoSelects[0].getDisplayText()).toBe('everyone@');
    expect(await permSelects[0].getDisplayText()).toBe('READ');
    expect(await typeSelects[0].getDisplayText()).toBe('ALLOWED');

    expect(await whoSelects[1].getDisplayText()).toBe('User');
    expect(await permSelects[1].getDisplayText()).toBe('FULL');
    expect(await typeSelects[1].getDisplayText()).toBe('DENIED');

    // By NAME, before anyone opens the dropdown. An entry holds a uid and the
    // directory is not queried until the field is focused, so the only thing
    // that can name it is the option resolved from the loaded ACL and pinned
    // with [extraOptions]. Until the inner control read those, every entry
    // opened showing the raw number.
    const userAutocomplete = await getAutocomplete('User');
    expect(await userAutocomplete.getInputValue()).toBe('myuser');
  });

  describe('incomplete entries', () => {
    const addEntry = async (): Promise<number> => {
      await entriesList.add();
      return (await getSelects('ae_who')).length - 1;
    };

    it('blocks Save until a new entry has Who, Permission and Type', async () => {
      expect(spectator.component.canSubmit()).toBe(true);

      const index = await addEntry();
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getSelect('ae_who', index)).selectOption('everyone@');
      await (await getSelect('ae_perm', index)).selectOption('READ');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getSelect('ae_type', index)).selectOption('ALLOWED');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('blocks Save until a User entry names a user', async () => {
      const index = await addEntry();
      await (await getSelect('ae_who', index)).selectOption('User');
      await (await getSelect('ae_perm', index)).selectOption('FULL');
      await (await getSelect('ae_type', index)).selectOption('ALLOWED');
      expect(spectator.component.canSubmit()).toBe(false);

      // The loaded entry has its own User field; the new entry's is the last one.
      const userFields = await loader.getAllHarnesses(TnAutocompleteHarness.with({ placeholder: 'User' }));
      await typeNameAndCommit(userFields[userFields.length - 1], 'root');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('lets Save through again once the empty entry is removed', async () => {
      await addEntry();
      expect(spectator.component.canSubmit()).toBe(false);

      spectator.component.removeAce(2);
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  it('saves updated acl when form is submitted', async () => {
    await entriesList.add();
    const lastIndex = (await getSelects('ae_who')).length - 1;

    await (await getSelect('ae_who', lastIndex)).selectOption('Group');

    const groupAutocomplete = await getAutocomplete('Group');
    await typeNameAndCommit(groupAutocomplete, 'wheel');

    await (await getSelect('ae_perm', lastIndex)).selectOption('FULL');
    await (await getSelect('ae_type', lastIndex)).selectOption('ALLOWED');

    const closed = jest.fn();
    spectator.component.closed.subscribe(closed);

    spectator.component.submit();
    // The submit pipeline resolves each ACE's user/group id before calling setacl.
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('sharing.smb.setacl', [{
      share_name: 'myshare',
      share_acl: [
        { ae_perm: SmbSharesecPermission.Read, ae_type: SmbSharesecType.Allowed, ae_who_sid: 'S-1-1-0' },
        {
          ae_perm: SmbSharesecPermission.Full,
          ae_type: SmbSharesecType.Denied,
          ae_who_id: {
            id: 3001,
            id_type: 'USER',
          },
        },
        {
          ae_perm: SmbSharesecPermission.Full,
          ae_type: SmbSharesecType.Allowed,
          ae_who_id: { id_type: NfsAclTag.UserGroup, id: 1 },
        },
      ],
    }]);

    expect(closed).toHaveBeenCalledWith(true);
  });
});
