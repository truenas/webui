import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnButtonHarness, TnDialog, TnIconButtonHarness, TnMenuHarness,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { of } from 'rxjs';
import { mockApi, mockCall, mockJob, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { JobState } from 'app/enums/job-state.enum';
import { PoolStatus } from 'app/enums/pool-status.enum';
import { helptextVolumes } from 'app/helptext/storage/volumes/volume-list';
import { Pool } from 'app/interfaces/pool.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { DashboardPoolComponent } from 'app/pages/storage/components/dashboard-pool/dashboard-pool.component';
import { DiskHealthCardComponent } from 'app/pages/storage/components/dashboard-pool/disk-health-card/disk-health-card.component';
import {
  ExportDisconnectModalComponent,
} from 'app/pages/storage/components/dashboard-pool/export-disconnect-modal/export-disconnect-modal.component';
import {
  OfflinePoolWarningComponent,
} from 'app/pages/storage/components/dashboard-pool/offline-pool-warning/offline-pool-warning.component';
import {
  PoolUsageCardComponent,
} from 'app/pages/storage/components/dashboard-pool/pool-usage-card/pool-usage-card.component';
import {
  AutotrimDialog,
} from 'app/pages/storage/components/dashboard-pool/storage-health-card/autotrim-dialog/autotrim-dialog.component';
import { StorageHealthCardComponent } from 'app/pages/storage/components/dashboard-pool/storage-health-card/storage-health-card.component';
import {
  VDevsCardComponent,
} from 'app/pages/storage/components/dashboard-pool/vdevs-card/vdevs-card.component';
import { PoolsDashboardStore } from 'app/pages/storage/stores/pools-dashboard-store.service';

describe('DashboardPoolComponent', () => {
  let spectator: Spectator<DashboardPoolComponent>;
  let loader: HarnessLoader;
  const pool = {
    name: 'deadpool',
    id: 4,
    status: PoolStatus.Online,
    all_sed: false,
  } as Pool;
  const createComponent = createComponentFactory({
    component: DashboardPoolComponent,
    declarations: [
      MockComponent(StorageHealthCardComponent),
      MockComponent(ExportDisconnectModalComponent),
      MockComponent(PoolUsageCardComponent),
      MockComponent(DiskHealthCardComponent),
      MockComponent(VDevsCardComponent),
      MockComponent(OfflinePoolWarningComponent),
    ],
    providers: [
      mockProvider(TnDialog, {
        open: jest.fn(() => ({ closed: of(undefined), close: jest.fn() } as unknown as DialogRef)),
      }),
      mockProvider(SnackbarService),
      mockProvider(PoolsDashboardStore, {
        loadDashboard: jest.fn(),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockApi([
        mockQuery('disk.query', []),
        mockCall('pool.upgrade', null),
        mockJob('pool.expand', { state: JobState.Success }),
      ]),
      mockAuth(),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent({
      props: {
        pool,
      },
    });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await spectator.fixture.whenStable();
    spectator.detectChanges();
  });

  it('shows pool name', () => {
    expect(spectator.query('.pool-name')).toHaveText('deadpool');
  });

  it('opens a Disconnect dialog when Disconnect button is pressed', async () => {
    const deleteButton = await loader.getHarness(TnButtonHarness.with({ label: 'Disconnect' }));
    await deleteButton.click();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(ExportDisconnectModalComponent, {
      data: pool,
    });
  });

  it('expands a pool with confirmation when Expand Pool menu item is clicked', async () => {
    // Find and click the Advanced Actions menu trigger
    const menuTrigger = await loader.getHarness(TnIconButtonHarness);
    await menuTrigger.click();

    // Find the menu and click the Expand Pool item (menu renders in a CDK overlay)
    const rootLoader = TestbedHarnessEnvironment.documentRootLoader(spectator.fixture);
    const menu = await rootLoader.getHarness(TnMenuHarness);
    await menu.clickItem({ label: 'Expand Pool' });

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      title: helptextVolumes.expandPoolDialog.title,
      message: helptextVolumes.expandPoolDialog.message,
    });
    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('pool.expand', [pool.id]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
  });

  it('opens Auto TRIM dialog when Auto TRIM menu item is clicked', async () => {
    // Find and click the Advanced Actions menu trigger
    const menuTrigger = await loader.getHarness(TnIconButtonHarness);
    await menuTrigger.click();

    // Find the menu and click the Auto TRIM item (menu renders in a CDK overlay)
    const rootLoader = TestbedHarnessEnvironment.documentRootLoader(spectator.fixture);
    const menu = await rootLoader.getHarness(TnMenuHarness);
    await menu.clickItem({ label: 'Auto TRIM' });

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(AutotrimDialog, {
      data: pool,
    });
  });

  it('disables the Advanced Actions menu items for a user without the Pool Write role', async () => {
    spectator = createComponent({ props: { pool }, detectChanges: false });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    jest.spyOn(spectator.inject(AuthService), 'hasRole').mockReturnValue(of(false));
    spectator.detectChanges();
    await spectator.fixture.whenStable();

    const menuTrigger = await loader.getHarness(TnIconButtonHarness);
    await menuTrigger.click();

    const rootLoader = TestbedHarnessEnvironment.documentRootLoader(spectator.fixture);
    const menu = await rootLoader.getHarness(TnMenuHarness);
    expect(await menu.isItemDisabled({ label: 'Expand Pool' })).toBe(true);
    expect(await menu.isItemDisabled({ label: 'Auto TRIM' })).toBe(true);
    expect(await menu.getItemSuffixIcon({ label: 'Expand Pool' })).toBe('mdi-lock');
    expect(await menu.getItemSuffixIcon({ label: 'Auto TRIM' })).toBe('mdi-lock');
    expect(await menu.getItemTooltip({ label: 'Expand Pool' })).toBe('Missing permissions for this action');
  });

  it('shows no lock icon or tooltip on the Advanced Actions menu items for a user with the Pool Write role', async () => {
    const menuTrigger = await loader.getHarness(TnIconButtonHarness);
    await menuTrigger.click();

    const rootLoader = TestbedHarnessEnvironment.documentRootLoader(spectator.fixture);
    const menu = await rootLoader.getHarness(TnMenuHarness);
    expect(await menu.getItemSuffixIcon({ label: 'Expand Pool' })).toBeNull();
    expect(await menu.getItemSuffixIcon({ label: 'Auto TRIM' })).toBeNull();
    expect(await menu.getItemTooltip({ label: 'Expand Pool' })).toBeNull();
  });

  it('shows an Upgrade button that upgrades pool with confirmation when pool is not upgraded', async () => {
    const upgradeButton = await loader.getHarness(TnButtonHarness.with({ label: 'Upgrade' }));
    await upgradeButton.click();

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalled();
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('pool.upgrade', [pool.id]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
  });

  it('hides the Upgrade button when pool is offline', async () => {
    spectator.setInput('pool', { ...pool, status: PoolStatus.Offline });
    const upgradeButton = await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Upgrade' }));
    spectator.detectChanges();
    expect(upgradeButton).toBeNull();
  });

  it('shows a Storage Health card for the pool', () => {
    const card = spectator.query(StorageHealthCardComponent)!;
    expect(card).toBeTruthy();
    expect(card.pool).toBe(pool);
  });

  it('shows a disk health card for the pool', () => {
    const card = spectator.query(DiskHealthCardComponent)!;
    expect(card).toBeTruthy();
    expect(card.poolState).toBe(pool);
  });

  it('does not show the offline pool warning for online pool', () => {
    const warning = spectator.query(OfflinePoolWarningComponent);
    expect(warning).toBeFalsy();
  });

  it('shows the offline pool warning when pool is offline with SED locked disks', () => {
    spectator.setInput('pool', {
      ...pool,
      status: PoolStatus.Offline,
      all_sed: true,
      status_code: 'LOCKED_SED_DISKS',
    });
    spectator.detectChanges();

    const warning = spectator.query(OfflinePoolWarningComponent);
    expect(warning).toBeTruthy();
  });

  it('shows the offline pool warning once the SED disks are unlocked and middleware drops the status code', () => {
    spectator.setInput('pool', {
      ...pool,
      status: PoolStatus.Offline,
      all_sed: true,
      status_code: null,
    });
    spectator.detectChanges();

    expect(spectator.query(OfflinePoolWarningComponent)).toBeTruthy();
  });

  it('reloads dashboard when import success is triggered from the offline pool warning', () => {
    spectator.setInput('pool', {
      ...pool,
      status: PoolStatus.Offline,
      all_sed: true,
      status_code: 'LOCKED_SED_DISKS',
    });
    spectator.detectChanges();

    const warning = spectator.query(OfflinePoolWarningComponent);
    warning.importSuccess.emit();

    expect(spectator.inject(PoolsDashboardStore).loadDashboard).toHaveBeenCalled();
  });
});
