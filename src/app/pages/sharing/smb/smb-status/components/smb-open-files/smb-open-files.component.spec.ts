import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator, createComponentFactory } from '@ngneat/spectator/jest';
import { TnTableHarness, TnTablePagerHarness, TnTableTesting } from '@truenas/ui-components';
import { SmbLockInfo, SmbOpenInfo } from 'app/interfaces/smb-status.interface';
import { SmbOpenFilesComponent } from './smb-open-files.component';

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
];

describe('SmbOpenFilesComponent', () => {
  let spectator: Spectator<SmbOpenFilesComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const createComponent = createComponentFactory({
    component: SmbOpenFilesComponent,
    providers: [],
  });

  let restoreResizeObserver: () => void;

  beforeEach(async () => {
    restoreResizeObserver = TnTableTesting.installResizeObserver();
    spectator = createComponent({
      props: {
        lock: locks[0] as SmbLockInfo,
      },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    table = await loader.getHarness(TnTableHarness);
  });

  afterEach(() => restoreResizeObserver());

  it('should show table rows', async () => {
    expect(await table.getHeaderTexts()).toEqual(['Server', 'Username', 'Opened at']);
    expect(await table.getAllRowTexts()).toEqual([
      [
        '2102401:0:4294967295:4458796888113407749',
        'michelangelo (3004)',
        '2023-10-26T12:17:27.190608+02:00',
      ],
      [
        '2102401:0:4294967295:4458796888113407749',
        'donatello (3005)',
        '2023-10-26T12:18:27.190608+02:00',
      ],
      [
        '2102401:0:4294967295:4458796888113407749',
        'raphael (3006)',
        '2023-10-26T10:10:10.190608+02:00',
      ],
      [
        '2102401:0:4294967295:4458796888113407749',
        'leonardo (3007)',
        '2023-10-26T10:10:10.190608+02:00',
      ],
    ]);
  });

  it('shows each open file as a card titled by its user in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(4);
    expect(await table.getCardTitle(0)).toBe('michelangelo (3004)');
    expect(await table.getCardFieldValue(0, 'opened_at')).toBe('2023-10-26T12:17:27.190608+02:00');
  });

  it('marks the pager as hideable only while every file fits on one page at the size in use', async () => {
    const file = locks[0].opens['2102401/69'];
    const opens = Object.fromEntries(
      Array.from({ length: 11 }, (_, index) => [`open-${index}`, { ...file, uid: 4000 + index }]),
    );
    spectator.setInput('lock', { ...locks[0], opens } as SmbLockInfo);
    const pager = spectator.query('tn-table-pager')!;

    expect(pager).toHaveClass('fits-one-page');

    const pageSize = await (await loader.getHarness(TnTablePagerHarness)).getPageSizeSelect();
    await pageSize.selectOption('10');

    expect(pager).not.toHaveClass('fits-one-page');
  });
});
