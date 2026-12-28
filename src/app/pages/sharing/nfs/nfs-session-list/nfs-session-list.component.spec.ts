import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnButtonToggleHarness, TnSelectHarness, TnTableHarness, TnTableTesting } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { Nfs3Session, Nfs4Session } from 'app/interfaces/nfs-share.interface';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { NfsSessionListComponent } from './nfs-session-list.component';

describe('NfsSessionListComponent', () => {
  let spectator: Spectator<NfsSessionListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const nfs3Sessions = [{ ip: '10.238.238.162', export: '10.238.238.162:/mnt/tank/nfs' }] as Nfs3Session[];

  const nfs4Sessions = [
    {
      id: 4,
      info: {
        clientid: 6273260596088110000,
        address: '192.168.40.247:790',
        status: 'confirmed',
        name: 'Linux NFSv4.2 debian12-hv',
        'seconds from last renew': 45,
        'minor version': 2,
        'Implementation domain': 'kernel.org',
        'Implementation name': 'Linux 6.1.0-12-amd64 #1 SMP PREEMPT_DYNAMIC Debian 6.1.52-1 (2023-09-07) x86_64',
        'Implementation time': [
          0,
          0,
        ],
        'callback state': 'UP',
        'callback address': '192.168.40.247:0',
      },
      states: [],
    },
  ] as Nfs4Session[];

  const createComponent = createComponentFactory({
    component: NfsSessionListComponent,
    imports: [
      MockComponent(PageHeaderComponent),
    ],
    providers: [
      mockApi([
        mockQuery('nfs.get_nfs3_clients', nfs3Sessions),
        mockQuery('nfs.get_nfs4_clients', nfs4Sessions as unknown as WebUiQueryEntity<'nfs.get_nfs4_clients'>[]),
      ]),
      provideMockStore({
        selectors: [
          {
            selector: selectPreferences,
            value: {},
          },
        ],
      }),
    ],
  });

  let restoreResizeObserver: () => void;

  beforeEach(() => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
  });

  afterEach(() => restoreResizeObserver());

  describe('NFS 3', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      table = await loader.getHarness(TnTableHarness);
    });

    it('should show NFS 3 table rows', async () => {
      expect(await table.getHeaderTexts()).toEqual(['IP', 'Export']);
      expect(await table.getAllRowTexts()).toEqual([
        ['10.238.238.162', '10.238.238.162:/mnt/tank/nfs'],
      ]);
    });

    it('shows each NFS 3 session as a card in a narrow container', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('10.238.238.162');
      expect(await table.getCardFieldValue(0, 'export')).toBe('10.238.238.162:/mnt/tank/nfs');
    });

    it('titles a card by its IP when the picker hid the IP column', async () => {
      const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
      await picker.open();
      await picker.selectOption('IP');
      expect(await table.getHeaderTexts()).not.toContain('IP');

      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('10.238.238.162');

      TnTableTesting.emitContainerWidth(1200);
      spectator.detectChanges();
      expect(await table.getHeaderTexts()).not.toContain('IP');
    });
  });

  describe('with no client mounted', () => {
    beforeEach(async () => {
      spectator = createComponent();
      const api = spectator.inject(MockApiService);
      api.mockQuery('nfs.get_nfs3_clients', []);
      api.mockQuery('nfs.get_nfs4_clients', []);
      spectator = createComponent();
      await spectator.fixture.whenStable();
      spectator.detectChanges();
    });

    it('shows the empty state in place of the table', () => {
      expect(spectator.query('tn-empty')).toExist();
      expect(spectator.query('tn-table')).not.toExist();
    });
  });

  describe('NFS 4', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      // Switch versions through the toggle so the [ngModel] wiring is exercised.
      const nfs4Toggle = await loader.getHarness(TnButtonToggleHarness.with({ label: 'NFS 4' }));
      await nfs4Toggle.check();
      spectator.detectChanges();
      table = await loader.getHarness(TnTableHarness);
    });

    it('shows NFS 4 table once is switched', async () => {
      expect(await table.getHeaderTexts()).toEqual([
        'Name',
        'Client ID',
        'Address',
        'Status',
        'Seconds From Last Renew',
      ]);
      expect(await table.getAllRowTexts()).toEqual([
        [
          'Linux NFSv4.2 debian12-hv',
          '6273260596088110000',
          '192.168.40.247:790',
          'Confirmed',
          '45',
        ],
      ]);
    });

    it('shows each NFS 4 session as a card in a narrow container', async () => {
      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();

      expect(await table.getCardCount()).toBe(1);
      expect(await table.getCardTitle(0)).toBe('Linux NFSv4.2 debian12-hv');
      expect(await table.getCardFieldValue(0, 'status')).toBe('Confirmed');
    });

    it('titles a card by its name when the picker hid the Name column', async () => {
      const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
      await picker.open();
      await picker.selectOption('Name');
      expect(await table.getHeaderTexts()).not.toContain('Name');

      TnTableTesting.emitContainerWidth(320);
      spectator.detectChanges();
      expect(await table.getCardTitle(0)).toBe('Linux NFSv4.2 debian12-hv');

      TnTableTesting.emitContainerWidth(1200);
      spectator.detectChanges();
      expect(await table.getHeaderTexts()).not.toContain('Name');
    });
  });
});
