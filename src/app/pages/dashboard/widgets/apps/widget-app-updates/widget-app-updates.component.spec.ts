import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnDialog } from '@truenas/ui-components';
import {
  NEVER, Observable, of, throwError,
} from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { App } from 'app/interfaces/app.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { AppBulkUpdateComponent } from 'app/pages/apps/components/installed-apps/app-bulk-update/app-bulk-update.component';
import { AppUpgradeService } from 'app/pages/apps/services/app-upgrade.service';
import { WidgetResourcesService } from 'app/pages/dashboard/services/widget-resources.service';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import { WidgetAppUpdatesComponent } from 'app/pages/dashboard/widgets/apps/widget-app-updates/widget-app-updates.component';
import { WidgetAppUpdatesHarness } from 'app/pages/dashboard/widgets/apps/widget-app-updates/widget-app-updates.harness';

const immich = {
  name: 'immich',
  upgrade_available: true,
  version: '1.5.0',
  latest_version: '1.6.0',
  human_version: '1.132.3_1.5.0',
  latest_app_version: '1.133.0',
  metadata: { app_version: '1.132.3', train: 'community', icon: 'https://example.com/immich.png' },
} as App;

const homeAssistant = {
  name: 'home-assistant',
  upgrade_available: true,
  version: '1.5.10',
  latest_version: '1.5.12',
  human_version: '2025.1.0_1.5.10',
  latest_app_version: '2025.1.0',
  metadata: { app_version: '2025.1.0', train: 'community' },
} as App;

const unifi = {
  name: 'unifi-controller',
  upgrade_available: true,
  custom_app: true,
  image_updates_available: true,
  version: '1.0.0',
  latest_version: null,
  latest_app_version: null,
  human_version: '1.0.0',
  metadata: { app_version: 'custom', train: 'stable', icon: 'https://example.com/unifi.png' },
} as unknown as App;

const ixApp = {
  name: 'my-ix-app',
  upgrade_available: true,
  image_updates_available: true,
  version: '1.2.0',
  latest_version: '1.2.0',
  latest_app_version: '1.0.0',
  human_version: '1.0.0_1.2.0',
  metadata: { app_version: '1.0.0', train: 'stable' },
} as App;

const jellyfin = {
  name: 'jellyfin',
  upgrade_available: false,
  version: '1.0.0',
  metadata: { train: 'community' },
} as App;

function appsWithUpdates(count: number): App[] {
  return Array.from({ length: count }, (_, index) => ({
    ...immich,
    name: `app-${index + 1}`,
  }));
}

