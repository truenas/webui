import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import {
  Spectator, byText, createComponentFactory, mockProvider,
} from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnIconButtonHarness, TnMenuHarness, TnMenuTesting, TnSelectHarness, TnSlideToggleHarness,
  TnTableHarness, TnTableTesting,
} from '@truenas/ui-components';
import { MockComponents } from 'ng-mocks';
import { Subject, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { TruesearchPassType, TruesearchState } from 'app/enums/truesearch.enum';
import { Service } from 'app/interfaces/service.interface';
import { SmbConfig } from 'app/interfaces/smb-config.interface';
import { SmbShare, SmbSharesec } from 'app/interfaces/smb-share.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { EmptyService } from 'app/modules/empty/empty.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceStateButtonComponent } from 'app/pages/sharing/components/shares-dashboard/service-state-button/service-state-button.component';
import { mockSharingTierService } from 'app/pages/sharing/components/testing/mock-sharing-tier.utils';
import { SmbAclComponent } from 'app/pages/sharing/smb/smb-acl/smb-acl.component';
import { SmbFormComponent } from 'app/pages/sharing/smb/smb-form/smb-form.component';
import { SmbListComponent } from 'app/pages/sharing/smb/smb-list/smb-list.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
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

const commonDeclarations = [
  MockComponents(
    ServiceStateButtonComponent,
  ),
];

