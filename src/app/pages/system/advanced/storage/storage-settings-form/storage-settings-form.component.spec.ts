import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnCheckboxHarness, TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { mockApi, mockCall, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { JobState } from 'app/enums/job-state.enum';
import { Role } from 'app/enums/role.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { Weekday } from 'app/enums/weekday.enum';
import { helptextSystemAdvanced } from 'app/helptext/system/advanced';
import { ResilverConfig } from 'app/interfaces/resilver-config.interface';
import { Service } from 'app/interfaces/service.interface';
import { SystemDatasetConfig } from 'app/interfaces/system-dataset-config.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { LocaleService } from 'app/modules/language/locale.service';
import { WarningHarness } from 'app/modules/warning/warning.harness';
import {
  StorageSettingsFormComponent,
} from 'app/pages/system/advanced/storage/storage-settings-form/storage-settings-form.component';
import { selectServices } from 'app/store/services/services.selectors';

describe('StorageSettingsFormComponent', () => {
  let spectator: Spectator<StorageSettingsFormComponent>;
  let closedSpy: jest.SpyInstance;
  let loader: HarnessLoader;
  let api: MockApiService;

  // In the order the form renders them; the last three only while priority resilvering is on.
  const selectOrder = ['systemDatasetPool', 'weekday', 'begin', 'end'] as const;
  const getSelect = async (name: typeof selectOrder[number]): Promise<TnSelectHarness> => {
    return (await loader.getAllHarnesses(TnSelectHarness))[selectOrder.indexOf(name)];
  };
  const getResilverCheckbox = (): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: 'Run Resilvering At Higher Priority At Certain Times' }),
  );

  const createComponent = createComponentFactory({
    component: StorageSettingsFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockCall('systemdataset.pool_choices', {
          'current-pool': 'current-pool',
          'new-pool': 'new-pool',
        }),
        mockCall('systemdataset.config', {
          pool: 'current-pool',
        } as SystemDatasetConfig),
        mockCall('pool.resilver.config', {
          enabled: false,
        } as ResilverConfig),
        mockJob('systemdataset.update', { state: JobState.Success }),
        mockCall('pool.resilver.update', null),
      ]),
      provideMockStore({
        selectors: [
          {
            selector: selectServices,
            value: [{
              service: ServiceName.Cifs,
              state: ServiceStatus.Running,
            } as Service],
          },
        ],
      }),
      mockProvider(LocaleService, { getShortTimeFormat: () => 'hh:mm aa' }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    closedSpy = jest.spyOn(spectator.component.closed, 'emit');
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(MockApiService);
  });

  it('loads and shows current storage settings', async () => {
    expect(await (await getSelect('systemDatasetPool')).getDisplayText()).toBe('current-pool');
    expect(await (await getResilverCheckbox()).isChecked()).toBe(false);
  });

  it('updates system dataset and refreshes settings when system dataset pool is changed', async () => {
    await (await getSelect('systemDatasetPool')).selectOption('new-pool');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.job).toHaveBeenCalledWith('systemdataset.update', [{
      pool: 'new-pool',
    }]);
    expect(api.call).not.toHaveBeenCalledWith('pool.resilver.update', expect.anything());
  });

  it('updates resilver settings when they are changed', async () => {
    await (await getResilverCheckbox()).check();
    // Default selection is all seven days; toggle off everything except Monday and Friday.
    const weekday = await getSelect('weekday');
    await weekday.selectOption('Tuesday');
    await weekday.selectOption('Wednesday');
    await weekday.selectOption('Thursday');
    await weekday.selectOption('Saturday');
    await weekday.selectOption('Sunday');
    await (await getSelect('begin')).selectOption('07:00 PM');
    await (await getSelect('end')).selectOption('10:00 PM');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.call).toHaveBeenCalledWith('pool.resilver.update', [{
      enabled: true,
      begin: '19:00',
      end: '22:00',
      weekday: [Weekday.Monday, Weekday.Friday],
    }]);
    expect(api.job).not.toHaveBeenCalledWith('systemdataset.update', expect.anything());
  });

  it('updates both system dataset and resilver config when they are changed together', async () => {
    await (await getSelect('systemDatasetPool')).selectOption('new-pool');
    await (await getResilverCheckbox()).check();
    const weekday = await getSelect('weekday');
    await weekday.selectOption('Tuesday');
    await weekday.selectOption('Wednesday');
    await weekday.selectOption('Thursday');
    await weekday.selectOption('Saturday');
    await weekday.selectOption('Sunday');
    await (await getSelect('begin')).selectOption('07:00 PM');
    await (await getSelect('end')).selectOption('10:00 PM');

    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.

    spectator.component.submit();
    await spectator.fixture.whenStable();

    spectator.detectChanges();

    expect(api.job).toHaveBeenCalledWith('systemdataset.update', [{
      pool: 'new-pool',
    }]);
    expect(api.call).toHaveBeenCalledWith('pool.resilver.update', [{
      enabled: true,
      begin: '19:00',
      end: '22:00',
      weekday: [Weekday.Monday, Weekday.Friday],
    }]);
  });

  it('does not let an emptied Days of the Week block Save once priority resilvering is off again', async () => {
    await (await getResilverCheckbox()).check();
    const weekday = await getSelect('weekday');
    for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']) {
      await weekday.selectOption(day);
    }
    expect(spectator.component.canSubmit()).toBe(false);

    await (await getResilverCheckbox()).uncheck();
    expect(spectator.component.canSubmit()).toBe(true);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    // The schedule is sent as it stands, hidden or not, as before.
    expect(api.call).toHaveBeenCalledWith('pool.resilver.update', [{
      enabled: false,
      begin: '',
      end: '',
      weekday: [],
    }]);
  });

  it('makes a section read-only without the role that saves it', async () => {
    spectator.inject(MockAuthService).hasRole
      .mockImplementation((roles: Role[]) => of(!roles.includes(Role.PoolWrite)));
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    expect(await (await getSelect('systemDatasetPool')).isDisabled()).toBe(false);
    expect(await (await getResilverCheckbox()).isDisabled()).toBe(true);
  });

  it('should warns user about restarting an SMB service when it is running', async () => {
    const warning = await loader.getHarness(WarningHarness);
    expect(await warning.getText()).toBe(helptextSystemAdvanced.storageSettings.smbRebootWarning);
  });

  it('closes the form with no requests if no changes were made', async () => {
    // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
    spectator.component.submit();
    await spectator.fixture.whenStable();
    spectator.detectChanges();

    // No changes: `false` reads as a cancel, so the opener does not reload.
    expect(closedSpy).toHaveBeenCalledWith(false);
    expect(api.call).not.toHaveBeenCalledWith('pool.resilver.update', expect.anything());
    expect(api.job).not.toHaveBeenCalledWith('systemdataset.update', expect.anything());
  });
});