describe('WidgetAppUpdatesComponent', () => {
  let spectator: Spectator<WidgetAppUpdatesComponent>;
  let widget: WidgetAppUpdatesHarness;

  const createComponent = createComponentFactory({
    component: WidgetAppUpdatesComponent,
    providers: [
      mockAuth(),
      mockProvider(AppUpgradeService, {
        upgrade: jest.fn(() => of(true)),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({ closed: of(undefined) })),
      }),
    ],
  });

  async function setup(
    apps$: Observable<App[]>,
    size = SlotSize.Full,
    hasAppsWrite = true,
  ): Promise<void> {
    spectator = createComponent({
      props: { size },
      providers: [mockProvider(WidgetResourcesService, { installedApps$: apps$ })],
      detectChanges: false,
    });
    // The role checks subscribe on first render, so the answer is set before it.
    jest.spyOn(spectator.inject(AuthService), 'hasRole').mockReturnValue(of(hasAppsWrite));
    spectator.detectChanges();
    widget = await TestbedHarnessEnvironment.harnessForFixture(spectator.fixture, WidgetAppUpdatesHarness);
  }

  describe('full size', () => {
    it('lists the apps with updates by name, saying what each update changes', async () => {
      await setup(of([unifi, jellyfin, immich, ixApp, homeAssistant]));

      expect(await widget.getStatus()).toBe('4 updates');
      expect(await widget.getRows()).toEqual([
        { name: 'home-assistant', change: 'Revision 1.5.10 → 1.5.12' },
        { name: 'immich', change: '1.132.3 → 1.133.0' },
        { name: 'my-ix-app', change: 'New image for the same tag' },
        { name: 'unifi-controller', change: 'New image for the same tag' },
      ]);
      expect(await widget.getMore()).toBeNull();
      expect(spectator.query('a.app-name')).toHaveAttribute('href', '/apps/installed/community/home-assistant');
    });

    it('shows four rows and a link to the rest when more than five apps have updates', async () => {
      await setup(of(appsWithUpdates(7)));

      expect((await widget.getRows()).map((row) => row.name)).toEqual(['app-1', 'app-2', 'app-3', 'app-4']);
      expect(await widget.getMore()).toBe('3 more in Installed Apps');
    });

    it('shows five rows when exactly five apps have updates', async () => {
      await setup(of(appsWithUpdates(5)));

      expect(await widget.getRows()).toHaveLength(5);
      expect(await widget.getMore()).toBeNull();
    });

    it('opens the bulk update dialog with the apps that have updates when Update All is pressed', async () => {
      await setup(of([immich, jellyfin, unifi]));

      await (await widget.getUpdateAllButton())!.click();

      expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(AppBulkUpdateComponent, { data: [immich, unifi] });
    });

    it('shows each app\'s icon', async () => {
      await setup(of([immich, unifi]));

      expect(await widget.getRowIcons()).toEqual([
        'https://example.com/immich.png',
        'https://example.com/unifi.png',
      ]);
    });

    it('names the app in each row\'s Update for screen readers', async () => {
      await setup(of([immich, unifi]));

      const labels = await Promise.all(
        (await widget.getUpdateButtons()).map((button) => button.getAttribute('aria-label')),
      );
      expect(labels).toEqual(['Update immich', 'Update unifi-controller']);
    });

    it('runs the single app update when a row\'s Update is pressed', async () => {
      await setup(of([immich, unifi]));

      const [, unifiUpdate] = await widget.getUpdateButtons();
      await unifiUpdate.click();

      expect(spectator.inject(AppUpgradeService).upgrade).toHaveBeenCalledWith(unifi);
    });

    it('locks Update All and each Update without the Apps Write role', async () => {
      await setup(of([immich, unifi]), SlotSize.Full, false);

      expect(await widget.getLockedButtonLabels()).toEqual(['Update', 'Update', 'Update All']);
    });

    it('does not lock the buttons with the Apps Write role', async () => {
      await setup(of([immich, unifi]));

      expect(await widget.getLockedButtonLabels()).toEqual([]);
    });
  });

  describe('half size', () => {
    it('shows two rows, then how many more and their names, when more than three apps have updates', async () => {
      await setup(of(appsWithUpdates(4)), SlotSize.Half);

      expect((await widget.getRows()).map((row) => row.name)).toEqual(['app-1', 'app-2']);
      expect(await widget.getMore()).toBe('2 more app-3, app-4');
      expect(await widget.getUpdateButtons()).toHaveLength(0);
      expect(await widget.getUpdateAllButton()).not.toBeNull();
    });

    it('shows three rows when exactly three apps have updates', async () => {
      await setup(of(appsWithUpdates(3)), SlotSize.Half);

      expect(await widget.getRows()).toHaveLength(3);
      expect(await widget.getMore()).toBeNull();
    });
  });

  describe('quarter size', () => {
    it('shows the count of apps with updates and Update All', async () => {
      await setup(of([immich, unifi, jellyfin]), SlotSize.Quarter);

      expect(await widget.getSummary()).toBe('2 apps have updates');
      expect(await widget.getRows()).toHaveLength(0);
      expect(await widget.getUpdateAllButton()).not.toBeNull();
    });
  });

  describe('states', () => {
    it('says every app is up to date when none has an update', async () => {
      await setup(of([jellyfin, { ...jellyfin, name: 'plex' }]));

      expect(await widget.getStatus()).toBe('Up to date');
      expect(await widget.getMessage()).toBe('All 2 apps are up to date Updates are checked once a day.');
      expect(await widget.getUpdateAllButton()).toBeNull();
    });

    it('says no apps are installed and links to Discover Apps', async () => {
      await setup(of<App[]>([]));

      expect(await widget.getStatus()).toBeNull();
      expect(await widget.getMessage()).toBe(
        'No apps installed Apps you install from the catalog show here when they have an update. Discover Apps',
      );
      expect(spectator.query('a.discover-link')).toHaveAttribute('href', '/apps/available');
    });

    it('shows skeletons while the apps load', async () => {
      await setup(NEVER);

      expect(await widget.isLoading()).toBe(true);
      expect(await widget.getRows()).toHaveLength(0);
      expect(await widget.getMessage()).toBeNull();
    });

    it('says the apps could not be loaded when the query fails', async () => {
      await setup(throwError(() => new Error('Docker is not running')));

      expect(await widget.getMessage()).toBe('Apps could not be loaded.');
    });
  });
});
