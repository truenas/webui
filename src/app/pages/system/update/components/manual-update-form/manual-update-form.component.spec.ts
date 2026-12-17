import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnButtonHarness, TnCheckboxHarness, TnDialog, TnFileInputHarness, TnSelectHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { Pool } from 'app/interfaces/pool.interface';
import { Preferences } from 'app/interfaces/preferences.interface';
import { SystemInfo } from 'app/interfaces/system-info.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ManualUpdateFormComponent } from 'app/pages/system/update/components/manual-update-form/manual-update-form.component';
import { SystemGeneralService } from 'app/services/system-general.service';
import { UploadService } from 'app/services/upload.service';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { selectPreferences } from 'app/store/preferences/preferences.selectors';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';

describe('ManualUpdateFormComponent', () => {
  let spectator: Spectator<ManualUpdateFormComponent>;
  let loader: HarnessLoader;

  const createComponent = createComponentFactory({
    component: ManualUpdateFormComponent,
    providers: [
      mockApi([
        mockQuery('pool.query', [
          {
            name: 'pool2',
          } as Pool,
        ] as unknown as WebUiQueryEntity<'pool.query'>[]),
        mockCall('failover.licensed', null),
        mockQuery('core.get_jobs', []),
        mockCall('auth.set_attribute', null),
      ]),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        jobDialog: jest.fn(() => ({ afterClosed: () => of(null) })),
      }),
      mockProvider(UploadService, {
        uploadAsJob: jest.fn(() => of(null)),
      }),
      mockProvider(Router),
      mockProvider(SystemGeneralService, {
        updateRunningNoticeSent: { emit: jest.fn() },
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(true),
        })),
      }),
      mockWindow({
        sessionStorage: {
          setItem: jest.fn(),
        },
      }),
      provideMockStore({
        initialState: {
          systemInfo: {
            systemInfo: {
              version: 'TrueNAS-SCALE-22.12',
            } as SystemInfo,
            entitlementFacts: null,
            isIxHardware: false,
            buildYear: 2024,
          },
        },
        selectors: [
          {
            selector: selectPreferences,
            value: {
              rebootAfterManualUpdate: false,
            } as Preferences,
          },
          {
            selector: selectSystemInfo,
            value: {
              version: 'TrueNAS-SCALE-22.12',
            } as SystemInfo,
          },
          {
            selector: selectIsHaLicensed,
            value: false,
          },
        ],
      }),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('loads all pool location options if is not HA system', async () => {
    const locationSelect = await loader.getHarness(TnSelectHarness);
    const optionLabels = await locationSelect.getOptions();
    expect(spectator.component.isHaLicensed()).toBe(false);
    expect(optionLabels).toEqual([
      'Memory device',
      '/mnt/pool2',
    ]);
  });

  it('hides filelocation select if is HA system', async () => {
    const store$ = spectator.inject(MockStore);
    store$.overrideSelector(selectIsHaLicensed, true);
    store$.refreshState();

    // Re-create so the HA state is applied at init, when the @if is first rendered.
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    const select = await loader.getHarnessOrNull(TnSelectHarness);
    const rebootCheckbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Restart After Update' }));

    expect(spectator.component.isHaLicensed()).toBe(true);
    expect(select).toBeNull();
    expect(rebootCheckbox).toBeNull();
  });

  it('shows the Restart After Update checkbox on any non-HA system, regardless of product type', async () => {
    const rebootCheckbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Restart After Update' }));

    expect(rebootCheckbox).not.toBeNull();
    expect(await rebootCheckbox.isChecked()).toBe(false);
  });

  it('renders the update file input, empty until a file is chosen', async () => {
    const fileInput = await loader.getHarness(TnFileInputHarness);
    expect(await fileInput.getTestId()).toBe('file-input-update-file');
    expect(await fileInput.hasFile()).toBe(false);
    expect(spectator.component.form.updateFile().value()).toBeNull();
  });

  describe('Apply Update', () => {
    const file = new File(['update'], 'TrueNAS.update');
    const getApplyButton = (): Promise<TnButtonHarness> => loader.getHarness(
      TnButtonHarness.with({ label: 'Apply Update' }),
    );

    it('stays disabled until a file and a location are chosen, then uploads to that location', async () => {
      expect(await (await getApplyButton()).isDisabled()).toBe(true);

      spectator.component.form.updateFile().value.set(file);
      expect(await (await getApplyButton()).isDisabled()).toBe(true);

      await (await loader.getHarness(TnSelectHarness)).selectOption('/mnt/pool2');
      expect(await (await getApplyButton()).isDisabled()).toBe(false);

      await (await getApplyButton()).click();

      expect(spectator.inject(UploadService).uploadAsJob).toHaveBeenCalledWith({
        method: 'update.file',
        params: [{ destination: '/mnt/pool2' }],
        file,
      });
    });

    it('sends no destination for the memory device', async () => {
      spectator.component.form.updateFile().value.set(file);
      await (await loader.getHarness(TnSelectHarness)).selectOption('Memory device');

      await (await getApplyButton()).click();

      expect(spectator.inject(UploadService).uploadAsJob).toHaveBeenCalledWith({
        method: 'update.file',
        params: [{ destination: null }],
        file,
      });
    });

    it('needs only the file on HA and uploads it to failover.upgrade', async () => {
      const store$ = spectator.inject(MockStore);
      store$.overrideSelector(selectIsHaLicensed, true);
      store$.refreshState();
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      spectator.component.form.updateFile().value.set(file);
      await (await getApplyButton()).click();

      expect(spectator.inject(UploadService).uploadAsJob).toHaveBeenCalledWith({
        method: 'failover.upgrade',
        file,
      });
    });
  });
});
