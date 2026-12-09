import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import {
  mockApi, mockCall, mockJob, settleApi,
} from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { JobState } from 'app/enums/job-state.enum';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import {
  IxGroupComboboxHarness,
  IxUserComboboxHarness,
} from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { ApiService } from 'app/modules/websocket/api.service';
import { ZfsResourceEntry } from 'app/services/dataset/zfs-resource.utils';
import { StorageService } from 'app/services/storage.service';
import { UserService } from 'app/services/user.service';
import { DatasetTrivialPermissionsComponent } from './dataset-trivial-permissions.component';

describe('DatasetTrivialPermissionsComponent', () => {
  let spectator: Spectator<DatasetTrivialPermissionsComponent>;
  let loader: HarnessLoader;
  let api: ApiService;
  let saveButton: TnButtonHarness;
  const createComponent = createRoutingFactory({
    component: DatasetTrivialPermissionsComponent,
    params: {
      datasetId: 'pool/trivial',
    },
    providers: [
      ixFormTestingProviders(),
      mockApi([
        mockCall('zfs.resource.list', [{
          name: 'pool/trivial',
          type: 'FILESYSTEM',
          properties: {
            acltype: { raw: 'posix', value: 'posix', source: { type: 'LOCAL', value: null } },
          },
        }] as ZfsResourceEntry[]),
        mockJob('filesystem.setperm', { state: JobState.Success }),
      ]),
      mockProvider(StorageService, {
        filesystemStat: jest.fn(() => of({
          mode: 16877,
          user: 'root',
          group: 'kmem',
        })),
      }),
      mockProvider(UserService, {
        groupQueryDsCache: () => of([
          { group: 'kmem' },
          { group: 'wheel' },
        ]),
        userQueryDsCache: () => of([
          { username: 'root' },
          { username: 'games' },
        ]),
        getUserByNameCached: (username: string) => of({ username } as { username: string }),
        getGroupByNameCached: (groupName: string) => of({ group: groupName }),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        jobDialog: jest.fn(() => ({
          afterClosed: () => of(null),
        })),
      }),
      mockAuth(),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    // The dataset query answers on a microtask. Hand the cleared loading flag to the progress bar before the
    // harness waits for stability, or the bar's grace timer starts an animation that never settles.
    await settleApi();
    spectator.detectChanges();
    saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
  });

  it('shows path of the dataset being edited', () => {
    const datasetPath = spectator.query('.dataset-path');

    expect(datasetPath).toHaveText('Dataset: /mnt/pool/trivial');
  });

  // The user/group fields are their own CVAs, which `TnFormControlHarness` doesn't read; the form has one of each.
  const getOwner = (): Promise<IxUserComboboxHarness> => loader.getHarness(IxUserComboboxHarness);
  const getOwnerGroup = (): Promise<IxGroupComboboxHarness> => loader.getHarness(IxGroupComboboxHarness);

  it('shows current setting owner and access information', async () => {
    expect(await (await getOwner()).getInputValue()).toBe('root');
    expect(await (await getOwnerGroup()).getInputValue()).toBe('kmem');

    const applyUser = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply User' }));
    const applyGroup = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply Group' }));
    const recursive = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply permissions recursively' }));

    expect(await applyUser.isChecked()).toBe(false);
    expect(await applyGroup.isChecked()).toBe(false);
    expect(await recursive.isChecked()).toBe(false);

    // Access Mode '755' → owner rwx, group r-x, other r-x
    expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'User Write' }))).isChecked()).toBe(true);
    expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Group Write' }))).isChecked()).toBe(false);
    expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Other Execute' }))).isChecked()).toBe(true);
  });

  it('saves new user and group when form is saved', async () => {
    const owner = await getOwner();
    await owner.setInputValue('games');
    await owner.blur();
    const ownerGroup = await getOwnerGroup();
    await ownerGroup.setInputValue('wheel');
    await ownerGroup.blur();

    const applyUser = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply User' }));
    const applyGroup = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply Group' }));
    await applyUser.check();
    await applyGroup.check();

    await saveButton.click();

    expect(api.job).toHaveBeenCalledWith('filesystem.setperm', [{
      path: '/mnt/pool/trivial',
      mode: '755',
      user: 'games',
      group: 'wheel',
      options: {
        recursive: false,
        stripacl: false,
        traverse: false,
      },
    }]);
  });

  it('saves permissions when they are saved', async () => {
    // '755' → '777': add write for group and other
    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Group Write' }))).check();
    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Other Write' }))).check();

    await saveButton.click();

    expect(api.job).toHaveBeenCalledWith('filesystem.setperm', [{
      path: '/mnt/pool/trivial',
      mode: '777',
      options: {
        recursive: false,
        stripacl: false,
        traverse: false,
      },
    }]);
  });

  it('shows a warning when Recursive checkbox is pressed', async () => {
    const recursive = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply permissions recursively' }));
    await recursive.check();

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Warning',
      }),
    );
  });

  it('saves permissions recursively and with traverse when advanced checkboxes are checked', async () => {
    // '755' → '555': remove write for owner
    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'User Write' }))).uncheck();

    const recursive = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply permissions recursively' }));
    await recursive.check();

    const traverse = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply permissions to child datasets' }));
    await traverse.check();

    await saveButton.click();

    expect(api.job).toHaveBeenCalledWith('filesystem.setperm', [{
      path: '/mnt/pool/trivial',
      mode: '555',
      options: {
        recursive: true,
        stripacl: true,
        traverse: true,
      },
    }]);
  });

  it('requires a user and a group only while they are going to be applied', async () => {
    // The combobox harness can't type an empty value, so the field is cleared directly.
    spectator.component.form.owner().value.set(null);
    spectator.detectChanges();

    expect(spectator.component.canSubmit()).toBe(true);

    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply User' }))).check();

    expect(spectator.component.canSubmit()).toBe(false);

    await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply User' }))).uncheck();

    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('unticks Recursive again when the warning is cancelled', async () => {
    // Answered after the tick, as the real dialog is.
    const answer$ = new Subject<boolean>();
    jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValueOnce(answer$);

    const recursive = await loader.getHarness(TnCheckboxHarness.with({ label: 'Apply permissions recursively' }));
    await recursive.check();
    answer$.next(false);
    await spectator.fixture.whenStable();

    expect(await recursive.isChecked()).toBe(false);
    expect(await loader.getHarnessOrNull(
      TnCheckboxHarness.with({ label: 'Apply permissions to child datasets' }),
    )).toBeNull();
  });

  it('goes to ACL editor when Set ACL is pressed', async () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();

    const setAclButton = await loader.getHarness(TnButtonHarness.with({ label: 'Set ACL' }));
    await setAclButton.click();

    expect(router.navigate).toHaveBeenCalledWith(['/datasets', 'acl', 'edit'], { queryParams: { path: '/mnt/pool/trivial' } });
  });
});
