import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { byRole, createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import { TnBannerHarness } from '@truenas/ui-components';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { AlertClassName } from 'app/enums/alert-class-name.enum';
import { Alert } from 'app/interfaces/alert.interface';
import { PoolInstance } from 'app/interfaces/pool.interface';
import { selectAlerts } from 'app/modules/alerts/store/alert.selectors';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { BootPoolUsageComponent } from 'app/pages/system/bootenv/boot-pool-usage/boot-pool-usage.component';

const gib = 1024 ** 3;

const bootState = {
  size: 20 * gib,
  allocated: 17.5 * gib,
  free: 2.5 * gib,
} as PoolInstance;

function capacityAlert(klass: AlertClassName, volume = 'boot-pool'): Alert {
  return { id: klass, klass, args: { volume, capacity: 87 } } as Alert;
}

describe('BootPoolUsageComponent', () => {
  let spectator: Spectator<BootPoolUsageComponent>;
  let loader: HarnessLoader;
  let store$: MockStore;

  const createComponent = createComponentFactory({
    component: BootPoolUsageComponent,
    providers: [
      mockApi([
        mockCall('boot.get_state', bootState as unknown as CallResponse<WebUiApiDirectory, 'boot.get_state'>),
      ]),
      provideMockStore({
        selectors: [{ selector: selectAlerts, value: [] }],
      }),
    ],
  });

  function getStats(): Record<string, string> {
    return spectator.queryAll('.stat').reduce((stats, element) => ({
      ...stats,
      [element.querySelector('dt')!.textContent!.trim()]: element.querySelector('dd')!.textContent!.trim(),
    }), {} as Record<string, string>);
  }

  async function setAlerts(alerts: Alert[]): Promise<void> {
    store$.overrideSelector(selectAlerts, alerts);
    store$.refreshState();
    await spectator.fixture.whenStable();
  }

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    store$ = spectator.inject(MockStore);
    await spectator.fixture.whenStable();
  });

  it('shows the boot pool size, used and free space and the percentage used, rounded down', () => {
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('boot.get_state');
    expect(getStats()).toEqual({
      Size: '20 GiB',
      Used: '17.5 GiB',
      Free: '2.5 GiB',
      'Used %': '87%',
    });
  });

  it('exposes the usage gauge as a meter rather than as progress on a task', () => {
    const gauge = spectator.query(byRole('meter', { name: 'Boot pool space used' }));

    expect(gauge).toHaveAttribute('aria-valuenow', '87');
    expect(gauge).toHaveAttribute('aria-valuemin', '0');
    expect(gauge).toHaveAttribute('aria-valuemax', '100');
    expect(spectator.query(byRole('progressbar'))).not.toExist();
  });

  it('shows no warning when middleware has raised no capacity alert for the boot pool', async () => {
    await setAlerts([capacityAlert(AlertClassName.ZpoolCapacityCritical, 'tank')]);

    expect(await loader.hasHarness(TnBannerHarness)).toBe(false);
  });

  it('shows a warning about updates when middleware raises a capacity alert for the boot pool', async () => {
    await setAlerts([capacityAlert(AlertClassName.ZpoolCapacityNotice)]);

    const banner = await loader.getHarness(TnBannerHarness);
    expect(await banner.getText()).toContain('The boot pool is almost full');
    expect(await banner.getText()).toContain('Updates may fail without enough free space.');
    expect(await banner.getText()).toContain('Delete boot environments that are no longer needed.');
  });

  it('shows the warning as an error when the boot pool capacity alert is critical', async () => {
    await setAlerts([capacityAlert(AlertClassName.ZpoolCapacityCritical, 'freenas-boot')]);

    expect(spectator.query('.tn-banner')).toHaveClass('tn-banner--error');
  });

  it('says the numbers could not be loaded when boot.get_state fails', async () => {
    const api = spectator.inject(MockApiService);
    api.mockCallError('boot.get_state');
    jest.spyOn(console, 'error').mockImplementation();

    spectator.component.load();
    await spectator.fixture.whenStable();

    expect(spectator.query('.load-error')).toHaveText('Boot pool usage could not be loaded.');
  });

  it('loads again a few seconds later when asked to let the pool settle', async () => {
    jest.useFakeTimers();
    const api = spectator.inject(ApiService);
    jest.mocked(api.call).mockClear();

    spectator.component.load({ settle: true });
    await jest.advanceTimersByTimeAsync(0);
    expect(api.call).toHaveBeenCalledTimes(1);

    await jest.advanceTimersByTimeAsync(5000);
    expect(api.call).toHaveBeenCalledTimes(2);

    jest.useRealTimers();
  });
});
