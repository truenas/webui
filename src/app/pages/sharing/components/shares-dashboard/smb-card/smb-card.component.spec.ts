import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatDialog } from '@angular/material/dialog';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { Router } from '@angular/router';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnIconHarness } from '@truenas/ui-components';
import { MockComponents } from 'ng-mocks';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CollectionChangeType } from 'app/enums/api.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { Pool } from 'app/interfaces/pool.interface';
import { Service } from 'app/interfaces/service.interface';
import { SmbSharePurpose, SmbShare, SmbSharesec } from 'app/interfaces/smb-share.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxTableHarness } from 'app/modules/ix-table/components/ix-table/ix-table.harness';
import {
  IxTablePagerShowMoreComponent,
} from 'app/modules/ix-table/components/ix-table-pager-show-more/ix-table-pager-show-more.component';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceExtraActionsComponent } from 'app/pages/sharing/components/shares-dashboard/service-extra-actions/service-extra-actions.component';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { SmbCardComponent } from 'app/pages/sharing/components/shares-dashboard/smb-card/smb-card.component';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { selectServices } from 'app/store/services/services.selectors';

describe('SmbCardComponent', () => {
  let spectator: Spectator<SmbCardComponent>;
  let loader: HarnessLoader;
  let table: IxTableHarness;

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
  ] as SmbShare[];

  const slideInRef: SlideInRef<SmbShare | undefined, unknown> = {
    close: jest.fn(),
    requireConfirmationWhen: jest.fn(),
    getData: jest.fn((): undefined => undefined),
  };

  const commonImports = [IxTablePagerShowMoreComponent];

  const commonDeclarations = [
    MockComponents(
      ServiceStateButtonComponent,
      ServiceExtraActionsComponent,
    ),
  ];

  const commonProviders = [
    mockAuth(),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
    }),
    mockProvider(SlideInRef, slideInRef),
    mockProvider(MatDialog, {
      open: jest.fn(() => ({
        afterClosed: () => of(true),
      })),
    }),
    mockProvider(SlideIn, {
      open: jest.fn(() => of(true)),
    }),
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
    declarations: commonDeclarations,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.smb.query', smbShares),
        mockCall('sharing.smb.delete'),
        mockCall('sharing.smb.update'),
        mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
        mockCall('pool.query', [{ path: '/mnt/APPS' }] as Pool[]),
      ]),
      mockSharingTierService({ enabled: false }),
    ],
  });

  describe('with active pool shares', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(IxTableHarness);

      const router = spectator.inject(Router);
      Object.defineProperty(router, 'url', {
        value: '/sharing',
        writable: false,
      });
    });

    it('should show table rows', async () => {
      const expectedRows = [
        ['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', ''],
        ['smb123', '/mnt/APPS/smb1', 'pool', '', 'Yes', ''],
      ];

      const cells = await table.getCellTexts();
      expect(cells).toEqual(expectedRows);
    });

    it('shows the TrueSearch indexing state beside the share name without adding a column', async () => {
      spectator.inject(MockApiService).emitSubscribeEvent({
        id: 1,
        msg: CollectionChangeType.Added,
        collection: 'truesearch.status',
        fields: {
          running: true,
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
      expect(await table.getHeaderTexts()).toEqual(['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', '']);
    });

    it('shows form to edit an existing SMB Share when Edit button is pressed', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();
      await menu.clickItem({ text: 'Edit' });

      expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(SmbFormComponent, {
        data: { existingSmbShare: expect.objectContaining(smbShares[0]) },
      });
    });

    it('shows confirmation to delete SMB Share when Delete button is pressed', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();
      await menu.clickItem({ text: 'Delete' });

      expect(spectator.inject(DialogService).confirm).toHaveBeenCalled();
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.smb.delete', [3]);
    });

    it('updates SMB Enabled status once mat-toggle is updated', async () => {
      const toggle = await table.getHarnessInCell(MatSlideToggleHarness, 1, 3);

      expect(await toggle.isChecked()).toBe(true);

      await toggle.uncheck();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.smb.update',
        [3, { enabled: false }],
      );
    });

    it('handles edit Share ACL', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();
      await menu.clickItem({ text: 'Edit Share ACL' });

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'sharing.smb.getacl',
        [{ share_name: 'homes' }],
      );

      expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(SmbAclComponent, { data: 'test' });
    });

    it('handles edit Filesystem ACL', async () => {
      const router = spectator.inject(Router);
      jest.spyOn(router, 'navigate').mockImplementation();

      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();
      await menu.clickItem({ text: 'Edit Filesystem ACL' });

      expect(router.navigate).toHaveBeenCalledWith(
        ['/', 'datasets', 'acl', 'edit'],
        { queryParams: { path: '/mnt/APPS/smb1', returnUrl: '/sharing' } },
      );
    });

    it('should not disable toggle when share is on an active pool', async () => {
      const toggle = await table.getHarnessInCell(MatSlideToggleHarness, 1, 3);
      expect(await toggle.isDisabled()).toBe(false);
    });
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.query', [{
            ...smbShares[0],
            path: '/mnt/exported/data',
          }] as SmbShare[]),
          mockCall('sharing.smb.delete'),
          mockCall('sharing.smb.update'),
          mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
          mockCall('pool.query', [{ path: '/mnt/APPS' }] as Pool[]),
        ]),
      ],
    });

    beforeEach(async () => {
      spectator = createExportedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(IxTableHarness);
    });

    it('should disable toggle when share is on an exported pool', async () => {
      const toggle = await table.getHarnessInCell(MatSlideToggleHarness, 1, 3);
      expect(await toggle.isDisabled()).toBe(true);
    });

    it('should disable Edit Share ACL for exported pool shares', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();

      const items = await menu.getItems({ text: /Edit Share ACL/ });
      expect(items).toHaveLength(1);
      expect(await items[0].isDisabled()).toBe(true);
    });

    it('should disable Edit Filesystem ACL for exported pool shares', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();

      const items = await menu.getItems({ text: /Edit Filesystem ACL/ });
      expect(items).toHaveLength(1);
      expect(await items[0].isDisabled()).toBe(true);
    });
  });

  describe('with locked shares', () => {
    const createLockedComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.query', [{
            ...smbShares[0],
            locked: true,
          }] as SmbShare[]),
          mockCall('sharing.smb.delete'),
          mockCall('sharing.smb.update'),
          mockCall('sharing.smb.getacl', { share_name: 'test' } as SmbSharesec),
          mockCall('pool.query', [{ path: '/mnt/APPS' }] as Pool[]),
        ]),
      ],
    });

    beforeEach(async () => {
      spectator = createLockedComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(IxTableHarness);
    });

    it('should disable toggle when share is locked', async () => {
      const toggle = await table.getHarnessInCell(MatSlideToggleHarness, 1, 3);
      expect(await toggle.isDisabled()).toBe(true);
    });

    it('should disable Edit Share ACL for locked shares', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();

      const items = await menu.getItems({ text: /Edit Share ACL/ });
      expect(items).toHaveLength(1);
      expect(await items[0].isDisabled()).toBe(true);
    });

    it('should disable Edit Filesystem ACL for locked shares', async () => {
      const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
      await menu.open();

      const items = await menu.getItems({ text: /Edit Filesystem ACL/ });
      expect(items).toHaveLength(1);
      expect(await items[0].isDisabled()).toBe(true);
    });
  });

  describe('with several shares', () => {
    const createSeveralSharesComponent = createComponentFactory({
      component: SmbCardComponent,
      imports: commonImports,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('pool.query', [{ path: '/mnt/APPS' }] as Pool[]),
          mockCall('sharing.smb.query', ['share10', 'Beta', 'share2', 'alpha'].map((name, index) => ({
            ...smbShares[0],
            id: index + 1,
            name,
          }))),
        ]),
        mockSharingTierService({ enabled: false }),
      ],
    });

    beforeEach(async () => {
      spectator = createSeveralSharesComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(IxTableHarness);
    });

    it('sorts shares by name naturally and ignoring case, and shows the sort in the header', async () => {
      const names = (await table.getCellTexts()).slice(1).map((row) => row[0]);
      expect(names).toEqual(['alpha', 'Beta', 'share2', 'share10']);
      expect(spectator.query('thead th:first-child tn-icon.sort-icon')).toHaveAttribute('name', 'arrow-up');
    });
  });
});
