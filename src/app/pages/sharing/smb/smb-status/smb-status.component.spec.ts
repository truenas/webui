import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { SpectatorRouting } from '@ngneat/spectator';
import { createRoutingFactory } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnTabsHarness } from '@truenas/ui-components';
import { MockComponent, MockComponents } from 'ng-mocks';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { SmbLockListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-lock-list/smb-lock-list.component';
import { SmbNotificationListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-notification-list/smb-notification-list.component';
import { SmbSessionListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-session-list/smb-session-list.component';
import { SmbShareListComponent } from 'app/pages/sharing/smb/smb-status/components/smb-share-list/smb-share-list.component';
import { SmbStatusTab } from 'app/pages/sharing/smb/smb-status/smb-status-tab.enum';
import { SmbStatusComponent } from 'app/pages/sharing/smb/smb-status/smb-status.component';

describe('SmbStatusComponent', () => {
  let spectator: SpectatorRouting<SmbStatusComponent>;
  let loader: HarnessLoader;

  const createComponent = createRoutingFactory({
    component: SmbStatusComponent,
    declarations: [
      MockComponent(PageHeaderComponent),
      MockComponents(
        SmbSessionListComponent,
        SmbLockListComponent,
        SmbShareListComponent,
        SmbNotificationListComponent,
      ),
    ],
    providers: [],
    params: {
      activeTab: SmbStatusTab.Sessions,
    },
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows a tab for every SMB status view', async () => {
    const tabs = await loader.getHarness(TnTabsHarness);

    expect(await tabs.getTabLabels()).toEqual([
      'Sessions',
      'Locks',
      'Shares',
      'Notifications',
    ]);
  });

  it('shows the list matching the active tab', () => {
    spectator.setInput('activeTab', SmbStatusTab.Locks);

    expect(spectator.query(SmbLockListComponent)).toExist();
    expect(spectator.query(SmbSessionListComponent)).not.toExist();
  });

  it('falls back to the Sessions tab for an unknown route slug', async () => {
    spectator.setInput('activeTab', 'unknown');

    const tabs = await loader.getHarness(TnTabsHarness);
    expect(await (await tabs.getSelectedTab()).getLabel()).toBe('Sessions');
    expect(spectator.query(SmbSessionListComponent)).toExist();
  });

  it('navigates to the tab route when a tab is selected', async () => {
    const router = spectator.inject(Router);
    jest.spyOn(router, 'navigate').mockResolvedValue(true);

    const tabs = await loader.getHarness(TnTabsHarness);
    await tabs.selectTab({ label: 'Shares' });

    expect(router.navigate).toHaveBeenCalledWith(['/sharing/smb/status/shares']);
  });

  it('reloads the list on the active tab when Refresh is pressed', async () => {
    spectator.setInput('activeTab', SmbStatusTab.Locks);
    const lockList = spectator.query(SmbLockListComponent)!;
    jest.spyOn(lockList, 'loadData');

    const refreshButton = await loader.getHarness(TnButtonHarness.with({ label: 'Refresh' }));
    await refreshButton.click();

    expect(lockList.loadData).toHaveBeenCalled();
  });
});
