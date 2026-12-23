import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnSelectHarness, TnTableHarness, TnTableTesting } from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { SmbSession } from 'app/interfaces/smb-status.interface';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { SmbSessionListComponent } from './smb-session-list.component';

describe('SmbSessionListComponent', () => {
  let spectator: Spectator<SmbSessionListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const sessions = [
    {
      session_id: '3411433488',
      server_id: {
        pid: '1484266',
        task_id: '0',
        vnn: '4294967295',
        unique_id: '15357526038186397558',
      },
      uid: 3004,
      gid: 3004,
      username: 'admin',
      groupname: 'admin',
      remote_machine: '1.1.1.1',
      hostname: 'ipv4:1.1.1.1:65188',
      session_dialect: 'SMB3_11',
      encryption: {
        cipher: '-',
        degree: 'none',
      },
      signing: {
        cipher: 'AES-128-GMAC',
        degree: 'partial',
      },
    },
  ] as SmbSession[];

  const createComponent = createComponentFactory({
    component: SmbSessionListComponent,
    imports: [
      BasicSearchComponent,
    ],
    providers: [
      mockApi([mockCall('smb.status', sessions as unknown as Record<string, unknown>[])]),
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

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Session ID',
      'Hostname',
      'Remote machine',
      'Username',
      'Groupname',
      'UID',
      'GID',
      'Session dialect',
      'Encryption',
      'Signing',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      [
        '3411433488',
        'ipv4:1.1.1.1:65188',
        '1.1.1.1',
        'admin',
        'admin',
        '3004',
        '3004',
        'SMB3_11',
        '-',
        'AES-128-GMAC',
      ],
    ]);
  });

  it('shows each session as a card titled by its user in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('admin');
    expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['hostname', 'remote_machine', 'groupname']);

    await table.expandCardMoreFields(0);
    expect(await table.getCardFieldValue(0, 'session_id')).toBe('3411433488');
    expect(await table.getCardFieldValue(0, 'signing')).toBe('AES-128-GMAC');
  });

  it('titles a card by its username when the picker hid the Username column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Username');
    expect(await table.getHeaderTexts()).not.toContain('Username');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('admin');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Username');
  });

  it('sorts Signing by the cipher the cell shows, not by the object behind it', async () => {
    spectator.inject(MockApiService).mockCall('smb.status', [
      { ...sessions[0], session_id: 'a', signing: { cipher: 'AES-128-GMAC', degree: 'partial' } },
      { ...sessions[0], session_id: 'b', signing: { cipher: '-', degree: 'none' } },
    ] as unknown as Record<string, unknown>[]);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);

    await table.clickSortHeader('signing');

    // The raw value is `{ cipher, degree }`; sorting by it leaves the rows in whatever order
    // lodash makes of two objects. The column's `getValue` gives the cipher to sort by instead.
    expect((await table.getAllRowTexts()).map((row) => row[9])).toEqual(['-', 'AES-128-GMAC']);
  });

  it('reloads its rows when SMB Status asks it to', () => {
    jest.spyOn(spectator.component.dataProvider, 'load');
    spectator.component.loadData();
    expect(spectator.component.dataProvider.load).toHaveBeenCalled();
  });
});
