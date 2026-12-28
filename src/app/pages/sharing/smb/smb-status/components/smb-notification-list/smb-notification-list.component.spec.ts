import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Spectator } from '@ngneat/spectator';
import { createComponentFactory } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnSelectHarness, TnTableHarness, TnTableTesting } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { SmbNotificationInfo } from 'app/interfaces/smb-status.interface';
import { BasicSearchComponent } from 'app/modules/forms/search-input/components/basic-search/basic-search.component';
import { SmbNotificationListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-notification-list/smb-notification-list.component';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';

describe('SmbNotificationListComponent', () => {
  let spectator: Spectator<SmbNotificationListComponent>;
  let loader: HarnessLoader;
  let table: TnTableHarness;

  const notifications = [{
    server_id: {
      pid: '2102401',
      task_id: '0',
      vnn: '4294967295',
      unique_id: '4458796888113407749',
    },
    path: '/mnt/APPS/turtles',
    filter: '3399',
    subdir_filter: '0',
    creation_time: '1970-01-11T00:24:00.406311-23:00',
  }] as SmbNotificationInfo[];

  const createComponent = createComponentFactory({
    component: SmbNotificationListComponent,
    imports: [
      BasicSearchComponent,
    ],
    providers: [
      mockApi([mockCall('smb.status', notifications as unknown as Record<string, unknown>[])]),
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
    expect(await table.getHeaderTexts()).toEqual(['Path', 'Filter', 'Subdir Filter', 'Creation Time']);
    expect(await table.getAllRowTexts()).toEqual([
      ['/mnt/APPS/turtles', '3399', '0', '1970-01-11T00:24:00.406311-23:00'],
    ]);
  });

  it('shows each notification as a card in a narrow container', async () => {
    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();

    expect(await table.getCardCount()).toBe(1);
    expect(await table.getCardTitle(0)).toBe('/mnt/APPS/turtles');
    expect(await table.getCardFieldValue(0, 'filter')).toBe('3399');
  });

  it('titles a card by its path when the picker hid the Path column', async () => {
    const picker = await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-table-column-picker' }));
    await picker.open();
    await picker.selectOption('Path');
    expect(await table.getHeaderTexts()).not.toContain('Path');

    TnTableTesting.emitContainerWidth(320);
    spectator.detectChanges();
    expect(await table.getCardTitle(0)).toBe('/mnt/APPS/turtles');

    TnTableTesting.emitContainerWidth(1200);
    spectator.detectChanges();
    expect(await table.getHeaderTexts()).not.toContain('Path');
  });

  it('reloads its rows when SMB Status asks it to', () => {
    jest.spyOn(spectator.component.dataProvider, 'load');
    spectator.component.loadData();
    expect(spectator.component.dataProvider.load).toHaveBeenCalled();
  });
});
