import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatMenuHarness } from '@angular/material/menu/testing';
import { MatSlideToggleHarness } from '@angular/material/slide-toggle/testing';
import { Router } from '@angular/router';
import { Spectator, createComponentFactory, mockProvider } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { MockComponents } from 'ng-mocks';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CollectionChangeType } from 'app/enums/api.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { Pool } from 'app/interfaces/pool.interface';
import { Service } from 'app/interfaces/service.interface';
import { SmbConfig } from 'app/interfaces/smb-config.interface';
import { SmbShare, SmbSharesec } from 'app/interfaces/smb-share.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { IxTableHarness } from 'app/modules/ix-table/components/ix-table/ix-table.harness';
import {
  IxTableColumnsSelectorComponent,
} from 'app/modules/ix-table/components/ix-table-columns-selector/ix-table-columns-selector.component';
import { FakeProgressBarComponent } from 'app/modules/loader/components/fake-progress-bar/fake-progress-bar.component';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { SmbListComponent } from 'app/pages/sharing/smb/smb-list/smb-list.component';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectServices } from 'app/store/services/services.selectors';

const shares: Partial<SmbShare>[] = [
  {
    id: 1,
    enabled: true,
    name: 'some-name',
    comment: 'comment',
    path: '/some-path',
    audit: {
      enable: true,
    },
  },
];

const slideInRef: SlideInRef<SmbShare | undefined, unknown> = {
  close: jest.fn(),
  requireConfirmationWhen: jest.fn(),
  getData: jest.fn((): undefined => undefined),
};

const commonImports = [
  BasicSearchComponent,
  IxTableColumnsSelectorComponent,
  FakeProgressBarComponent,
];

const commonDeclarations = [
  MockComponents(
    ServiceStateButtonComponent,
  ),
];

const commonProviders = [
  mockProvider(EmptyService),
  mockAuth(),
  mockProvider(SlideInRef, slideInRef),
  mockProvider(DialogService, {
    confirm: jest.fn(() => of(true)),
  }),
  mockProvider(SlideIn, {
    open: jest.fn(() => of(true)),
  }),
  provideMockStore({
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
      {
        selector: selectPreferences,
        value: {},
      },
    ],
  }),
];

