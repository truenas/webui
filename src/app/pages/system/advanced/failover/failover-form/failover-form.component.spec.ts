import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnCheckboxHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { helptextSystemFailover } from 'app/helptext/system/failover';
import { DialogWithSecondaryCheckboxResult } from 'app/interfaces/dialog.interface';
import { FailoverConfig } from 'app/interfaces/failover.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { FailoverFormComponent } from 'app/pages/system/advanced/failover/failover-form/failover-form.component';
import { WebSocketStatusService } from 'app/services/websocket-status.service';

describe('FailoverFormComponent', () => {
  let spectator: Spectator<FailoverFormComponent>;
  let loader: HarnessLoader;

  const getEnabled = (): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: 'Enable Automatic Failover' }),
  );
  const getTimeout = (): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: 'Network Timeout Before Initiating Failover' }),
  );

  const createComponent = createComponentFactory({
    component: FailoverFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockAuth(),
      mockApi([
        mockCall('failover.config', {
          id: 3,
          master: true,
          disabled: false,
          timeout: 0,
        } as FailoverConfig),
        mockCall('failover.update', null),
        mockCall('failover.sync_to_peer', null),
        mockCall('failover.sync_from_peer', null),
      ]),
      mockProvider(SnackbarService),
      mockProvider(WebSocketStatusService, {
        isConnected$: of(true),
      }),
      mockProvider(DialogService),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows current failover settings', async () => {
    expect(await (await getEnabled()).isChecked()).toBe(true);
    expect(await (await getTimeout()).getValue()).toBe('0');
  });

  it('updates failover settings when form is submitted', async () => {
    await (await getEnabled()).uncheck();
    await (await getTimeout()).setValue('20');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('failover.update', [{
      disabled: true,
      master: true,
      timeout: 20,
    }]);
  });

  it('syncs to peer when Sync To Peer is pressed and confirmed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValue(of({
      confirmed: true,
      secondaryCheckbox: true,
    } as DialogWithSecondaryCheckboxResult));

    const syncButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sync To Peer' }));
    await syncButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('failover.sync_to_peer', [{ reboot: true }]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
      helptextSystemFailover.confirmDialogs.syncToMessage,
    );
  });

  it('syncs from peer when Sync From Peer is pressed and confirmed', async () => {
    jest.spyOn(spectator.inject(DialogService), 'confirm').mockReturnValue(of({
      confirmed: true,
      secondaryCheckbox: true,
    } as DialogWithSecondaryCheckboxResult));

    const syncButton = await loader.getHarness(TnButtonHarness.with({ label: 'Sync From Peer' }));
    await syncButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('failover.sync_from_peer');
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
      helptextSystemFailover.confirmDialogs.syncFromMessage,
    );
  });
});
