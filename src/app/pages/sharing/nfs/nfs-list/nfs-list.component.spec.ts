import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator, byText, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnIconButtonHarness, TnMenuHarness, TnMenuTesting,
  TnSelectHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { Subject, of } from 'rxjs';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockEntitlements } from 'app/core/testing/utils/mock-entitlements.utils';
import { DatasetTier } from 'app/enums/dataset-tier.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { NfsShare } from 'app/interfaces/nfs-share.interface';
import { ZfsTierRewriteJobEntry } from 'app/interfaces/zfs-tier.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { NfsFormComponent } from 'app/pages/sharing/nfs/nfs-form/nfs-form.component';
import { NfsListComponent } from 'app/pages/sharing/nfs/nfs-list/nfs-list.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

const shares: Partial<NfsShare>[] = [
  {
    id: 1,
    enabled: true,
    hosts: ['host1', 'host2'],
    networks: ['network1', 'network2'],
    comment: 'comment',
    path: 'some-path',
  },
  {
    id: 2,
    enabled: false,
    hosts: [],
    networks: [],
    comment: '',
    path: 'switched-off-path',
  },
];

// The add/edit form is opened through FormSidePanelService, which hosts it in
// its own side-panel container — the list only asserts the open() contract.
const commonProviders = [
  mockAuth(),
  mockEntitlements(),
  mockProvider(EmptyService),
  mockProvider(DialogService, {
    confirm: jest.fn(() => of(true)),
    confirmDelete: jest.fn(() => of(undefined)),
  }),
  mockProvider(FormSidePanelService, {
    open: jest.fn(() => SlideInResult.empty()),
  }),
  provideMockStore({
    selectors: [
      {
        selector: selectPreferences,
        value: {},
      },
    ],
  }),
];

