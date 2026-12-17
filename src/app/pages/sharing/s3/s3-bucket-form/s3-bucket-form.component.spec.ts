import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnAutocompleteHarness,
  TnBannerHarness,
  TnButtonHarness,
  TnCheckboxHarness,
  TnChipInputHarness,
  TnDialog,
  TnFormFieldHarness,
  TnFormListHarness,
  TnRadioGroupHarness,
  TnTooltipDirective,
  TnFilePickerComponent,
} from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockEntitlements } from 'app/core/testing/utils/mock-entitlements.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import {
  S3Access, S3BucketLayout, S3MultipartEtag, S3ObjectLockMode, S3ObjectOwnership, S3PermissionsModel, S3PrincipalType,
  S3GrantAction, S3Versioning,
} from 'app/enums/s3.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { S3Bucket, S3RecoverableBucket } from 'app/interfaces/s3.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxUserComboboxComponent,
} from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { IxUserComboboxHarness } from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { S3BucketFormComponent } from 'app/pages/sharing/s3/s3-bucket-form/s3-bucket-form.component';
import {
  S3BucketRecoverFormComponent,
} from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ApiCallError } from 'app/services/errors/error.classes';
import { AppState } from 'app/store';
import { entitlementsLoadFailed } from 'app/store/entitlements/entitlements.actions';
import { entitlementsReducer } from 'app/store/entitlements/entitlements.reducer';
import { entitlementsStateKey } from 'app/store/entitlements/entitlements.selectors';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { selectServices } from 'app/store/services/services.selectors';

const users = [
  { username: 'alice', uid: 1000 },
  { username: 'bob', uid: 1001 },
];

const groups = [{ group: 'staff', gid: 1001 }];

