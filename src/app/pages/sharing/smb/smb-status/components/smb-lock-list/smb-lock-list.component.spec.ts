import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnSelectHarness, TnTableHarness, TnTableTesting } from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { SmbLockInfo, SmbOpenInfo } from 'app/interfaces/smb-status.interface';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { SmbLockListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-lock-list/smb-lock-list.component';
import { SmbOpenFilesComponent } from 'app/pages/sharing/smb/smb-status/components/smb-open-files/smb-open-files.component';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

describe('SmbLockListComponent', () => {
  let spectator: Spectator<SmbLockListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const locks = [
    {
      service_path: '/mnt/APPS/turtles',
      filename: '.',
      fileid: { devid: 70, inode: 3, extid: 0 },
      num_pending_deletes: 0,
      opens: {
        '2102401/69': {
          server_id: {
            pid: '2102401', task_id: '0', vnn: '4294967295', unique_id: '4458796888113407749',
          },
          uid: 3004,
          username: 'michelangelo',
          opened_at: '2023-10-26T12:17:27.190608+02:00',
        } as SmbOpenInfo,
        '2102401/70': {
          server_id: {
            pid: '2102401', task_id: '0', vnn: '4294967295', unique_id: '4458796888113407749',
          },
          uid: 3005,
          username: 'donatello',
          opened_at: '2023-10-26T12:18:27.190608+02:00',
        } as SmbOpenInfo,
        '2102401/71': {
          server_id: {
            pid: '2102401', task_id: '0', vnn: '4294967295', unique_id: '4458796888113407749',
          },
          uid: 3006,
          username: 'raphael',
          opened_at: '2023-10-26T10:10:10.190608+02:00',
        } as SmbOpenInfo,
        '2102401/72': {
          server_id: {
            pid: '2102401', task_id: '0', vnn: '4294967295', unique_id: '4458796888113407749',
          },
          uid: 3007,
          username: 'leonardo',
          opened_at: '2023-10-26T10:10:10.190608+02:00',
        } as SmbOpenInfo,
      },
    },
  ] as SmbLockInfo[];

  const createComponent = createComponentFactory({
    component: SmbLockListComponent,
    imports: [
      BasicSearchComponent,
    ],
    providers: [
      mockApi([
        mockCall('smb.status', locks as unknown as Record<string, unknown>[]),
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

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual([
      'Path',
      'Filename',
      'File ID',
      'Open Files',
      'Num Pending Deletes',
    ]);
    expect(await table.getAllRowTexts()).toEqual([
      [
        '/mnt/APPS/turtles',
        '.',
        '70:3:0',
        '4 open files',
        '0',
      ],
    ]);
  });

  it('sorts File ID by each numeric part, not by the joined text', async () => {
    spectator.inject(MockApiService).mockCall('smb.status', [
      { ...locks[0], filename: 'a', fileid: { devid: 70, inode: 30, extid: 0 } },
      { ...locks[0], filename: 'b', fileid: { devid: 70, inode: 3, extid: 0 } },
      { ...locks[0], filename: 'c', fileid: { devid: 9, inode: 1, extid: 0 } },
    ] as unknown as Record<string, unknown>[]);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);

    await table.clickSortHeader('fileid');

    // Sorting the rendered "70:3:0" text puts 70 before 9, and 70:30 before 70:3.
    expect((await table.getAllRowTexts()).map((row) => row[2])).toEqual(['9:1:0', '70:3:0', '70:30:0']);
  });

  it('shows each lock as a card whose Details hold the folded field and its open files', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('.');
    expect(await table.getCardPrimaryFieldColumns(0)).toEqual(['service_path', 'opens', 'num_pending_deletes']);
    expect(spectator.query(SmbOpenFilesComponent)).not.toExist();

    await table.toggleCardDetail(0);

    expect(await table.getCardFieldValue(0, 'fileid')).toBe('70:3:0');
    expect(spectator.query(SmbOpenFilesComponent)!.lock()).toEqual(locks[0]);
  });

  it('titles a card by its filename when the picker hid the Filename column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Filename');
    expect(await table.getHeaderTexts()).not.toContain('Filename');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('.');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Filename');
  });

  it('reloads its rows when SMB Status asks it to', () => {
    jest.spyOn(spectator.component.dataProvider, 'load');
    spectator.component.loadData();
    expect(spectator.component.dataProvider.load).toHaveBeenCalled();
  });
});