const commonProviders = [
  mockProvider(EmptyService),
  mockAuth(),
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
  let table: TnTableHarness;

  const createComponent = createComponentFactory({
    component: SmbListComponent,
    declarations: commonDeclarations,
    providers: [
      ...commonProviders,
      mockApi([
        mockCall('sharing.smb.path_compatibility_checks', {}),
        mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
        mockQuery('sharing.smb.query', shares as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
        mockCall('sharing.smb.delete', null),
        mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
        mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
      ]),
      mockSharingTierService({ enabled: false }),
    ],
  });

  async function openRowMenu(): Promise<TnMenuHarness> {
    const trigger = await loader.getHarness(TnIconButtonHarness.with({ name: 'dots-vertical' }));
    await trigger.click();
    return TnMenuTesting.rootLoader(spectator.fixture).getHarness(TnMenuHarness);
  }

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockImplementation();

    // override the URL to what it would normally be so we can verify that
    // the list component supplies the router's value to the store.
    Object.defineProperty(router, 'url', {
      value: '/sharing/smb',
      writable: false,
    });
  });

  afterEach(() => restoreResizeObserver());

  it('shows the SMB service state and Add in the page header', () => {
    const header = spectator.query('ix-page-header')!;
    expect(header.querySelector('ix-service-state-button')).not.toBeNull();
    expect(header).toContainText('Add');
  });

  it('opens the form in a side panel when "Add" is pressed', async () => {
    const addButton = await loader.getHarness(TnButtonHarness.with({ label: 'Add' }));
    await addButton.click();

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbFormComponent, {
      title: 'Add SMB Share',
      inputs: { smbShareData: { existingSmbShare: undefined } },
    });
  });

  it('opens the form with the row data when "Edit" is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit' });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbFormComponent, {
      title: 'Edit SMB Share',
      inputs: { smbShareData: { existingSmbShare: shares[0] } },
    });
  });

  it('opens the ACL form with the resolved share name when "Edit Share ACL" is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit Share ACL' });

    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbAclComponent, {
      title: 'Share ACL for acl_share_name',
      inputs: { shareName: 'acl_share_name' },
    });
  });

  it('redirects to edit ACL page when "Edit Filesystem ACL" button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit Filesystem ACL' });

    expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(
      ['/', 'datasets', 'acl', 'edit'],
      { queryParams: { path: '/some-path', returnUrl: '/sharing/smb' } },
    );
  });

  it('opens delete dialog when "Delete" button is pressed', async () => {
    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Delete' });

    expect(spectator.inject(DialogService).confirmDelete).toHaveBeenCalledWith({
      title: expect.any(String),
      message: expect.any(String),
      buttonText: expect.any(String),
      call: expect.any(Function),
    });
  });

  it('updates SMB Enabled status once the toggle is updated', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));

    expect(await toggle.isChecked()).toBe(true);

    await toggle.uncheck();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
      'sharing.smb.update',
      [1, { enabled: false }, { force_path_conflicts: false }],
    );
  });

  it('keeps the toggle disabled while saving and reverts it when the update fails', async () => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ ancestor: 'tn-table' }));
    expect(await toggle.isChecked()).toBe(true);
    // The failure arrives after the flip has been applied, as a real API error would.
    const update$ = new Subject<SmbShare>();
    jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(update$ as never);

    await toggle.uncheck();
    expect(await toggle.isChecked()).toBe(false);
    expect(await toggle.isDisabled()).toBe(true);
    update$.error(new Error('nope'));

    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    expect(await toggle.isChecked()).toBe(true);
    expect(await toggle.isDisabled()).toBe(false);
  });

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Path', 'Description', 'Enabled', 'Audit Logging',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      ['some-name', '/some-path', 'comment', '', 'Yes'],
    ]);
  });

  it('shows a TrueSearch column with the live indexing state of each share', async () => {
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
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

    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Path', 'Description', 'Enabled', 'Audit Logging', 'TrueSearch',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      ['some-name', '/some-path', 'comment', '', 'Yes', 'Indexing 42%'],
    ]);
  });

  it('shows the TrueSearch state among the first fields of a share card', async () => {
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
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
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardPrimaryFieldColumns(0)).toContain('truesearch');
    expect(await table.getCardFieldValue(0, 'truesearch')).toBe('Indexing 42%');
  });

  it('leaves the TrueSearch column out when no index covers a listed share', async () => {
    spectator.inject(MockApiService).emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        datasets: [{
          dataset: 'pool/other',
          path: '/other-path',
          state: TruesearchState.Ready,
          progress: null,
          last_pass: null,
        }],
      } as TruesearchStatus,
    });
    spectator.detectChanges();

    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Path', 'Description', 'Enabled', 'Audit Logging',
    ]);
  });

  it('leaves the TrueSearch column out while Spotlight is off, though the status still lists the dataset', async () => {
    const api = spectator.inject(MockApiService);
    api.mockCall('smb.config', { search_protocols: [] as string[] } as SmbConfig);
    api.emitEvent('truesearch.status', {
      msg: 'added',
      collection: 'truesearch.status',
      fields: {
        running: false,
        datasets: [{
          dataset: 'pool/some',
          path: '/some-path',
          state: TruesearchState.Stopped,
          progress: null,
          last_pass: null,
        }],
      } as TruesearchStatus,
    });
    await spectator.fixture.whenStable();

    expect(await table.getHeaderTexts()).toEqual([
      'Name', 'Path', 'Description', 'Enabled', 'Audit Logging',
    ]);
  });

  it('shows the list sorted by name by default', async () => {
    expect(await table.getSortDirection('name')).toBe('ascending');
  });

  it('shows each share as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('some-name');
    expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['path', 'comment', 'audit']);
    expect(await table.getCardFieldValue(0, 'path')).toBe('/some-path');

    const menu = await openRowMenu();
    await menu.clickItem({ label: 'Edit' });
    expect(spectator.inject(FormSidePanelService).open).toHaveBeenCalledWith(SmbFormComponent, {
      title: 'Edit SMB Share',
      inputs: { smbShareData: { existingSmbShare: shares[0] } },
    });
  });

  it('titles a card by its name, with its badge, when the picker hid the Name column', async () => {
    spectator.inject(MockApiService).mockQuery('sharing.smb.query', [
      { ...shares[0], enabled: false },
    ] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Name');
    expect(await table.getHeaderTexts()).not.toContain('Name');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('some-nameDisabled');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Name');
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
      [1, { enabled: false }, { force_path_conflicts: false }],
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

  it('moves the SMB Sessions link from the card header to the sort bar in a narrow container', () => {
    expect(spectator.query(byText('SMB Sessions', { selector: 'a' }))!.closest('.sort-bar-link')).toBeNull();

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(spectator.queryAll(byText('SMB Sessions', { selector: 'a' }))).toHaveLength(1);
    expect(spectator.query(byText('SMB Sessions', { selector: 'a' }))!.closest('.sort-bar-link')).not.toBeNull();
  });

  describe('with exported pool shares', () => {
    const createExportedComponent = createComponentFactory({
      component: SmbListComponent,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', [{
            ...shares[0],
            path: '/mnt/exported/data',
          }] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
          mockCall('sharing.smb.delete', null),
          mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
          mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
        ]),
        mockSharingTierService({ enabled: false }),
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
      expect(await menu.isItemDisabled({ label: /Edit Share ACL/ })).toBe(true);
    });

    it('should disable Edit Filesystem ACL for exported pool shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: /Edit Filesystem ACL/ })).toBe(true);
    });
  });

  describe('with locked shares', () => {
    const createLockedComponent = createComponentFactory({
      component: SmbListComponent,
      declarations: commonDeclarations,
      providers: [
        ...commonProviders,
        mockApi([
          mockCall('sharing.smb.path_compatibility_checks', {}),
          mockQuery('pool.query', [{ path: '/mnt/pool' }] as WebUiQueryEntity<'pool.query'>[]),
          mockQuery('sharing.smb.query', [{
            ...shares[0],
            locked: true,
            path: '/mnt/pool/data',
          }] as unknown as WebUiQueryEntity<'sharing.smb.query'>[]),
          mockCall('sharing.smb.delete', null),
          mockCall('sharing.smb.update', { id: 1 } as WebUiQueryEntity<'sharing.smb.query'>),
          mockCall('sharing.smb.getacl', { share_name: 'acl_share_name' } as SmbSharesec),
        ]),
        mockSharingTierService({ enabled: false }),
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
      expect(await menu.isItemDisabled({ label: /Edit Share ACL/ })).toBe(true);
    });

    it('should disable Edit Filesystem ACL for locked shares', async () => {
      const menu = await openRowMenu();
      expect(await menu.isItemDisabled({ label: /Edit Filesystem ACL/ })).toBe(true);
    });
  });
});