describe('S3BucketFormComponent', () => {
  let spectator: Spectator<S3BucketFormComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;
  let api: ApiService;
  let store$: Store<AppState>;

  const existingBucket = {
    id: 7,
    name: 'photos',
    dataset: 'tank/buckets/photos',
    layout: S3BucketLayout.Bucket,
    owner: 'alice',
    enabled: true,
    permissions_model: S3PermissionsModel.S3,
    object_ownership: S3ObjectOwnership.BucketOwnerPreferred,
    grants: [
      {
        principal_type: S3PrincipalType.Group, xid: 1001, name: 'staff', access: S3Access.ReadWrite,
      },
    ],
    versioning: S3Versioning.Enabled,
    snapshot_versions: ['auto-*'],
    snapshot_versions_max: 64,
    multipart_etag: S3MultipartEtag.Composite,
    object_lock: false,
    object_lock_default_mode: null,
    object_lock_default_days: null,
    audit: null,
    audit_overflow: null,
    locked: false,
  } as S3Bucket;

  const getLayout = (): Promise<TnRadioGroupHarness> => loader.getHarness(TnRadioGroupHarness);
  /** What a picker lists when opened, and when the first thing listed is opened in turn. */
  const browsePicker = async (): Promise<{ opened: string[]; inside: string[] }> => {
    const picker = spectator.query(TnFilePickerComponent);
    const source = picker.source();
    const opened = await source.callbacks.getChildren(source.startPath);
    const inside = await source.callbacks.getChildren(opened[0].path);
    return { opened: opened.map((item) => item.path), inside: inside.map((item) => item.path) };
  };
  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  // `ix-user-combobox` is its own CVA, so `IxFormHarness` — which indexes ix-* controls and
  // `tn-form-field`s — does not reach it. Drive it through its own harness.
  const setOwner = async (username: string): Promise<void> => {
    const owner = await loader.getHarness(IxUserComboboxHarness);
    await owner.focus();
    await owner.selectOption(username);
  };
  // The Advanced/Basic toggle is rendered by the side-panel host from `footerActions`.
  const clickAdvancedOptions = async (): Promise<void> => {
    const [toggleAdvanced] = spectator.component.footerActions;
    expect(toggleAdvanced.label).toBe('Advanced Options');
    toggleAdvanced.onClick();
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };

  const createComponent = createComponentFactory({
    component: S3BucketFormComponent,
    providers: [
      // The owner picker reads users through `UserDirectoryService`, and the grant rows' principal
      // pickers read them directly.
      mockApi([
        mockCall('sharing.s3.path_compatibility_checks', {}),
        mockQuery('user.query', users as WebUiQueryEntity<'user.query'>[]),
        mockQuery('group.query', groups as WebUiQueryEntity<'group.query'>[]),
        mockCall('sharing.s3.create', {} as WebUiQueryEntity<'sharing.s3.query'>),
        mockCall('sharing.s3.update', {} as WebUiQueryEntity<'sharing.s3.query'>),
        mockCall('sharing.s3.force_disable_versioning', null),
        mockCall('sharing.s3.audit_choices', { GetObject: 'GetObject', PutObject: 'PutObject' }),
        mockCall('pool.filesystem_choices', [
          'tank', 'tank/buckets', 'tank/buckets/photos', 'tank/buckets/archive',
        ]),
        // `tank/buckets/archive` held a bucket that was deleted; `photos` is a dataset like any other.
        mockCall('sharing.s3.recoverable_buckets', [
          { name: 'archive', dataset: 'tank/buckets/archive', owner: 'alice' },
        ] as S3RecoverableBucket[]),
      ]),
      mockProvider(FormSidePanelService),
      mockAuth(),
      mockProvider(DialogService, { confirm: jest.fn(() => of(true)) }),
      mockEntitlements(),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({ closed: of(true) })),
      }),
      provideMockStore({
        selectors: [
          { selector: selectServices, value: [] },
        ],
      }),
      ...ixFormTestingProviders(),
    ],
  });

  describe('creating a bucket', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
      store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');
    });

    it('opens "Add New" on a user-form preset for an S3 account', () => {
      // An account created from here owns a bucket or signs a key; it is not an
      // SMB account and never signs in. See `s3UserFormPreset`.
      expect(spectator.query(IxUserComboboxComponent).createPreset()).toEqual(s3UserFormPreset);
    });

    it('shows object lock with the basic fields and the rest only after Advanced Options is pressed', async () => {
      expect(await loader.hasHarness(TnCheckboxHarness.with({ label: 'Enable Object Lock' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Permissions Model' }))).toBe(false);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Versioning' }))).toBe(false);

      await clickAdvancedOptions();

      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Permissions Model' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Object Ownership' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Versioning' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Multipart ETag' }))).toBe(true);
      // Shown whatever the entitlement; what changes without one is the Premium tag and
      // whether the controls respond. See the premium-features describe below.
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Audit' }))).toBe(true);
    });

    it('defaults a new bucket to the Minted multipart ETag', async () => {
      await clickAdvancedOptions();

      expect(await (await getField('Multipart ETag')).getValue()).toBe('Minted (opaque token)');
    });

    it('turns versioning on and leaves no default retention rule when object lock is enabled', async () => {
      await clickAdvancedOptions();
      expect(await (await getField('Versioning')).getValue()).toBe('Off');

      await (await getCheckbox('Enable Object Lock')).check();

      const versioning = await getField('Versioning');
      expect(await versioning.getValue()).toBe('Enabled');
      expect(await versioning.isDisabled()).toBe(true);
      expect(await (await getField('Default Retention Mode')).getValue()).toBe('');
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Default Retention Days' }))).toBe(false);

      await (await getCheckbox('Enable Object Lock')).uncheck();
      const released = await getField('Versioning');
      expect(await released.isDisabled()).toBe(false);
      expect(await released.getValue()).toBe('Off');
    });

    it('warns that object lock is permanent while it is ticked but not yet saved', async () => {
      const objectLockSection = (): string | undefined => spectator.queryAll('tn-form-section')
        .find((element) => element.querySelector('legend')?.textContent?.includes('Object Lock'))
        ?.textContent ?? undefined;

      expect(objectLockSection()).not.toContain('permanent');

      await (await getCheckbox('Enable Object Lock')).check();
      expect(objectLockSection()).toContain('permanent once saved');

      await (await getCheckbox('Enable Object Lock')).uncheck();
      expect(objectLockSection()).not.toContain('permanent');
    });

    it('creates a bucket with object lock and versioning but no default rule unless one is picked', async () => {
      await (await getField('Name')).setValue('backups');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');
      await (await getCheckbox('Enable Object Lock')).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        versioning: S3Versioning.Enabled,
        object_lock: true,
        object_lock_default_mode: null,
        object_lock_default_days: null,
      }), { force_path_conflicts: false }]);
    });

    it('creates a bucket with the Compliance default rule when it is picked', async () => {
      await (await getField('Name')).setValue('backups');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');
      await (await getCheckbox('Enable Object Lock')).check();
      await (await getField('Default Retention Mode')).setValue('Compliance');
      await (await getField('Default Retention Days')).setValue('30');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        versioning: S3Versioning.Enabled,
        object_lock: true,
        object_lock_default_mode: S3ObjectLockMode.Compliance,
        object_lock_default_days: 30,
      }), { force_path_conflicts: false }]);
    });

    it('does not leave versioning on after object lock is checked and unchecked in basic mode', async () => {
      await (await getField('Name')).setValue('plain');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');
      await (await getCheckbox('Enable Object Lock')).check();
      await (await getCheckbox('Enable Object Lock')).uncheck();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        versioning: S3Versioning.Off,
        object_lock: false,
      }), { force_path_conflicts: false }]);
    });

    it('does not offer object lock with the Multiprotocol permissions model', async () => {
      await clickAdvancedOptions();
      await (await getField('Permissions Model')).setValue('Multiprotocol');

      const objectLock = await getCheckbox('Enable Object Lock');
      expect(await objectLock.isDisabled()).toBe(true);
      expect(await objectLock.isChecked()).toBe(false);
    });

    it('holds object ownership at Object Writer while Multiprotocol is selected, then restores the choice', async () => {
      await clickAdvancedOptions();
      const ownership = await getField('Object Ownership');
      expect(await ownership.getValue()).toBe('Bucket Owner Enforced');
      await ownership.setValue('Bucket Owner Preferred');

      await (await getField('Permissions Model')).setValue('Multiprotocol');

      expect(await (await getField('Object Ownership')).getValue()).toBe('Object Writer');
      expect(await (await getField('Object Ownership')).isDisabled()).toBe(true);

      await (await getField('Permissions Model')).setValue('S3');

      const released = await getField('Object Ownership');
      expect(await released.isDisabled()).toBe(false);
      expect(await released.getValue()).toBe('Bucket Owner Preferred');
    });

    it('sends Object Writer ownership for a Multiprotocol bucket', async () => {
      await (await getField('Name')).setValue('shared');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');
      await clickAdvancedOptions();
      await (await getField('Permissions Model')).setValue('Multiprotocol');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        permissions_model: S3PermissionsModel.Multiprotocol,
        object_ownership: S3ObjectOwnership.ObjectWriter,
      }), { force_path_conflicts: false }]);
    });

    it('lets the parent dataset picker open a pool onto its child datasets', async () => {
      expect(await browsePicker()).toEqual({ opened: ['/tank'], inside: ['/tank/buckets'] });
    });

    it.each(['/mnt', '/mnt/', '/'])('rejects %s as a parent dataset', async (parent) => {
      await (await getField('Name')).setValue('photos');
      await (await getField('Parent Dataset')).setValue(parent);
      await setOwner('alice');

      expect(spectator.component.canSubmit()).toBe(false);
      expect(await (await getField('Parent Dataset')).getErrorMessage())
        .toBe('Enter a dataset such as tank/data, or pick one from the tree.');
    });

    it('takes a typed mount path as the dataset it mounts', async () => {
      await (await getField('Name')).setValue('videos');
      await (await getField('Parent Dataset')).setValue('/mnt/tank/buckets');
      await setOwner('alice');

      expect(spectator.component.canSubmit()).toBe(true);
      expect(await (await getField('Parent Dataset')).getValue()).toBe('tank/buckets');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        dataset: 'tank/buckets/videos',
      }), { force_path_conflicts: false }]);
    });

    it.each(['/mnt/tank/buckets/', 'tank/buckets/', 'tank/buckets//'])(
      'drops the trailing slash of a typed parent %s',
      async (parent) => {
        await (await getField('Name')).setValue('videos');
        await (await getField('Parent Dataset')).setValue(parent);
        await setOwner('alice');

        expect(spectator.component.canSubmit()).toBe(true);
        expect(await (await getField('Parent Dataset')).getValue()).toBe('tank/buckets');

        spectator.component.submit();
        await spectator.fixture.whenStable();

        expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
          dataset: 'tank/buckets/videos',
        }), { force_path_conflicts: false }]);
      },
    );

    it('rejects a bucket whose dataset already exists under the parent', async () => {
      await (await getField('Name')).setValue('photos');
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await setOwner('alice');

      expect(spectator.component.canSubmit()).toBe(false);
      expect(await (await getField('Name')).getErrorMessage())
        .toBe('A dataset with this name already exists under the selected parent dataset.');

      await (await getField('Name')).setValue('videos');
      expect(spectator.component.canSubmit()).toBe(true);
      expect(await loader.hasHarness(TnBannerHarness)).toBe(false);
    });

    it('offers to recover the deleted bucket a new one would land on, and swaps the panel over to it', async () => {
      await (await getField('Name')).setValue('archive');
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await setOwner('alice');
      await spectator.fixture.whenStable();

      expect(spectator.component.canSubmit()).toBe(false);
      expect(await (await getField('Name')).getErrorMessage()).toBe('A deleted bucket is on this dataset.');
      const banner = await loader.getHarness(TnBannerHarness);
      expect(await banner.getText()).toContain('Recover the bucket to register it again');

      await (await loader.getHarness(TnButtonHarness.with({ label: 'Recover' }))).click();

      expect(spectator.inject(FormSidePanelService).swap).toHaveBeenCalledWith(S3BucketRecoverFormComponent, {
        title: 'Recover S3 Bucket',
        saveLabel: 'Recover',
        inputs: { dataset: 'tank/buckets/archive' },
      });
    });

    it('creates a bucket under the chosen parent dataset', async () => {
      await (await getField('Name')).setValue('videos');
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await setOwner('alice');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [{
        name: 'videos',
        layout: S3BucketLayout.Bucket,
        dataset: 'tank/buckets/videos',
        owner: 'alice',
        enabled: true,
        permissions_model: S3PermissionsModel.S3,
        object_ownership: S3ObjectOwnership.BucketOwnerEnforced,
        grants: [],
        versioning: S3Versioning.Off,
        snapshot_versions: [],
        snapshot_versions_max: 64,
        multipart_etag: S3MultipartEtag.Minted,
        audit: null,
        audit_overflow: null,
        object_lock: false,
        object_lock_default_mode: null,
        object_lock_default_days: null,
      }, { force_path_conflicts: false }]);
      expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.S3 }));
      expect(closed).toHaveBeenCalledWith(true);
      // Only a name landing on an existing dataset is worth the scan for deleted buckets.
      expect(api.call).not.toHaveBeenCalledWith('sharing.s3.recoverable_buckets');
    });

    it('adds grants in advanced mode', async () => {
      await (await getField('Name')).setValue('shared');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');

      await clickAdvancedOptions();

      const grants = await loader.getHarness(TnFormListHarness.with({ label: 'Grants' }));
      await grants.add();
      await (await getField('Principal')).setValue('Everyone');
      await (await getField('Access')).setValue('Read Only');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        dataset: 'tank/shared',
        grants: [{ principal_type: S3PrincipalType.Everyone, xid: null, access: S3Access.ReadOnly }],
      }), { force_path_conflicts: false }]);
    });

    it('adds a grant that lists its own actions', async () => {
      await (await getField('Name')).setValue('shared');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');

      await clickAdvancedOptions();

      const grants = await loader.getHarness(TnFormListHarness.with({ label: 'Grants' }));
      await grants.add();
      await (await getField('Principal')).setValue('Everyone');
      await (await getField('Access')).setValue('Custom');

      // The list starts empty, and a grant must allow at least one action.
      expect(spectator.component.canSubmit()).toBe(false);

      const actions = await getField('Actions');
      await actions.setValue('GetObject');
      await actions.setValue('ListBucket');
      expect(spectator.component.canSubmit()).toBe(true);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        grants: [{
          principal_type: S3PrincipalType.Everyone,
          xid: null,
          access: [S3GrantAction.GetObject, S3GrantAction.ListBucket],
        }],
      }), { force_path_conflicts: false }]);
    });

    it('drops a half-filled action list when the grant goes back to a preset', async () => {
      await (await getField('Name')).setValue('shared');
      await (await getField('Parent Dataset')).setValue('tank');
      await setOwner('alice');

      await clickAdvancedOptions();

      const grants = await loader.getHarness(TnFormListHarness.with({ label: 'Grants' }));
      await grants.add();
      await (await getField('Principal')).setValue('Everyone');
      await (await getField('Access')).setValue('Custom');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getField('Access')).setValue('Read / Write');

      expect(await loader.hasHarness(TnFormControlHarness.with({ label: 'Actions' }))).toBe(false);
      expect(spectator.component.canSubmit()).toBe(true);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        grants: [{ principal_type: S3PrincipalType.Everyone, xid: null, access: S3Access.ReadWrite }],
      }), { force_path_conflicts: false }]);
    });

    describe('serving an existing dataset read-only', () => {
      const chooseExistingDataset = async (): Promise<void> => {
        await (await getLayout()).select('Existing Dataset (Read-only)');
        await spectator.fixture.whenStable();
      };

      it('offers New Dataset and Existing Dataset, with New Dataset picked', async () => {
        const layout = await getLayout();
        expect(await layout.getOptionLabels()).toEqual(['New Dataset', 'Existing Dataset (Read-only)']);
        expect(await layout.getCheckedLabel()).toBe('New Dataset');
      });

      it('lets the dataset picker open a pool onto its child datasets', async () => {
        await chooseExistingDataset();

        expect(await browsePicker()).toEqual({ opened: ['/tank'], inside: ['/tank/buckets'] });
      });

      it('asks for the dataset to serve rather than a parent, and hides object lock', async () => {
        await chooseExistingDataset();

        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Dataset' }))).toBe(true);
        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Parent Dataset' }))).toBe(false);
        expect(await loader.hasHarness(TnCheckboxHarness.with({ label: 'Enable Object Lock' }))).toBe(false);
      });

      it('hides versioning and ZFS snapshots in advanced mode and defaults to Multiprotocol', async () => {
        await chooseExistingDataset();
        await clickAdvancedOptions();

        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Versioning' }))).toBe(false);
        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Snapshot Versions' }))).toBe(false);
        expect(await (await getField('Permissions Model')).getValue()).toBe('Multiprotocol');
        expect(await (await getField('Object Ownership')).getValue()).toBe('Object Writer');
      });

      it('creates a bucket on the chosen dataset with the DATASET layout', async () => {
        await chooseExistingDataset();
        await (await getField('Name')).setValue('media');
        await (await getField('Dataset')).setValue('tank/buckets/photos');
        await setOwner('alice');

        spectator.component.submit();
        await spectator.fixture.whenStable();

        expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
          name: 'media',
          layout: S3BucketLayout.Dataset,
          dataset: 'tank/buckets/photos',
          permissions_model: S3PermissionsModel.Multiprotocol,
          object_ownership: S3ObjectOwnership.ObjectWriter,
          versioning: S3Versioning.Off,
          snapshot_versions: [],
          object_lock: false,
        }), { force_path_conflicts: false }]);
      });

      it.each(['/mnt/tank/buckets/photos', '/mnt/tank/buckets/photos/', 'tank/buckets/photos/'])(
        'takes a typed %s as the dataset to serve',
        async (dataset) => {
          await chooseExistingDataset();
          await (await getField('Name')).setValue('media');
          await (await getField('Dataset')).setValue(dataset);
          await setOwner('alice');

          spectator.component.submit();
          await spectator.fixture.whenStable();

          expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
            layout: S3BucketLayout.Dataset,
            dataset: 'tank/buckets/photos',
          }), { force_path_conflicts: false }]);
        },
      );

      it('does not hold the bucket name to the datasets a new bucket would clash with', async () => {
        await chooseExistingDataset();
        await (await getField('Name')).setValue('archive');
        await (await getField('Dataset')).setValue('tank/buckets/archive');
        await setOwner('alice');
        await spectator.fixture.whenStable();

        expect(await (await getField('Name')).hasError()).toBe(false);
        expect(spectator.component.canSubmit()).toBe(true);
        expect(await loader.hasHarness(TnBannerHarness)).toBe(false);
      });

      it('requires the dataset', async () => {
        await chooseExistingDataset();
        await (await getField('Name')).setValue('media');
        await setOwner('alice');

        expect(spectator.component.canSubmit()).toBe(false);
      });

      it('drops object lock, versioning and snapshot versions picked before switching', async () => {
        await clickAdvancedOptions();
        await (await loader.getHarness(
          TnChipInputHarness.with({ testId: 'chip-input-snapshot-versions' }),
        )).addChip('auto-*');
        await (await getCheckbox('Enable Object Lock')).check();

        await chooseExistingDataset();
        await (await getField('Name')).setValue('media');
        await (await getField('Dataset')).setValue('tank/buckets/photos');
        await setOwner('alice');

        spectator.component.submit();
        await spectator.fixture.whenStable();

        expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
          layout: S3BucketLayout.Dataset,
          versioning: S3Versioning.Off,
          snapshot_versions: [],
          object_lock: false,
        }), { force_path_conflicts: false }]);
      });

      it('puts the parent picker and the permissions model back when switching to New Dataset', async () => {
        await chooseExistingDataset();
        await (await getLayout()).select('New Dataset');
        await clickAdvancedOptions();

        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Parent Dataset' }))).toBe(true);
        expect(await (await getField('Permissions Model')).getValue()).toBe('S3');
        expect(await loader.hasHarness(TnCheckboxHarness.with({ label: 'Enable Object Lock' }))).toBe(true);
      });
    });
  });

  describe('premium features', () => {
    /**
     * The point of the treatment: a denied feature is still on screen, so an
     * administrator can see what the product offers. What changes is the tag
     * and whether the controls respond.
     */
    function premiumBadge(heading: string): HTMLElement | null {
      // By the section's own <legend> — the accessible name tn-form-section gives the group —
      // rather than by a data-test id, so the assertion is about what is on screen.
      const wrapper = spectator.queryAll('ix-premium-feature-wrapper').find((element) => {
        return element.querySelector('legend')?.textContent?.includes(heading);
      });
      return wrapper?.querySelector('ix-premium-badge') ?? null;
    }

    it('leaves versioning, object lock and auditing untagged when the system is entitled', async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      expect(premiumBadge('Versioning')).toBeNull();
      expect(premiumBadge('Object Lock')).toBeNull();
      expect(premiumBadge('Auditing')).toBeNull();
    });

    it('tags them when the loaded map carries no S3 key at all', async () => {
      // The reported case: middleware older than the S3 entries in its own POLICY answers
      // `truenas.entitlements.info` without them. Run through the real service and selector
      // rather than a mocked decision, because the absent key *is* what is under test.
      spectator = createComponent({
        providers: [{ provide: EntitlementsService, useClass: EntitlementsService }],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      // Nothing is tagged before the answer arrives, which is the other half of the contract.
      expect(premiumBadge('Object Lock')).toBeNull();

      const mockStore$ = spectator.inject(MockStore);
      mockStore$.setState({ [entitlementsStateKey]: { entitlements: {} } });
      mockStore$.refreshState();
      spectator.detectChanges();

      expect(premiumBadge('Object Lock')).not.toBeNull();

      await clickAdvancedOptions();

      expect(premiumBadge('Versioning')).not.toBeNull();
      expect(premiumBadge('Auditing')).not.toBeNull();
    });

    it('tags nothing when the entitlement call failed, on a system that may well hold the key', () => {
      // `entitlementsLoadFailed` resolves to a map carrying SUPPORT alone — the same shape as an
      // older middleware, for the opposite reason. Denying on it would put a Premium tag on a
      // licensed appliance and drop its audit settings from the create below.
      spectator = createComponent({
        providers: [{ provide: EntitlementsService, useClass: EntitlementsService }],
      });
      const mockStore$ = spectator.inject(MockStore);

      mockStore$.setState({
        [entitlementsStateKey]: {
          entitlements: entitlementsReducer(undefined, entitlementsLoadFailed()).entitlements,
          assumed: true,
        },
      });
      mockStore$.refreshState();
      spectator.detectChanges();

      expect(premiumBadge('Object Lock')).toBeNull();
    });

    it('tags auditing without the S3_AUDIT key, and still shows it', async () => {
      spectator = createComponent({
        providers: [mockEntitlements([EntitlementFeature.S3Audit])],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      expect(premiumBadge('Auditing')).not.toBeNull();
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Audit' }))).toBe(true);
      // Versioning is a separate key, and is not implicated by this one.
      expect(premiumBadge('Versioning')).toBeNull();
    });

    it('keeps ZFS snapshot versions untagged and working without the S3_VERSIONING key', async () => {
      // Serving snapshots as versions is a TrueNAS feature, decoupled from S3 protocol versioning
      // and its entitlement in NAS-143800: a never-versioned bucket may still do it.
      spectator = createComponent({
        providers: [mockEntitlements([EntitlementFeature.S3Versioning])],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      await clickAdvancedOptions();

      expect(premiumBadge('Versioning')).not.toBeNull();
      expect(spectator.queryAll('tn-form-section').some((section) => {
        return section.querySelector('legend')?.textContent?.includes('ZFS Snapshots');
      })).toBe(true);
      expect(premiumBadge('ZFS Snapshots')).toBeNull();

      // Offered with versioning Off, and the listing limit arrives with the first pattern.
      expect(await (await getField('Versioning')).getValue()).toBe('Off');
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Snapshot Versions Listed' }))).toBe(false);
      const snapshotVersions = await loader.getHarness(
        TnChipInputHarness.with({ testId: 'chip-input-snapshot-versions' }),
      );
      await snapshotVersions.addChip('auto-*');
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Snapshot Versions Listed' }))).toBe(true);

      await (await getField('Name')).setValue('videos');
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await setOwner('alice');
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.create', [expect.objectContaining({
        versioning: S3Versioning.Off,
        snapshot_versions: ['auto-*'],
        snapshot_versions_max: 64,
      }), { force_path_conflicts: false }]);
    });

    it('tags object lock as well as versioning without the S3_VERSIONING key', async () => {
      // Object lock is implemented with versioning, so the one key gates both.
      spectator = createComponent({
        providers: [mockEntitlements([EntitlementFeature.S3Versioning])],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      expect(premiumBadge('Object Lock')).not.toBeNull();

      await clickAdvancedOptions();

      expect(premiumBadge('Versioning')).not.toBeNull();
      expect(premiumBadge('Auditing')).toBeNull();
    });

    it('sends no audit settings without the key, rather than the form\'s defaults', async () => {
      spectator = createComponent({
        providers: [mockEntitlements([EntitlementFeature.S3Audit])],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);

      await form.fillForm({ Name: 'videos' });
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await form.fillForm({ Owner: 'alice' });
      spectator.component.submit();
      await spectator.fixture.whenStable();

      // Read off the actual call rather than matched in place: a
      // `not.objectContaining` nested in the expected array passes whatever the
      // payload holds, so the assertion would never have failed.
      const createCall = jest.mocked(api.call).mock.calls
        .find(([method]) => method === 'sharing.s3.create');
      const payload = (createCall?.[1] as [Record<string, unknown>])[0];

      expect(payload).not.toHaveProperty('audit');
      expect(payload).not.toHaveProperty('audit_overflow');
      expect(payload).toMatchObject({ name: 'videos' });
    });

    it('sends the audit settings on screen while the entitlement map is still loading', async () => {
      // `undefined` is "not answered yet", and every gated section renders plainly meanwhile.
      // Reading that as a denial would quietly drop fields the form is showing as live.
      spectator = createComponent({
        providers: [
          mockProvider(EntitlementsService, {
            entitled: () => () => undefined,
            entitledStrictly: () => () => undefined,
            entitled$: () => of(true),
            entitlement: () => () => undefined,
          }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);

      await form.fillForm({ Name: 'videos' });
      await (await getField('Parent Dataset')).setValue('tank/buckets');
      await form.fillForm({ Owner: 'alice' });
      spectator.component.submit();
      await spectator.fixture.whenStable();

      const createCall = jest.mocked(api.call).mock.calls
        .find(([method]) => method === 'sharing.s3.create');
      const payload = (createCall?.[1] as [Record<string, unknown>])[0];

      expect(payload).toHaveProperty('audit');
      expect(payload).toHaveProperty('audit_overflow');
    });

    it('keeps the object lock a bucket already has when the versioning key is missing', async () => {
      // Middleware latches object lock on the dataset root and gates the transition rather than
      // the state, so a bucket that has it keeps it on an unentitled appliance. Clearing the
      // control here would turn a save of something else on the form into an attempt to unlock.
      const lockedBucket = {
        ...existingBucket,
        object_lock: true,
        object_lock_default_mode: S3ObjectLockMode.Compliance,
        object_lock_default_days: 30,
      } as S3Bucket;
      spectator = createComponent({
        props: { bucket: lockedBucket },
        providers: [mockEntitlements([EntitlementFeature.S3Versioning])],
      });
      api = spectator.inject(ApiService);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.update', [7, expect.objectContaining({
        object_lock: true,
        object_lock_default_mode: S3ObjectLockMode.Compliance,
        object_lock_default_days: 30,
      }), { force_path_conflicts: false }]);
    });
  });

  describe('editing a bucket', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { bucket: existingBucket } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
    });

    it('opens without unsaved changes from a frozen row, even where loading overrides a stored value', async () => {
      const grant = Object.freeze(existingBucket.grants[0]);
      spectator = createComponent({
        props: {
          bucket: Object.freeze({
            ...existingBucket,
            grants: Object.freeze([grant]) as unknown as S3Bucket['grants'],
            // Middleware folds Multiprotocol to Object Writer, so the form shows that instead.
            permissions_model: S3PermissionsModel.Multiprotocol,
          }),
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      expect(await (await getField('Object Ownership')).getValue()).toBe('Object Writer');
      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      await (await getField('Name')).setValue('pictures');
      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });

    it('shows a name middleware refused under the field, and takes it back when the name is edited', async () => {
      jest.spyOn(api, 'call').mockReturnValue(throwError(() => new ApiCallError({
        code: JsonRpcErrorCode.CallError,
        message: 'Validation error',
        data: {
          error: 11,
          errname: ApiErrorName.Validation,
          reason: '',
          trace: null,
          extra: [['sharing_s3_update.name', 'Another bucket already uses this name.', 22]],
        } as unknown as ApiErrorDetails,
      })));

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(await (await getField('Name')).getErrorMessage()).toBe('Another bucket already uses this name.');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getField('Name')).setValue('pictures');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('shows existing values with the dataset read only', async () => {
      await clickAdvancedOptions();

      expect(await (await getField('Name')).getValue()).toBe('photos');
      const dataset = await getField('Dataset');
      expect(await dataset.getValue()).toBe('tank/buckets/photos');
      expect(await dataset.isDisabled()).toBe(true);
      expect(await (await getCheckbox('Enabled')).isChecked()).toBe(true);
      expect(await (await getField('Permissions Model')).getValue()).toBe('S3');
      expect(await (await getField('Object Ownership')).getValue()).toBe('Bucket Owner Preferred');
      expect(await (await getField('Versioning')).getValue()).toBe('Enabled');
      const snapshotVersions = await loader.getHarness(
        TnChipInputHarness.with({ testId: 'chip-input-snapshot-versions' }),
      );
      expect(await snapshotVersions.getChips()).toEqual(['auto-*']);
      expect(await (await getField('Principal')).getValue()).toBe('Group');
      expect(await (await getField('Access')).getValue()).toBe('Read / Write');
    });

    it('keeps a stored "no default rule" when object lock is unchecked and re-checked', async () => {
      spectator = createComponent({
        props: { bucket: { ...existingBucket, object_lock: true, object_lock_default_mode: null } },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      await (await getCheckbox('Enable Object Lock')).uncheck();
      await (await getCheckbox('Enable Object Lock')).check();

      expect(await (await getField('Default Retention Mode')).getValue()).toBe('');
    });

    it('loads a stored Multiprotocol bucket with its ownership held at Object Writer', async () => {
      spectator = createComponent({
        props: {
          bucket: {
            ...existingBucket,
            permissions_model: S3PermissionsModel.Multiprotocol,
            object_ownership: S3ObjectOwnership.ObjectWriter,
          },
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      const ownership = await getField('Object Ownership');
      expect(await ownership.getValue()).toBe('Object Writer');
      expect(await ownership.isDisabled()).toBe(true);
      expect(await (await getCheckbox('Enable Object Lock')).isDisabled()).toBe(true);
    });

    it('shows a grant that lists its actions as Custom and saves the list back unchanged', async () => {
      spectator = createComponent({
        props: {
          bucket: {
            ...existingBucket,
            grants: [{
              principal_type: S3PrincipalType.Everyone,
              xid: null,
              name: '',
              access: [S3GrantAction.GetObject, S3GrantAction.PutObject],
            }],
          },
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      await clickAdvancedOptions();

      expect(await (await getField('Access')).getValue()).toBe('Custom');
      expect(await (await getField('Actions')).getValue()).toContain('GetObject');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.update', [7, expect.objectContaining({
        grants: [{
          principal_type: S3PrincipalType.Everyone,
          xid: null,
          access: [S3GrantAction.GetObject, S3GrantAction.PutObject],
        }],
      }), { force_path_conflicts: false }]);
    });

    it('lets an EVERYONE grant be switched to a user grant', async () => {
      spectator = createComponent({
        props: {
          bucket: {
            ...existingBucket,
            grants: [{
              principal_type: S3PrincipalType.Everyone, xid: null, name: '', access: S3Access.ReadOnly,
            }],
          },
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      expect(spectator.component.canSubmit()).toBe(true);

      await (await getField('Principal')).setValue('User');

      expect(await (await getField('User')).getValue()).toBe('');
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('commits a principal picked after the row switches type', async () => {
      await clickAdvancedOptions();

      // The row loads as the group `staff` (gid 1001) and `bob` carries the same number as a uid,
      // so the picker has to name the principal it actually fetched, not the one the row was
      // loaded with.
      await (await getField('Principal')).setValue('User');

      // The owner picker is an autocomplete too, so scope to the grant row.
      const principal = await loader.getHarness(TnAutocompleteHarness.with({ ancestor: 'tn-form-list-item' }));
      await principal.selectOption('bob');
      await principal.blur();

      expect(await principal.getInputValue()).toBe('bob');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.update', [7, expect.objectContaining({
        grants: [{ principal_type: S3PrincipalType.User, xid: 1001, access: S3Access.ReadWrite }],
      }), { force_path_conflicts: false }]);
    });

    it('requires retention days once object lock is on with a default retention mode', async () => {
      await (await getCheckbox('Enable Object Lock')).check();
      expect(spectator.component.canSubmit()).toBe(true);

      await (await getField('Default Retention Mode')).setValue('Compliance');

      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('stops requiring retention days once object lock is turned off again', async () => {
      await (await getCheckbox('Enable Object Lock')).check();
      await (await getField('Default Retention Mode')).setValue('Compliance');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getCheckbox('Enable Object Lock')).uncheck();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('refuses to take versioning back to Off on a bucket that already has it', async () => {
      await clickAdvancedOptions();
      const versioning = await getField('Versioning');

      // Middleware gates the transition, not the state: a bucket that arrived versioned may move
      // between Enabled and Suspended, never back to Off. Said here rather than left to the save.
      await versioning.setValue('Off');
      expect(await versioning.getValue()).toBe('Enabled');

      // Suspended is still reachable — it keeps the stored versions.
      await versioning.setValue('Suspended');
      expect(await versioning.getValue()).toBe('Suspended');

      // And the hint says where the deliberate way through lives.
      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Versioning' }));
      // Plain text: a form-field hint does not render markup, so a tag would show up literally.
      const hint = await field.getHint();
      expect(hint).toContain('force it off below');
      expect(hint).not.toMatch(/<[a-z]/);
    });

    it('holds object lock on a bucket that already has it, which middleware will not lower', async () => {
      spectator = createComponent({
        props: { bucket: { ...existingBucket, object_lock: true } as S3Bucket },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      const lock = await getCheckbox('Enable Object Lock');
      expect(await lock.isChecked()).toBe(true);
      expect(await lock.isDisabled()).toBe(true);

      // The object-lock field carries no label, so the section it sits in is the anchor.
      const section = spectator.queryAll('tn-form-section')
        .find((element) => element.querySelector('legend')?.textContent?.includes('Object Lock'));
      expect(section?.textContent).toContain('cannot be turned off');
    });

    it('offers the destructive way out beside the option it unlocks, and applies it', async () => {
      await clickAdvancedOptions();
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      const force = await loader.getHarness(TnButtonHarness.with({ label: 'Force Disable Versioning' }));
      await force.click();

      // A confirmation checkbox rather than a plain yes: `sharing.s3.update` refuses this
      // transition precisely because the versions cannot survive it.
      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(
        expect.objectContaining({ confirmationCheckboxText: expect.any(String), buttonColor: 'warn' }),
      );
      expect(api.call).toHaveBeenCalledWith('sharing.s3.force_disable_versioning', [7]);

      // Closed as a success, so the opener reloads. A stale row would reopen with versioning on, and
      // an unrelated Save from it would re-enable versioning on the bucket just forced off.
      expect(closed).toHaveBeenCalledWith(true);
    });

    it('shows it disabled on a locked bucket, rather than leaving the absence to explain itself', async () => {
      spectator = createComponent({
        props: { bucket: { ...existingBucket, object_lock: true } as S3Bucket },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await clickAdvancedOptions();

      // Middleware refuses a locked bucket, but the reason has to be where someone looks for the
      // action — a missing button cannot say why it is missing.
      const force = await loader.getHarness(TnButtonHarness.with({ label: 'Force Disable Versioning' }));
      expect(await force.isDisabled()).toBe(true);

      // The reason sits on the wrapper, where a hover can reach it past the disabled button.
      const reason = spectator.query('.force-disable-versioning', { read: TnTooltipDirective });
      expect(reason?.message()).toContain('keeps its version history');
      expect(reason?.disabled()).toBe(false);

      // And the select says the state is permanent, not "while object lock is on" — the lock on
      // such a bucket can never be turned off.
      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Versioning' }));
      expect(await field.getHint()).toContain('for as long as this bucket exists');
    });

    it('does not let a hidden snapshot listing limit block Save, and sends the stored limit instead', async () => {
      await clickAdvancedOptions();
      // The CDK harness cannot type an empty string, so an out-of-range value stands in for a blank one.
      await (await getField('Snapshot Versions Listed')).setValue('0');
      expect(spectator.component.canSubmit()).toBe(false);

      // The limit applies to a selection, so clearing the patterns hides it — and a hidden field
      // must not keep Save disabled with nothing on screen to fix.
      const snapshotVersions = await loader.getHarness(
        TnChipInputHarness.with({ testId: 'chip-input-snapshot-versions' }),
      );
      await snapshotVersions.removeChip('auto-*');

      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Snapshot Versions Listed' }))).toBe(false);
      expect(spectator.component.canSubmit()).toBe(true);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.update', [7, expect.objectContaining({
        snapshot_versions: [],
        snapshot_versions_max: 64,
      }), { force_path_conflicts: false }]);
    });

    it('keeps the Basic toggle disabled while an advanced field is invalid', async () => {
      await clickAdvancedOptions();
      const [toggle] = spectator.component.footerActions;
      expect(toggle.disabled()).toBe(false);

      await (await getField('Snapshot Versions Listed')).setValue('0');
      expect(toggle.disabled()).toBe(true);

      await (await getField('Snapshot Versions Listed')).setValue('5');
      expect(toggle.disabled()).toBe(false);

      const grants = await loader.getHarness(TnFormListHarness.with({ label: 'Grants' }));
      await grants.add();
      expect(toggle.disabled()).toBe(true);
    });

    it('does not let a hidden out-of-range retention period block Save', async () => {
      await (await getCheckbox('Enable Object Lock')).check();
      await (await getField('Default Retention Mode')).setValue('Governance');
      await (await getField('Default Retention Days')).setValue('0');
      expect(spectator.component.canSubmit()).toBe(false);

      await (await getCheckbox('Enable Object Lock')).uncheck();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('updates the bucket without sending the dataset', async () => {
      await setOwner('bob');
      await (await getCheckbox('Enabled')).uncheck();

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.s3.update', [7, {
        name: 'photos',
        owner: 'bob',
        enabled: false,
        permissions_model: S3PermissionsModel.S3,
        object_ownership: S3ObjectOwnership.BucketOwnerPreferred,
        grants: [{ principal_type: S3PrincipalType.Group, xid: 1001, access: S3Access.ReadWrite }],
        versioning: S3Versioning.Enabled,
        snapshot_versions: ['auto-*'],
        snapshot_versions_max: 64,
        multipart_etag: S3MultipartEtag.Composite,
        audit: null,
        audit_overflow: null,
        object_lock: false,
        object_lock_default_mode: null,
        object_lock_default_days: null,
      }, { force_path_conflicts: false }]);
      expect(closed).toHaveBeenCalledWith(true);
    });
    describe('of an existing dataset', () => {
      beforeEach(() => {
        spectator = createComponent({
          props: {
            bucket: {
              ...existingBucket,
              dataset: 'tank/shares/media',
              layout: S3BucketLayout.Dataset,
              permissions_model: S3PermissionsModel.Multiprotocol,
              object_ownership: S3ObjectOwnership.ObjectWriter,
              versioning: S3Versioning.Off,
              snapshot_versions: [],
            },
          },
        });
        loader = TestbedHarnessEnvironment.loader(spectator.fixture);
        api = spectator.inject(ApiService);
      });

      it('says the dataset is read-only and offers neither the layout nor what it rules out', async () => {
        await clickAdvancedOptions();

        expect(await loader.hasHarness(TnRadioGroupHarness)).toBe(false);
        const datasetField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Dataset' }));
        expect(await datasetField.getHint()).toBe('Served read-only over S3.');
        expect(await loader.hasHarness(TnCheckboxHarness.with({ label: 'Enable Object Lock' }))).toBe(false);
        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Versioning' }))).toBe(false);
        expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Snapshot Versions' }))).toBe(false);
      });

      it('updates the bucket without sending the dataset or the layout', async () => {
        spectator.component.submit();
        await spectator.fixture.whenStable();

        const [, [, update]] = (api.call as jest.Mock).mock.calls
          .find(([method]) => method === 'sharing.s3.update') as [string, [number, Record<string, unknown>]];
        expect(update).not.toHaveProperty('dataset');
        expect(update).not.toHaveProperty('layout');
      });
    });
  });
});
