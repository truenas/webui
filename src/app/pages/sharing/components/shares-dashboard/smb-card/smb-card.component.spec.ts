import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { byRole, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness,
  TnDialog,
  TnIconHarness,
  TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { Service } from 'app/interfaces/service.interface';
import { SmbShare, SmbSharePurpose, SmbSharesec } from 'app/interfaces/smb-share.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import {
  TablePagerShowMoreComponent,
} from 'app/modules/tn-table/components/table-pager-show-more/table-pager-show-more.component';
import { openRowActionsMenu } from 'app/modules/tn-table/testing/table-row-actions.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { SmbCardComponent } from 'app/pages/sharing/components/shares-dashboard/smb-card/smb-card.component';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { PathConsumer } from 'app/services/path-conflicts/path-conflicts.service';
import { selectServices } from 'app/store/services/services.selectors';

describe('SmbCardComponent', () => {
  let spectator: Spectator<SmbCardComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const smbShares = [
    {
      id: 3,
      purpose: SmbSharePurpose.LegacyShare,
      path: '/mnt/APPS/smb1',
      name: 'smb123',
      comment: 'pool',
      enabled: true,
      audit: {
        enable: true,
      },
      options: {
        home: true,
      },
    },
  ] as unknown as WebUiQueryEntity<'sharing.smb.query'>[];

  const commonImports = [TablePagerShowMoreComponent];

  const commonProviders = [
    mockAuth(),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
      confirmDelete: jest.fn(() => of(undefined)),
    }),
    mockProvider(TnDialog, {
      open: jest.fn(() => ({
        closed: of(true),
      })),
    }),
    mockProvider(LoaderService, {
      withLoader: jest.fn(() => (source$: unknown) => source$),
    }),
    mockProvider(FormSidePanelService, {
      open: jest.fn(() => SlideInResult.empty()),
    }),
    mockProvider(SnackbarService),
    provideMockStore({
      initialState: {
        alerts: {
          ids: [], entities: {}, isLoading: false, isPanelOpen: false, error: null,
        },
      },
      selectors: [
        {
          selector: selectServices,
          value: [{
            id: 4,
            service: ServiceName.Cifs,
            state: ServiceStatus.Stopped,
            enable: false,
          } as Service],
        },
      ],
    }),
  ];

  const createComponent = createComponentFactory({
    component: SmbCardComponent,
    imports: commonImports,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.smb.path_compatibility_checks', {}),
        mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
        mockQuery('sharing.smb.query', smbShares),
        mockCall('sharing.smb.delete', null),
        mockCall('sharing.smb.update', { id: 3 } as WebUiQueryEntity<'sharing.smb.query'>),
        mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
      ]),
      mockSharingTierService({ enabled: false }),
    ],
  });

  function openRowMenu(): Promise<TnMenuHarness> {
    return openRowActionsMenu(spectator.fixture);
  }

  describe('with active pool shares', () => {
    let restoreResizeObserver: () => void;

    beforeEach(async () => {
      restoreResizeObserver = TnTableTesting.installResizeObserver();
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);

      const router = spectator.inject(Router);
      Object.defineProperty(router, 'url', {
        value: '/sharing',
        writable: false,
      });
    });

    afterEach(() => restoreResizeObserver());

    it('should show table rows', async () => {
      expect(await table.getHeaderTexts()).toEqual(['Name', 'Path', 'Description', 'Enabled', 'Audit Logging']);
      expect(await table.getAllRowTexts()).toEqual([
        ['smb123', '/mnt/APPS/smb1', 'pool', '', 'Yes'],
      ]);
    });

    it('gives the table a floor below which it scrolls inside the card', () => {
      expect(spectator.query<HTMLElement>('table')!.style.minWidth).toBe('calc(110px * 5 + var(--tn-table-actions-width))');
    });

    it('shows the TrueSearch indexing state beside the share name without adding a column', async () => {
      spectator.inject(MockApiService).emitEvent('truesearch.status', {
        msg: 'added',
        collection: 'truesearch.status',
        fields: {
          datasets: [{
            dataset: 'APPS/smb1',
            path: '/mnt/APPS/smb1',
            state: TruesearchState.Indexing,
            progress: {
              type: TruesearchPassType.Build, entries: 42, total: 100, percent: 42,
            },
            last_pass: null,
          }],
        } as TruesearchStatus,
      });
      spectator.detectChanges();

      const icon = await loader.getHarness(TnIconHarness.with({ ancestor: '.name-cell' }));
      expect(await icon.getName()).toBe('mdi-sync');
      expect(spectator.query('.name-cell .truesearch-status')!.getAttribute('aria-label')).toContain('Indexing 42%');
      expect(await table.getHeaderTexts()).toEqual(['Name', 'Path', 'Description', 'Enabled', 'Audit Logging']);
    });

    it('opens the SMB form when the projected Add button is clicked', async () => {
      const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
      await addButton.click();

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbFormComponent, {
        title: 'Add SMB Share',
        inputs: { smbShareData: { existingSmbShare: undefined } },
      });
    });

    it('toggles the SMB service when the projected header toggle is changed', async () => {
      const toggleState = jest.spyOn(spectator.inject(ServiceActionsMenuService), 'toggleServiceState')
        .mockImplementation(() => {});
      const toggle = await loader.getHarness(
        TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
      );
      await toggle.toggle();

      expect(toggleState).toHaveBeenCalledWith(expect.objectContaining({ service: ServiceName.Cifs }));
    });

    it('names the title link after its text alone; the tooltip says where it goes', () => {
      expect(spectator.query(byRole('link', { name: 'Windows (SMB) Shares' }))).toExist();
      expect(spectator.query('.title-icon')).toHaveAttribute('aria-hidden', 'true');
    });

    it('shows form to edit an existing SMB Share when Edit button is pressed', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: /^Edit$/ });

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbFormComponent, {
        title: 'Edit SMB Share',
        inputs: { smbShareData: { existingSmbShare: expect.objectContaining(smbShares[0]) } },
      });
    });

    it('shows confirmation to delete SMB Share when Delete button is pressed', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });

      expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalled();
    });

    it('updates SMB Enabled status once toggle is updated', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

      expect(await toggle.isChecked()).toBe(true);

      await toggle.uncheck();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.smb.update',
        [3, { enabled: false }, { force_path_conflicts: false }],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('SMB share «smb123» disabled');
    });

    it('handles edit Share ACL', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Edit Share ACL' });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.smb.getacl',
        [{ share_name: 'homes' }],
      );

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbAclComponent, {
        title: 'Share ACL for test',
        inputs: { shareName: 'test' },
      });
    });

    it('handles edit Filesystem ACL', async () => {
      const router = spectator.inject(Router);
      jest.spyOn(router, 'navigate').mockImplementation();

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Edit Filesystem ACL' });

      expect(router.navigate).toHaveBeenCalledWith(
        ['/', 'datasets', 'acl', 'edit'],
        { queryParams: { path: '/mnt/APPS/smb1', returnUrl: '/sharing' } },
      );
    });

    it('should not disable toggle when share is on an active pool', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(false);
    });

    it('shows each share as a card in a narrow container', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('smb123');
      expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['path', 'comment']);
      expect(await table.getCardFieldValue(0, 'path')).toBe('/mnt/APPS/smb1');

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalled();
    });

    it('keeps the share name on one line in the table only, so a card title reads in full', () => {
      expect(spectator.query('.name-cell')).toHaveClass('one-line');

      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(spectator.query('.name-cell')).not.toHaveClass('one-line');
    });

    it('turns a share off from its card\'s ⋮ menu, since a card has no Enabled switch', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toContain('Disable');
      await menu.clickItem({ label: 'Disable' });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.smb.update',
        [3, { enabled: false }, { force_path_conflicts: false }],
      );
    });

    it('sends the change once when Disable is pressed again while it saves', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
      const update$ = new Subject<SmbShare>();
      const call = jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

      await (await openRowMenu()).clickItem({ label: 'Disable' });
      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Disable' });
      expect(call.mock.calls.filter(([method]) => method === 'sharing.smb.update')).toHaveLength(1);
      expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(true);

      update$.error(new Error('nope'));
      expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(false);
    });
  });

  describe('enabling a share whose path is used elsewhere', () => {
    let restoreResizeObserver: () => void;

    beforeEach(() => {
      restoreResizeObserver = TnTableTesting.installResizeObserver();
      spectator = createComponent({ detectChanges: false });
      const mockApiService = spectator.inject(MockApiService);
      mockApiService.mockQuery('sharing.smb.query', [{ ...smbShares[0], enabled: false }]);
      mockApiService.mockCall('sharing.smb.path_compatibility_checks', {
        '/mnt/APPS/smb1': [{
          service: 'app', id: 1, name: 'app1', path: '/mnt/APPS/smb1',
        } as PathConsumer],
      });
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    afterEach(() => restoreResizeObserver());

    it('keeps the toggle disabled while the user decides', async () => {
      const decision$ = new Subject<boolean>();
      const dialog = spectator.inject(DialogService);
      jest.mocked(dialog.confirm).mockReturnValueOnce(decision$);
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

      await toggle.check();
      expect(await toggle.isDisabled()).toBe(true);

      decision$.next(false);
      decision$.complete();
      expect(await toggle.isDisabled()).toBe(false);
      expect(await toggle.isChecked()).toBe(false);
    });

    it('does not enable the share and reverts the toggle when the user cancels', async () => {
      const dialog = spectator.inject(DialogService);
      jest.mocked(dialog.confirm).mockReturnValueOnce(of(false));
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isChecked()).toBe(false);

      await toggle.check();

      expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Path Used Elsewhere' }));
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.smb.update', expect.anything());
      expect(await toggle.isChecked()).toBe(false);
    });

    it('leaves the share off when the user cancels after choosing Enable from a card\'s ⋮ menu', async () => {
      const dialog = spectator.inject(DialogService);
      jest.mocked(dialog.confirm).mockReturnValueOnce(of(false));
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Enable' });
      // RxJS rethrows an error from `complete` on a timer, where jest-fail-on-console reports it.
      await new Promise((resolve) => {
        setTimeout(resolve);
      });

      expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Path Used Elsewhere' }));
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.smb.update', expect.anything());
    });
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', [{
            ...smbShares[0],
            path: '/mnt/exported/data',
          }] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
          mockCall('sharing.smb.delete', null),
          mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
          mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
        ]),
      ],
    });

    beforeEach(async () => {
      spectator = createExportedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('should disable toggle when share is on an exported pool', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(true);
    });

    it('should disable Edit Share ACL for exported pool shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: 'Edit Share ACL' })).toBe(true);
    });

    it('should disable Edit Filesystem ACL for exported pool shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: 'Edit Filesystem ACL' })).toBe(true);
    });
  });

  describe('with locked shares', () => {
    const createLockedComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', [{
            ...smbShares[0],
            locked: true,
          }] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
          mockCall('sharing.smb.delete', null),
          mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
          mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
        ]),
      ],
    });

    beforeEach(async () => {
      spectator = createLockedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('should disable toggle when share is locked', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(true);
    });

    it('should disable Edit Share ACL for locked shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: 'Edit Share ACL' })).toBe(true);
    });

    it('should disable Edit Filesystem ACL for locked shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: 'Edit Filesystem ACL' })).toBe(true);
    });
  });

  describe('with a share that has no description', () => {
    const createNoCommentComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', [{
            ...smbShares[0],
            comment: '',
          }] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
          mockCall('sharing.smb.delete', null),
          mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
          mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
        ]),
      ],
    });

    beforeEach(async () => {
      spectator = createNoCommentComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('renders an em-dash placeholder in the Description cell', async () => {
      expect(await table.getAllRowTexts()).toEqual([
        ['smb123', '/mnt/APPS/smb1', '—', '', 'Yes'],
      ]);
    });
  });

  describe('with tiering enabled', () => {
    const createTieringComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', smbShares),
        ]),
        mockSharingTierService({ enabled: true }),
      ],
    });

    beforeEach(async () => {
      spectator = createTieringComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('gives Storage Tier a width and raises the floor for its column', async () => {
      expect(await table.getHeaderTexts()).toEqual([
        'Name', 'Path', 'Description', 'Enabled', 'Audit Logging', 'Storage Tier',
      ]);
      expect(spectator.query<HTMLElement>('th[data-column="tier"]')!.style.width).toBe('140px');
      expect(spectator.query<HTMLElement>('table')!.style.minWidth).toBe('calc(110px * 6 + var(--tn-table-actions-width))');
    });
  });

  describe('with several shares', () => {
    const createSeveralSharesComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/APPS' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', ['share10', 'Beta', 'share2', 'alpha'].map((name, index) => ({
            ...smbShares[0],
            id: index + 1,
            name,
          })) as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
        ]),
        mockSharingTierService({ enabled: false }),
      ],
    });

    beforeEach(async () => {
      spectator = createSeveralSharesComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('sorts shares by name naturally and ignoring case, and shows the sort in the header', async () => {
      const names = (await table.getAllRowTexts()).map((row) => row[0]);
      expect(names).toEqual(['alpha', 'Beta', 'share2', 'share10']);
      expect(await table.getSortDirection('name')).toBe('ascending');
    });
  });
});
