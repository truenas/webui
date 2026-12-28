import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnDialog, TnMenuHarness, TnSlideToggleHarness, TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { Subject, of } from 'rxjs';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NfsSecurityProvider } from 'app/enums/nfs-security-provider.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { NfsShare } from 'app/interfaces/nfs-share.interface';
import { Service } from 'app/interfaces/service.interface';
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
import { NfsCardComponent } from 'app/pages/sharing/components/shares-dashboard/nfs-card/nfs-card.component';
import {
  ServiceActionsMenuService,
} from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-actions-menu.service';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { NfsFormComponent } from 'app/pages/sharing/nfs/nfs-form/nfs-form.component';
import { selectServices } from 'app/store/services/services.selectors';

describe('NfsCardComponent', () => {
  let spectator: Spectator<NfsCardComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const nfsShares = [
    {
      id: 10,
      path: '/mnt/x',
      aliases: [] as string[],
      comment: 'sweet',
      hosts: [] as string[],
      ro: false,
      maproot_user: '',
      maproot_group: '',
      mapall_user: '',
      mapall_group: '',
      security: [] as NfsSecurityProvider[],
      enabled: true,
      networks: [] as string[],
      locked: false,
    },
  ] as NfsShare[];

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
            service: ServiceName.Nfs,
            state: ServiceStatus.Stopped,
            enable: false,
          } as Service],
        },
      ],
    }),
  ];

  const createComponent = createComponentFactory({
    component: NfsCardComponent,
    imports: commonImports,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.nfs.path_compatibility_checks', {}),
        mockQuery('pool.query', [{ path: '/mnt/x' }] as WebUiQueryEntity<'pool.query'>[]),
        mockQuery('sharing.nfs.query', nfsShares as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
        mockCall('sharing.nfs.delete', null),
        mockCall('sharing.nfs.update', { id: 10 } as WebUiQueryEntity<'sharing.nfs.query'>),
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
    });

    afterEach(() => restoreResizeObserver());

    it('should show table rows', async () => {
      expect(await table.getHeaderTexts()).toEqual(['Path', 'Description', 'Enabled']);
      expect(await table.getAllRowTexts()).toEqual([
        ['/mnt/x', 'sweet', ''],
      ]);
    });

    it('opens the NFS form when the projected Add button is clicked', async () => {
      const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
      await addButton.click();

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(NfsFormComponent, {
        title: 'Add NFS Share',
        inputs: { nfsShareData: { existingNfsShare: undefined } },
      });
    });

    it('toggles the NFS service when the projected header toggle is changed', async () => {
      const toggleState = jest.spyOn(spectator.inject(ServiceActionsMenuService), 'toggleServiceState')
        .mockImplementation(() => {});
      const toggle = await loader.getHarness(
        TnSlideToggleHarness.with({ ancestor: '.tn-card__header-right' }),
      );
      await toggle.toggle();

      expect(toggleState).toHaveBeenCalledWith(expect.objectContaining({ service: ServiceName.Nfs }));
    });

    it('shows form to edit an existing NFS Share when Edit button is pressed', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: /^Edit$/ });

      expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(NfsFormComponent, {
        title: 'Edit NFS Share',
        inputs: { nfsShareData: { existingNfsShare: expect.objectContaining(nfsShares[0]) } },
      });
    });

    it('shows confirmation to delete NFS Share when Delete button is pressed', async () => {
      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });

      expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalled();
    });

    it('updates NFS Enabled status once toggle is updated', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

      expect(await toggle.isChecked()).toBe(true);

      await toggle.uncheck();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.nfs.update',
        [10, { enabled: false }, { force_path_conflicts: false }],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('NFS share «/mnt/x» disabled');
    });

    it('should not disable toggle when share is on an active pool', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(false);
    });

    it('shows each share as a card in a narrow container', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('/mnt/x');
      expect(await table.getCardFieldValue(0, 'comment')).toBe('sweet');

      const menu = await openRowMenu();
      await menu.clickItem({ label: 'Delete' });
      expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalled();
    });

    it('turns a share off from its card\'s ⋮ menu, since a card has no Enabled switch', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await loader.getAllHarnesses(TnSlideToggleHarness.with({ ancestor: 'tn-table' }))).toHaveLength(0);

      const menu = await openRowMenu();
      expect(await menu.getItemLabels()).toEqual(['Edit', 'Disable', 'Delete']);
      await menu.clickItem({ label: 'Disable' });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.nfs.update',
        [10, { enabled: false }, { force_path_conflicts: false }],
      );
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('NFS share «/mnt/x» disabled');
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
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: NfsCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/x' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...nfsShares[0],
            path: '/mnt/exported/data',
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', { id: 10 } as WebUiQueryEntity<'sharing.nfs.query'>),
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
  });

  describe('with locked shares', () => {
    const createLockedComponent = createComponentFactory({
      component: NfsCardComponent,
      imports: commonImports,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.nfs.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/x' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.nfs.query', [{
            ...nfsShares[0],
            locked: true,
          }] as unknown as WebUiQueryEntity<'sharing.nfs.query'>[]),
          mockCall('sharing.nfs.delete', null),
          mockCall('sharing.nfs.update', { id: 10 } as WebUiQueryEntity<'sharing.nfs.query'>),
        ]),
      ],
    });

    let restoreResizeObserver: () => void;

    beforeEach(async () => {
      restoreResizeObserver = TnTableTesting.installResizeObserver();
      spectator = createLockedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    afterEach(() => restoreResizeObserver());

    it('should disable toggle when share is locked', async () => {
      const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
      expect(await toggle.isDisabled()).toBe(true);
    });

    it('disables Disable in a card\'s ⋮ menu and says why', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: 'Disable' })).toBe(true);
      expect(await menu.getItemTooltip({ label: 'Disable' })).toBe('Dataset is locked');
    });
  });
});