describe('NfsListComponent', () => {
  let spectator: Spectator<NfsListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const createComponent = createComponentFactory({
    component: NfsListComponent,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.nfs.path_compatibility_checks', {}),
        mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
        mockQuery('sharing.nfs.query', shares as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
        mockCall('sharing.nfs.delete', null),
        mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
      ]),
      mockSharingTierService({ enabled: false }),
    ],
  });

  async function openRowMenu(rowIndex = 0): Promise<TnMenuHarness> {
    const triggers = await loader.getAllHarnesses(TnIconButtonHarness.with({ name: 'dots-vertical' }));
    await triggers[rowIndex].click();
    return TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
  }

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('shows Add in the page header, beside the page title', () => {
    expect(spectator.query('ix-page-header')).toContainText('Add');
  });

  it('opens the form in a side panel when "Add" is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();
    spectator.detectChanges();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(NfsFormComponent, {
      title: 'Add NFS Share',
      inputs: { nfsShareData: { existingNfsShare: undefined } },
    });
  });

  it('opens the form with the row data when "Edit" is pressed', async () => {
    const menu = await openRowMenu();
    // The table's Enabled switch turns a share on and off, so the menu doesn't.
    expect(await menu.getItemLabels()).toEqual(['Edit', 'Delete']);
    await menu.clickItem({ label: 'Edit' });
    spectator.detectChanges();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(NfsFormComponent, {
      title: 'Edit NFS Share',
      inputs: { nfsShareData: { existingNfsShare: shares[0] } },
    });
  });

  it('reloads the list after a successful form submission', async () => {
    jest.spyOn(spectator.inject(FormSidePanelService), 'open').mockReturnValue(SlideInResult.success(true));
    const loadSpy = jest.spyOn(spectator.component.dataProvider, 'load');

    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();
    spectator.detectChanges();

    expect(loadSpy).toHaveBeenCalled();
  });

  it('updates NFS Enabled status once the toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    await toggle.uncheck();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'sharing.nfs.update',
      [1, { enabled: false }, { force_path_conflicts: false }],
    );
  });

  it('keeps the toggle disabled while saving and reverts it when the update fails', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    expect(await toggle.isChecked()).toBe(true);
    // The failure arrives after the flip has been applied, as a real API error would.
    const update$ = new Subject<NfsShare>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

    await toggle.uncheck();
    expect(await toggle.isChecked()).toBe(false);
    expect(await toggle.isDisabled()).toBe(true);
    update$.error(new Error('nope'));

    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    expect(await toggle.isChecked()).toBe(true);
    expect(await toggle.isDisabled()).toBe(false);
  });

  it('opens delete dialog when "Delete" is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: expect.any(String),
      message: expect.any(String),
      call: expect.any(Function),
    });
  });

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Path', 'Description', 'Networks', 'Hosts', 'Enabled', 'Expose Snapshots',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      ['some-path', 'comment', 'network1, network2', 'host1, host2', '', 'No'],
      ['switched-off-path', '', '', '', '', 'No'],
    ]);
  });

  it('shows each share as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(2);
    expect(await table.getCardTitle(0)).toBe('some-path');
    expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['comment', 'networks', 'hosts']);
    expect(await table.getCardFieldValue(0, 'hosts')).toBe('host1, host2');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit' });
    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(NfsFormComponent, {
      title: 'Edit NFS Share',
      inputs: { nfsShareData: { existingNfsShare: shares[0] } },
    });
  });

  it('marks a disabled share with a badge by its card title instead of an Enabled switch', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);
    expect(await table.getCardTitle(0)).toBe('some-path');
    // The badge follows the path in the title row.
    expect(await table.getCardTitle(1)).toBe('switched-off-pathDisabled');
  });

  it('titles a card by its path, with its badge, when the picker hid the Path column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Path');
    expect(await table.getHeaderTexts()).not.toContain('Path');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(1)).toBe('switched-off-pathDisabled');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Path');
  });

  it('turns a share off and on from its card\'s ⋮ menu', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    const api = spectator.inject(ApiService);

    const enabledShareMenu = await openRowMenu(0);
    expect(await enabledShareMenu.getItemLabels()).toEqual(['Edit', 'Disable', 'Delete']);
    await enabledShareMenu.clickItem({ label: 'Disable' });
    expect(api.call).toHaveBeenCalledWith(
      'sharing.nfs.update',
      [1, { enabled: false }, { force_path_conflicts: false }],
    );

    const disabledShareMenu = await openRowMenu(1);
    expect(await disabledShareMenu.getItemLabels()).toEqual(['Edit', 'Enable', 'Delete']);
    await disabledShareMenu.clickItem({ label: 'Enable' });
    expect(api.call).toHaveBeenCalledWith(
      'sharing.nfs.update',
      [2, { enabled: true }, { force_path_conflicts: false }],
    );
  });

  it('sends the change once when Disable is pressed again while it saves', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    const update$ = new Subject<NfsShare>();
    const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

    await (await openRowMenu()).clickItem({ label: 'Disable' });
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Disable' });
    expect(call.mock.calls.filter(([method]) => method === 'sharing.nfs.update')).toHaveLength(1);
    expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(true);

    update$.error(new Error('nope'));
    expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(false);
  });

  it('moves the NFS Sessions link from the card header to the sort bar in a narrow container', () => {
    expect(spectator.query(byText('NFS Sessions', { selector: 'a' }))!.closest('.sort-bar-link')).toBeNull();

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(spectator.queryAll(byText('NFS Sessions', { selector: 'a' }))).toHaveLength(1);
    expect(spectator.query(byText('NFS Sessions', { selector: 'a' }))!.closest('.sort-bar-link')).not.toBeNull();
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...shares[0],
            path: '/mnt/exported/data',
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
        mockSharingTierService({ enabled: false }),
      ],
    });

    beforeEach(() => {
      spectator = createExportedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('should disable toggle when share is on an exported pool', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(true);
    });
  });

  describe('with locked shares', () => {
    const createLockedComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...shares[0],
            locked: true,
            path: '/mnt/pool/data',
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
        mockSharingTierService({ enabled: false }),
      ],
    });

    beforeEach(() => {
      spectator = createLockedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('should disable toggle when share is locked', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(true);
    });
  });

  describe('tier refresh integration', () => {
    const jobUpdates$ = new Subject<ZfsTierRewriteJobEntry>();

    const createTierComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', shares as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
        mockSharingTierService({ enabled: true, jobUpdates$ }),
      ],
    });

    beforeEach(() => {
      spectator = createTierComponent();
      spectator.detectChanges();
    });

    it('reloads shares when a tier job update is emitted', () => {
      const loadSpy = jest.spyOn(spectator.component.dataProvider, 'load');
      jobUpdates$.next({ tier_job_id: 'job-1' } as ZfsTierRewriteJobEntry);
      expect(loadSpy).toHaveBeenCalled();
    });
  });

  describe('Change Storage Tier action hidden when tier missing', () => {
    const createNoTierComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...shares[0],
            path: '/mnt/pool/data',
            tier: null,
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
        mockSharingTierService({ enabled: true }),
      ],
    });

    beforeEach(async () => {
      spectator = createNoTierComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('does not show Change Storage Tier in the action menu', async () => {
      const menu = await openRowMenu();
      const labels = await menu.getItemLabels();
      expect(labels.some((label) => label.includes('Change Storage Tier'))).toBe(false);
    });
  });

  describe('Change Storage Tier action hidden when row is locked', () => {
    const createLockedTierComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...shares[0],
            path: '/mnt/pool/data',
            locked: true,
            tier: { tier_type: DatasetTier.Performance, tier_job: null },
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', shares[0] as unknown as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
        mockSharingTierService({ enabled: true }),
      ],
    });

    beforeEach(async () => {
      spectator = createLockedTierComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('does not show Change Storage Tier in the action menu', async () => {
      const menu = await openRowMenu();
      const labels = await menu.getItemLabels();
      expect(labels.some((label) => label.includes('Change Storage Tier'))).toBe(false);
    });
  });

  describe('without the NFS_SNAPSHOT entitlement', () => {
    const createDeniedComponent = createComponentFactory({
      component: NfsListComponent,
      providers: [
        ...commonProviders,
        mockEntitlements([EntitlementFeature.NfsSnapshot]),
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', shares as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
        ]),
        mockSharingTierService({ enabled: false }),
      ],
    });

    beforeEach(async () => {
      spectator = createDeniedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('leaves the Expose Snapshots column out of the table', async () => {
      expect(await table.getHeaderTexts()).toEqual([
        'Path', 'Description', 'Networks', 'Hosts', 'Enabled',
      ]);
    });
  });
});
