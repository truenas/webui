import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  TnDialog, TnCheckboxHarness, TnChipInputHarness, TnFormFieldHarness, TnInputHarness, TnTooltipHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { RdmaProtocolName, ServiceName } from 'app/enums/service-name.enum';
import { Service } from 'app/interfaces/service.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { GlobalTargetConfigurationComponent } from 'app/pages/sharing/iscsi/global-target-configuration/global-target-configuration.component';
import { AppState } from 'app/store';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { selectServices } from 'app/store/services/services.selectors';
import { selectProductType } from 'app/store/system-info/system-info.selectors';

describe('TargetGlobalConfigurationComponent', () => {
  let spectator: Spectator<GlobalTargetConfigurationComponent>;
  let loader: HarnessLoader;
  let api: ApiService;
  let mockStore$: MockStore<AppState>;
  let store$: Store<AppState>;

  const labels = {
    basename: 'Base Name',
    pool_avail_threshold: 'Pool Available Space Threshold (%)',
    listen_port: 'iSCSI listen port',
    alua: 'Asymmetric Logical Unit Access (ALUA)',
    iser: 'Enable iSCSI Extensions for RDMA (iSER)',
  };

  const getTnInput = (name: 'basename' | 'pool_avail_threshold' | 'listen_port'): Promise<TnFormControlHarness> => {
    return loader.getHarness(TnFormControlHarness.with({ label: labels[name] }));
  };
  const getTnChipInput = (): Promise<TnChipInputHarness> => loader.getHarness(
    TnChipInputHarness.with({ testId: 'chip-input-isns-servers' }),
  );
  const getTnCheckbox = (name: 'alua' | 'iser'): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: labels[name] }),
  );
  const hasTnCheckbox = async (name: 'alua' | 'iser'): Promise<boolean> => (await loader.getAllHarnesses(
    TnCheckboxHarness.with({ label: labels[name] }),
  )).length > 0;

  const createComponent = createComponentFactory({
    component: GlobalTargetConfigurationComponent,
    providers: [
      mockAuth(),
      mockApi([
        mockCall('rdma.capable_protocols', [RdmaProtocolName.Iser]),
        mockCall('iscsi.global.config', {
          basename: 'iqn.2005-10.org.freenas.ctl',
          isns_servers: ['188.23.4.23', '92.233.1.1'],
          pool_avail_threshold: 20,
          listen_port: 3260,
        } as CallResponse<WebUiApiDirectory, 'iscsi.global.config'>),
        mockCall('iscsi.global.update', null),
      ]),
      mockProvider(TnDialog),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      ...ixFormTestingProviders(),
      // Wired app-wide in main.ts: without it `tn-form-field` falls back to the library's
      // English defaults instead of the validator's own message.
      provideTnFormFieldErrors(),
      provideMockStore({
        selectors: [
          {
            selector: selectIsHaLicensed,
            value: true,
          },
          {
            selector: selectServices,
            value: [],
          },
          {
            selector: selectProductType,
            value: null,
          },
        ],
      }),
    ],
  });

  /** Re-creates the component in the same TestBed, so a changed selector/mock is picked up. */
  function recreateComponent(): void {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  }

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    mockStore$ = spectator.inject(MockStore);
    store$ = spectator.inject(Store);
    jest.spyOn(store$, 'dispatch');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('loads iSCSI global config when component is initialized', () => {
    expect(api.call).toHaveBeenCalledWith('iscsi.global.config');
  });

  it('shows current values for iSCSI global settings', async () => {
    expect(await (await getTnInput('basename')).getValue()).toBe('iqn.2005-10.org.freenas.ctl');
    expect(await (await getTnChipInput()).getChips()).toEqual(['188.23.4.23', '92.233.1.1']);
    expect(await (await getTnInput('pool_avail_threshold')).getValue()).toBe('20');
    expect(await (await getTnInput('listen_port')).getValue()).toBe('3260');
    expect(await (await getTnCheckbox('alua')).isChecked()).toBe(false);
    expect(await (await getTnCheckbox('iser')).isChecked()).toBe(false);
  });

  // tn-chip-input has no control-name fallback for its test id, so the base must be set explicitly.
  it('renders a test id on the ISNS Servers field', async () => {
    const isnsServers = await loader.getHarness(TnChipInputHarness.with({ testId: 'chip-input-isns-servers' }));

    expect(isnsServers).toBeTruthy();
  });

  it('saves form values and closes when the host submits the form', async () => {
    const closed = jest.fn();
    spectator.component.closed.subscribe(closed);

    await (await getTnInput('basename')).setValue('iqn.new.org.freenas.ctl');

    const isnsServers = await getTnChipInput();
    await isnsServers.removeChip('188.23.4.23');
    await isnsServers.removeChip('92.233.1.1');
    await isnsServers.addChip('32.12.112.42');
    await isnsServers.addChip('8.2.1.2');

    await (await getTnInput('pool_avail_threshold')).setValue('15');
    await (await getTnInput('listen_port')).setValue('3270');
    await (await getTnCheckbox('alua')).uncheck();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    // `iser` is part of the payload: the field is enabled whenever iSER is an RDMA capable
    // protocol, and a disabled field is left out of the payload.
    expect(api.call).toHaveBeenCalledWith('iscsi.global.update', [{
      basename: 'iqn.new.org.freenas.ctl',
      isns_servers: ['32.12.112.42', '8.2.1.2'],
      pool_avail_threshold: 15,
      listen_port: 3270,
      alua: false,
      iser: false,
    }]);
    expect(closed).toHaveBeenCalledWith(true);
  });

  it('checks if iSCSI service is enabled and does nothing if it is', async () => {
    mockStore$.overrideSelector(selectServices, [{
      id: 13,
      service: ServiceName.Iscsi,
      enable: true,
    } as Service]);
    mockStore$.refreshState();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Iscsi }));
  });

  it('if iSCSI service is not running, asks user if service needs to be enabled', async () => {
    mockStore$.overrideSelector(selectServices, [{
      id: 13,
      service: ServiceName.Iscsi,
      enable: false,
    } as Service]);
    mockStore$.refreshState();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Iscsi }));
  });

  it('enables the iSER field when iSER is an RDMA capable protocol', async () => {
    expect(await (await getTnCheckbox('iser')).isDisabled()).toBe(false);
  });

  it('disables the iSER field when iSER is not an RDMA capable protocol', async () => {
    // An empty list is how both "no capable NIC" and "not entitled" reach the UI:
    // `rdma.capable_protocols` already accounts for the RDMA entitlement.
    spectator.inject(MockApiService).mockCall('rdma.capable_protocols', []);

    // A fresh instance, so the RDMA check runs again against the new answer.
    recreateComponent();

    expect(await (await getTnCheckbox('iser')).isDisabled()).toBe(true);
  });

  it('explains on hover that a disabled iSER field needs an Enterprise license and RDMA hardware', async () => {
    spectator.inject(MockApiService).mockCall('rdma.capable_protocols', []);
    recreateComponent();
    expect(await (await getTnCheckbox('iser')).isDisabled()).toBe(true);

    // The `?` is swapped for a key icon carrying the same requirement text, which also shows on hover.
    const gate = spectator.query('ix-licensed-feature')!;
    expect(gate.querySelector('tn-icon[name="key-variant"]')).toExist();
    // tn-tooltip opens on a setTimeout (showDelay, 0 by default), which whenStable() does not wait for.
    jest.useFakeTimers();
    spectator.dispatchMouseEvent(gate.querySelector('.control')!, 'mouseenter');
    jest.runOnlyPendingTimers();
    jest.useRealTimers();

    const tooltip = await TestbedHarnessEnvironment.documentRootLoader(spectator.fixture)
      .getHarness(TnTooltipHarness);
    expect(await tooltip.getText()).toContain('Enabling is limited to TrueNAS Enterprise-licensed systems');
  });

  it('keeps the loaded ALUA value across a change in HA license status', async () => {
    const apiMock = spectator.inject(MockApiService);
    apiMock.mockCall('iscsi.global.config', {
      basename: 'iqn.2005-10.org.freenas.ctl',
      isns_servers: [],
      pool_avail_threshold: 20,
      listen_port: 3260,
      alua: true,
    } as CallResponse<WebUiApiDirectory, 'iscsi.global.config'>);
    apiMock.mockCall('rdma.capable_protocols', []);

    recreateComponent();
    expect(await (await getTnCheckbox('alua')).isChecked()).toBe(true);

    // The field is hidden on a non-HA system, so ALUA never reaches the payload.
    mockStore$.overrideSelector(selectIsHaLicensed, false);
    mockStore$.refreshState();
    spectator.detectChanges();
    expect(await hasTnCheckbox('alua')).toBe(false);

    // Shown again with the loaded value rather than reset to the default.
    mockStore$.overrideSelector(selectIsHaLicensed, true);
    mockStore$.refreshState();
    spectator.detectChanges();
    expect(await (await getTnCheckbox('alua')).isChecked()).toBe(true);
  });

  it('validates Base Name field only when it is being modified', async () => {
    const basename = await getTnInput('basename');
    // Base Name is the form's first input; its own harness can blur it.
    const basenameInput = (await loader.getAllHarnesses(TnInputHarness))[0];

    // Original value is 'iqn.2005-10.org.freenas.ctl' from the mock, so the form is submittable
    // without the basename being touched at all.
    expect(spectator.component.canSubmit()).toBe(true);

    // Uppercase letters - validation should trigger
    await basename.setValue('IQN.2005-10.ORG.FREENAS.CTL');
    expect(spectator.component.canSubmit()).toBe(false);
    // The field renders its message once blurred, so assert the copy the user actually sees.
    await basenameInput.blur();
    const basenameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Base Name' }));
    expect(await basenameField.getErrorMessage())
      .toBe('Only lowercase alphanumeric characters and . : - are allowed.');

    // Special characters like @ and !
    await basename.setValue('iqn.2005-10.org.freenas.ctl@%!!');
    expect(spectator.component.canSubmit()).toBe(false);

    // Spaces
    await basename.setValue('iqn 2005-10 org freenas ctl');
    expect(spectator.component.canSubmit()).toBe(false);

    // Valid value (lowercase, dots, dashes, colons)
    await basename.setValue('iqn.2005-10.org.freenas.ctl:target');
    expect(spectator.component.canSubmit()).toBe(true);

    // Back to the original value - valid again
    await basename.setValue('iqn.2005-10.org.freenas.ctl');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  it('allows saving form when only modifying non-basename fields, even with non-conforming basename', async () => {
    // Setup a mock with a non-conforming basename (uppercase)
    spectator.inject(MockApiService).mockCall('iscsi.global.config', {
      basename: 'IQN.2005-10.ORG.FREENAS.CTL', // Non-conforming
      isns_servers: ['188.23.4.23'],
      pool_avail_threshold: 20,
      listen_port: 3260,
    } as CallResponse<WebUiApiDirectory, 'iscsi.global.config'>);

    recreateComponent();

    // Don't touch basename, only modify listen_port
    await (await getTnInput('listen_port')).setValue('3270');

    // Save is available because we didn't modify the basename.
    expect(spectator.component.canSubmit()).toBe(true);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    // Should successfully call the API
    expect(api.call).toHaveBeenCalledWith('iscsi.global.update', [
      expect.objectContaining({
        listen_port: 3270,
      }),
    ]);
  });
});