describe('SmbListComponent', () => {
  let spectator: Spectator<SmbListComponent>;
  let loader: HarnessLoader;
  let table: IxTableHarness;

  const createComponent = createComponentFactory({
    component: SmbListComponent,
    imports: commonImports,
    declarations: commonDeclarations,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.smb.query', shares as SmbShare[]),
        mockCall('sharing.smb.delete'),
        mockCall('sharing.smb.update'),
        mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
        mockCall('pool.query', [{ path: '/mnt/pool' }] as Pool[]),
      ]),
      mockSharingTierService({ enabled: false }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(IxTableHarness);
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();

    // override the URL to what it would normally be so we can verify that
    // the list component supplies the router's value to the store.
    Object.defineProperty(router, 'url', {
      value: '/sharing/smb',
      writable: false,
    });
  });

  it('shows accurate page title', () => {
    const title = spectator.query('h3');
    expect(title).toHaveText('SMB');
  });

  it('opens exporter form when "Add" button is pressed', async () => {
    const addButton = await loader.getHarness(MatButtonHarness.with({ text: 'Add' }));
    await addButton.click();

    expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(SmbFormComponent);
  });

  it('opens smb edit form when "Edit" button is pressed', async () => {
    const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
    await menu.open();
    await menu.clickItem({ text: 'Edit' });

    expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(SmbFormComponent, {
      data: { existingSmbShare: shares[0] },
    });
  });

  it('opens smb edit share ACL form when "Edit Share ACL" button is pressed', async () => {
    const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
    await menu.open();
    await menu.clickItem({ text: 'Edit Share ACL' });

    expect(spectator.inject(SlideIn).open).toHaveBeenCalledWith(SmbAclComponent, {
      data: 'acl_share_name',
    });
  });

  it('redirects to edit ACL page when "Edit Filesystem ACL" button is pressed', async () => {
    const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
    await menu.open();
    await menu.clickItem({ text: 'Edit Filesystem ACL' });

    expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(
      ['/', 'datasets', 'acl', 'edit'],
      { queryParams: { path: '/some-path', returnUrl: '/sharing/smb' } },
    );
  });

  it('opens delete dialog when "Delete" button is pressed', async () => {
    const [menu] = await loader.getAllHarnesses(MatMenuHarness.with({ selector: '[mat-icon-button]' }));
    await menu.open();
    await menu.clickItem({ text: 'Delete' });

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.smb.delete', [1]);
  });

  it('updates SMB Enabled status once mat-toggle is updated', async () => {
    const toggle = await table.getHarnessInCell(MatSlideToggleHarness, 1, 3);

    expect(await toggle.isChecked()).toBe(true);

    await toggle.uncheck();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'sharing.smb.update',
      [1, { enabled: false }],
    );
  });

  it('should show table rows', async () => {
    const expectedRows = [
      ['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', ''],
      ['some-name', '/some-path', 'comment', '', 'Yes', ''],
    ];

    const cells = await table.getCellTexts();
    expect(cells).toEqual(expectedRows);
  });

  it('shows a TrueSearch column with the live indexing state of each share', async () => {
    spectator.inject(MockApiService).emitSubscribeEvent({
      id: 1,
      msg: CollectionChangeType.Added,
      collection: 'truesearch.status',
      fields: {
        running: true,
        datasets: [{
          dataset: 'pool/some',
          path: '/some-path',
          state: TruesearchState.Indexing,
          progress: {
            type: TruesearchPassType.Build, entries: 42, total: 100, percent: 42,
          },
          last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getCellTexts()).toEqual([
      ['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', 'TrueSearch', ''],
      ['some-name', '/some-path', 'comment', '', 'Yes', 'Indexing 42%', ''],
    ]);
  });

  it('keeps the TrueSearch column out of the columns the user picks from', () => {
    spectator.inject(MockApiService).emitSubscribeEvent({
      id: 1,
      msg: CollectionChangeType.Added,
      collection: 'truesearch.status',
      fields: {
        running: true,
        datasets: [{
          dataset: 'pool/some',
          path: '/some-path',
          state: TruesearchState.Indexing,
          progress: {
            type: TruesearchPassType.Build, entries: 42, total: 100, percent: 42,
          },
          last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    const picker = spectator.query(IxTableColumnsSelectorComponent)!;
    expect(picker.columns().map((column) => column.title)).not.toContain('TrueSearch');
  });

  it('leaves the TrueSearch column out when no index covers a listed share', async () => {
    spectator.inject(MockApiService).emitSubscribeEvent({
      id: 1,
      msg: CollectionChangeType.Added,
      collection: 'truesearch.status',
      fields: {
        running: true,
        datasets: [{
          dataset: 'pool/other', path: '/other-path', state: TruesearchState.Ready, progress: null, last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).toEqual(['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', '']);
  });

  it('leaves the TrueSearch column out while Spotlight is off, though the status still lists the dataset', async () => {
    const api = spectator.inject(MockApiService);
    api.mockCall('smb.config', { search_protocols: [] as string[] } as SmbConfig);
    api.emitSubscribeEvent({
      id: 1,
      msg: CollectionChangeType.Added,
      collection: 'truesearch.status',
      fields: {
        running: false,
        datasets: [{
          dataset: 'pool/some', path: '/some-path', state: TruesearchState.Stopped, progress: null, last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).toEqual(['Name', 'Path', 'Description', 'Enabled', 'Audit Logging', '']);
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: SmbListComponent,
      imports: commonImports,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.query', [{
            ...shares[0],
            path: '/mnt/exported/data',
          }] as SmbShare[]),
          mockCall('sharing.smb.delete'),
          mockCall('sharing.smb.update'),
          mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
          mockCall('pool.query', [{ path: '/mnt/pool' }] as Pool[]),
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
      component: SmbListComponent,
      imports: commonImports,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.query', [{
            ...shares[0],
            locked: true,
            path: '/mnt/pool/data',
          }] as SmbShare[]),
          mockCall('sharing.smb.delete'),
          mockCall('sharing.smb.update'),
          mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
          mockCall('pool.query', [{ path: '/mnt/pool' }] as Pool[]),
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
});
