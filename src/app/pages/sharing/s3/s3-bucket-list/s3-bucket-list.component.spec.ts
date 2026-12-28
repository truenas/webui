import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { Spectator, byText, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnIconButtonHarness, TnMenuHarness, TnMenuTesting, TnSelectHarness, TnSlideToggleHarness,
  TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { Subject, of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DatasetTier } from 'app/enums/dataset-tier.enum';
import { S3ObjectOwnership, S3PermissionsModel, S3Versioning } from 'app/enums/s3.enum';
import { S3Bucket } from 'app/interfaces/s3.interface';
import { ZfsTierRewriteJobEntry } from 'app/interfaces/zfs-tier.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { AsyncDataProvider } from 'app/modules/tn-table/classes/async-data-provider/async-data-provider';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { S3BucketFormComponent } from 'app/pages/sharing/s3/s3-bucket-form/s3-bucket-form.component';
import { S3BucketListComponent } from 'app/pages/sharing/s3/s3-bucket-list/s3-bucket-list.component';
import {
  S3BucketRecoverFormComponent,
} from 'app/pages/sharing/s3/s3-bucket-recover-form/s3-bucket-recover-form.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

describe('S3BucketListComponent', () => {
  let spectator: Spectator<S3BucketListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const buckets = [
    {
      id: 1,
      name: 'backups',
      dataset: 'tank/buckets/backups',
      owner: 'bob',
      permissions_model: S3PermissionsModel.S3,
      object_ownership: S3ObjectOwnership.BucketOwnerEnforced,
      versioning: S3Versioning.Enabled,
      object_lock: true,
      enabled: true,
      locked: false,
      // Carries tier info so the tiering-disabled test below pins that clause, not a missing tier.
      tier: { tier_type: DatasetTier.Regular, tier_job: null },
    },
  ] as S3Bucket[];

  /** What `sharing.s3.query` answers, so a test can shape the row its action reads. */
  let listedBuckets: S3Bucket[];

  const commonProviders = [
    mockAuth(),
    mockProvider(EmptyService),
    mockProvider(ErrorHandlerService),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
      confirmDelete: jest.fn(() => of(undefined)),
      error: jest.fn(),
    }),
    mockProvider(FormSidePanelService, {
      open: jest.fn(() => SlideInResult.empty()),
    }),
    provideMockStore({
      selectors: [{ selector: selectPreferences, value: {} }],
    }),
    mockApi([
      mockCall('sharing.s3.path_compatibility_checks', {}),
      mockCall('sharing.s3.delete', null),
      mockCall('sharing.s3.update', { id: 10 } as WebUiQueryEntity<'sharing.s3.query'>),
      mockQuery('pool.query', [{ path: '/mnt/tank' }] as WebUiQueryEntity<'pool.query'>[]),
      // The rows change per test, so each query frame is answered with what `listedBuckets` holds when it is sent.
      (api) => api.client.connection.autoReply('sharing.s3.query', ({ id }) => {
        queueMicrotask(() => api.client.connection.receive({ jsonrpc: '2.0', id, result: listedBuckets }));
      }),
    ]),
  ];

  const createComponent = createComponentFactory({
    component: S3BucketListComponent,
    providers: [...commonProviders, mockSharingTierService({ enabled: false })],
  });

  async function openRowMenu(): Promise<TnMenuHarness> {
    const trigger = await loader.getHarness(TnIconButtonHarness.with({ name: 'dots-vertical' }));
    await trigger.click();
    return TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
  }

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    listedBuckets = buckets;
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('shows the early access badge beside the page title', () => {
    expect(spectator.query(byText('Early Access'))!.closest('ix-page-header')).not.toBeNull();
  });

  it('shows table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Dataset', 'Owner', 'Permissions Model', 'Versioning', 'Object Lock', 'Enabled',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      ['backups', 'tank/buckets/backups', 'bob', 'S3', 'Enabled', 'Yes', ''],
    ]);
  });

  it('shows each bucket as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('backups');
    expect(await table.getCardFieldValue(0, 'owner')).toBe('bob');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });
    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalled();
  });

  it('titles a card by its name, with its badge, when the picker hid the Name column', async () => {
    listedBuckets = [{ ...buckets[0], enabled: false }];
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Name');
    expect(await table.getHeaderTexts()).not.toContain('Name');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('backupsDisabled');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Name');
  });

  it('turns a bucket off from its card\'s ⋮ menu, since a card has no Enabled switch', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

    const menu = await openRowMenu();
    expect(await menu.getItemLabels()).toEqual(['Edit', 'Disable', 'Edit Filesystem ACL', 'Delete']);
    await menu.clickItem({ label: 'Disable' });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'sharing.s3.update',
      [1, { enabled: false }, { force_path_conflicts: false }],
    );
  });

  it('sends the change once when Disable is pressed again while it saves', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    const update$ = new Subject<S3Bucket>();
    const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

    await (await openRowMenu()).clickItem({ label: 'Disable' });
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Disable' });
    expect(call.mock.calls.filter(([method]) => method === 'sharing.s3.update')).toHaveLength(1);
    expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(true);

    update$.error(new Error('nope'));
    expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(false);
  });

  it('opens the recover panel when Recover is pressed and reloads however it is closed', async () => {
    const formPanel = spectator.inject(FormSidePanelService);
    // A cancel: a recovery that partly failed is closed this way, with some buckets already back.
    jest.spyOn(formPanel, 'open').mockReturnValue(SlideInResult.cancel());
    const load = jest.spyOn(AsyncDataProvider.prototype, 'load');

    await (await loader.getHarness(TnButtonHarness.with({ label: 'Recover' }))).click();

    expect(formPanel.open).toHaveBeenCalledWith(S3BucketRecoverFormComponent, {
      title: 'Recover S3 Buckets',
      saveLabel: 'Recover',
    });
    expect(load).toHaveBeenCalled();
    load.mockRestore();
  });

  it('opens the bucket form when Add is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(S3BucketFormComponent, {
      title: 'Add S3 Bucket',
      inputs: { bucket: undefined },
    });
  });

  it('opens the bucket form with the row when Edit is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit' });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(S3BucketFormComponent, {
      title: 'Edit S3 Bucket',
      inputs: { bucket: expect.objectContaining(buckets[0]) },
    });
  });

  it('navigates to the filesystem ACL editor for the bucket data directory when Edit Filesystem ACL is pressed', async () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit Filesystem ACL' });

    expect(router.navigate).toHaveBeenCalledWith(['/', 'datasets', 'acl', 'edit'], {
      queryParams: { path: '/mnt/tank/buckets/backups/s3data', returnUrl: router.url },
    });
  });

  it('confirms deletion when Delete is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: expect.any(String),
      message: expect.any(String),
      call: expect.any(Function),
    });
  });

  it('keeps the toggle disabled while saving and reverts it when the update fails', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    expect(await toggle.isChecked()).toBe(true);
    // The failure arrives after the flip has been applied, as a real API error would.
    const update$ = new Subject<S3Bucket>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

    await toggle.uncheck();
    expect(await toggle.isChecked()).toBe(false);
    expect(await toggle.isDisabled()).toBe(true);
    update$.error(new Error('nope'));

    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    expect(await toggle.isChecked()).toBe(true);
    expect(await toggle.isDisabled()).toBe(false);
  });

  it('does not offer Change Storage Tier when tiering is disabled', async () => {
    const menu = await openRowMenu();
    expect(await menu.getItemLabels()).not.toContain('Change Storage Tier');
  });

  describe('with tiering enabled', () => {
    const tier = { tier_type: DatasetTier.Performance, tier_job: null };

    const createTierComponent = createComponentFactory({
      component: S3BucketListComponent,
      providers: [...commonProviders, mockSharingTierService({ enabled: true })],
    });

    async function createWithBuckets(rows: S3Bucket[]): Promise<void> {
      listedBuckets = rows;
      spectator = createTierComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    }

    it('shows the Storage Tier column after the other columns', async () => {
      await createWithBuckets([{ ...buckets[0], tier }]);

      expect(await table.getHeaderTexts()).toEqual([
        'Name', 'Dataset', 'Owner', 'Permissions Model', 'Versioning', 'Object Lock', 'Enabled', 'Storage Tier',
      ]);
      expect(await table.getAllRowTexts()).toEqual([
        ['backups', 'tank/buckets/backups', 'bob', 'S3', 'Enabled', 'Yes', '', 'Performance'],
      ]);
    });

    it('offers Change Storage Tier for a bucket with tier info', async () => {
      await createWithBuckets([{ ...buckets[0], tier }]);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toContain('Change Storage Tier');
    });

    it('does not offer Change Storage Tier for a locked bucket', async () => {
      await createWithBuckets([{ ...buckets[0], tier, locked: true }]);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).not.toContain('Change Storage Tier');
    });
  });

  // Its own block with its own Subject: the mock's job subscription outlives the component,
  // so a Subject shared with other tests would let their reloads satisfy the spy below.
  describe('tier job refresh', () => {
    const tierJobUpdates$ = new Subject<ZfsTierRewriteJobEntry>();

    const createTierJobComponent = createComponentFactory({
      component: S3BucketListComponent,
      providers: [...commonProviders, mockSharingTierService({ enabled: true, jobUpdates$: tierJobUpdates$ })],
    });

    it('reloads buckets when a tier job update is emitted', () => {
      listedBuckets = [{ ...buckets[0], tier: { tier_type: DatasetTier.Performance, tier_job: null } }];
      spectator = createTierJobComponent();
      const loadSpy = jest.spyOn(AsyncDataProvider.prototype, 'load');

      tierJobUpdates$.next({ tier_job_id: 'job-1' } as ZfsTierRewriteJobEntry);

      expect(loadSpy).toHaveBeenCalledTimes(1);
      loadSpy.mockRestore();
    });
  });
});
