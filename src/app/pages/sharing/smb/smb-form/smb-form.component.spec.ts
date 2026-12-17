import { ContentContainerComponentHarness, HarnessLoader, HarnessPredicate } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  TnBannerComponent,
  TnBannerHarness,
  TnCheckboxHarness,
  TnChipInputHarness,
  TnDialog,
  TnFormFieldHarness,
  TnInputHarness,
  TnSelectHarness,
  TnFilePickerHarness,
} from '@truenas/ui-components';
import { MockComponent, ngMocks } from 'ng-mocks';
import { of, Subject } from 'rxjs';
import { GiB, MiB } from 'app/constants/bytes.constant';
import {
  provideTnFormFieldDismissibleErrors,
  provideTnFormFieldErrors,
} from 'app/core/providers/tn-form-field-errors.provider';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockEntitlements } from 'app/core/testing/utils/mock-entitlements.utils';
import { ApiErrorName } from 'app/enums/api.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { JobState } from 'app/enums/job-state.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { ServiceStatus } from 'app/enums/service-status.enum';
import { helptextSharingSmb } from 'app/helptext/sharing';
import { Group } from 'app/interfaces/group.interface';
import { Service } from 'app/interfaces/service.interface';
import {
  FcpSmbShare,
  LegacySmbShareOptions,
  SmbSharePurpose,
  SmbShare,
} from 'app/interfaces/smb-share.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxGroupChipsHarness } from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { RestartSmbDialog } from 'app/pages/sharing/smb/smb-form/restart-smb-dialog/restart-smb-dialog.component';
import { SmbUsersWarningComponent } from 'app/pages/sharing/smb/smb-form/smb-users-warning/smb-users-warning.component';
import { EntitlementsService } from 'app/services/entitlements.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { PathConsumer } from 'app/services/path-conflicts/path-conflicts.service';
import { UserService } from 'app/services/user.service';
import { AppState } from 'app/store';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { selectServices } from 'app/store/services/services.selectors';
import { selectIsEnterprise } from 'app/store/system-info/system-info.selectors';
import { SmbFormComponent } from './smb-form.component';

/**
 * A `tn-form-field` found by its label, to reach the control inside with that control's own harness.
 * `[formField]` leaves no `formControlName` attribute to select a control by.
 */
class LabelledFieldHarness extends ContentContainerComponentHarness {
  static readonly hostSelector = 'tn-form-field';

  private label = this.locatorForOptional('.tn-form-field-label');

  static with(label: string): HarnessPredicate<LabelledFieldHarness> {
    return new HarnessPredicate(LabelledFieldHarness, {})
      .add(`label "${label}"`, async (harness) => (await harness.getLabel()) === label);
  }

  async getLabel(): Promise<string> {
    const label = await this.label();
    return label ? (await label.text()).replace(/\s*\*\s*$/, '').trim() : '';
  }
}

/** The label each field renders, by the model key the spec names it with. */
const fieldLabels: Record<string, string> = {
  name: helptextSharingSmb.nameLabel,
  comment: helptextSharingSmb.commentLabel,
  path_suffix: helptextSharingSmb.pathSuffixLabel,
  auxsmbconf: helptextSharingSmb.auxsmbconfLabel,
  vuid: 'VUID',
  dataset_naming_schema: helptextSharingSmb.datasetNamingSchemaLabel,
  grace_period: helptextSharingSmb.gracePeriodLabel,
  auto_quota: helptextSharingSmb.autoQuotaLabel,
  timemachine_quota: helptextSharingSmb.timemachineQuotaLabel,
  remote_path: 'Remote Paths',
  hostsallow: helptextSharingSmb.hostsallowLabel,
  hostsdeny: helptextSharingSmb.hostsdenyLabel,
  watch_list: 'Watch List',
  ignore_list: 'Ignore List',
};

/** Checkboxes carry their own label rather than the field's. */
const checkboxLabels: Record<string, string> = {
  enabled: helptextSharingSmb.enabledLabel,
  readonly: helptextSharingSmb.readOnlyLabel,
  browsable: helptextSharingSmb.browsableLabel,
  access_based_share_enumeration: helptextSharingSmb.abeLabel,
  acl: helptextSharingSmb.aclLabel,
  guestok: helptextSharingSmb.guestokLabel,
  home: helptextSharingSmb.homeLabel,
  timemachine: helptextSharingSmb.timemachineLabel,
  afp: helptextSharingSmb.afpLabel,
  shadowcopy: helptextSharingSmb.shadowcopyLabel,
  recyclebin: helptextSharingSmb.recyclebinLabel,
  aapl_name_mangling: helptextSharingSmb.aaplNameManglingLabel,
  durablehandle: helptextSharingSmb.durablehandleLabel,
  fsrvp: helptextSharingSmb.fsrvpLabel,
  auto_snapshot: 'Auto Snapshot',
  auto_dataset_creation: helptextSharingSmb.autoDatasetCreationLabel,
  enable: 'Enable Logging',
};

// `MockComponent(SmbUsersWarningComponent)` deep-mocks that child's import graph, which now
// includes `tn-banner` — and that mock leaks onto the banner this form renders itself.
ngMocks.globalKeep(TnBannerComponent);

describe('SmbFormComponent', () => {
  const existingShare = {
    id: 1,
    purpose: SmbSharePurpose.DefaultShare,
    name: 'ds222',
    path: '/mnt/pool123/ds222',
    locked: false,
    readonly: true,
    browsable: true,
    access_based_share_enumeration: true,
    enabled: true,
    comment: 'Description',
    audit: {
      enable: false,
      watch_list: [] as string[],
      ignore_list: [] as string[],
    },
    options: {
      aapl_name_mangling: true,
    },
  } as SmbShare;
  const existingShareEntry = existingShare as unknown as WebUiQueryEntity<'sharing.smb.query'>;

  let spectator: Spectator<SmbFormComponent>;
  let loader: HarnessLoader;
  let api: ApiService;
  let mockStore$: MockStore<AppState>;
  let store$: Store<AppState>;

  /** Every validation message the form's `tn-form-errors` are currently rendering, joined. */
  const getErrorText = (): string => spectator.queryAll('tn-form-errors .tn-form-errors')
    .map((element) => element.textContent?.trim() ?? '')
    .filter(Boolean)
    .join('\n');

  const getField = (name: string): Promise<LabelledFieldHarness> => {
    return loader.getHarness(LabelledFieldHarness.with(fieldLabels[name]));
  };
  const getFields = (name: string): Promise<LabelledFieldHarness[]> => {
    return loader.getAllHarnesses(LabelledFieldHarness.with(fieldLabels[name]));
  };
  const getTnInput = async (name: string): Promise<TnInputHarness> => {
    return (await getField(name)).getHarness(TnInputHarness);
  };
  const getTnCheckbox = (name: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label: checkboxLabels[name] }),
  );
  const getTnCheckboxes = (name: string): Promise<TnCheckboxHarness[]> => loader.getAllHarnesses(
    TnCheckboxHarness.with({ label: checkboxLabels[name] }),
  );
  // Purpose is the form's only select.
  const getTnSelect = (_: 'purpose'): Promise<TnSelectHarness> => loader.getHarness(TnSelectHarness);
  const getTnChipInput = async (name: string): Promise<TnChipInputHarness> => {
    return (await getField(name)).getHarness(TnChipInputHarness);
  };
  // Path is the form's only file picker.
  const getPathPicker = (): Promise<TnFilePickerHarness> => loader.getHarness(TnFilePickerHarness);

  // The audit Watch/Ignore lists are `ix-group-chips`; its own harness reaches the chip input nested inside.
  const getGroupChips = async (name: 'watch_list' | 'ignore_list'): Promise<IxGroupChipsHarness> => {
    return (await getField(name)).getHarness(IxGroupChipsHarness);
  };
  // tn-select fires a value change even when re-selecting the currently displayed option,
  // which re-runs the purpose presets and wipes edit-loaded values. Mirror the Material
  // dedupe by only selecting when the displayed purpose actually differs.
  const selectPurpose = async (label: string): Promise<void> => {
    const select = await getTnSelect('purpose');
    if ((await select.getDisplayText()) !== label) {
      await select.selectOption(label);
    }
  };
  const setTnCheckbox = async (name: string, value: boolean): Promise<void> => {
    const checkbox = await getTnCheckbox(name);
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  };

  const createComponent = createComponentFactory({
    component: SmbFormComponent,
    imports: [
      MockComponent(SmbUsersWarningComponent),
    ],
    providers: [
      mockAuth(),
      mockEntitlements(),
      mockApi([
        mockCall('sharing.smb.path_compatibility_checks', {}),
        mockQuery('group.query', [{ id: 1, group: 'test', builtin: false }] as WebUiQueryEntity<'group.query'>[]),
        mockQuery('user.query', []),
        mockCall('sharing.smb.create', { ...existingShareEntry }),
        mockCall('sharing.smb.update', { ...existingShareEntry }),
        mockCall('sharing.smb.share_precheck', null),
        mockQuery('sharing.smb.query', [
          { ...existingShareEntry },
        ]),
        mockCall('filesystem.stat', {
          acl: true,
        } as CallResponse<WebUiApiDirectory, 'filesystem.stat'>),
        mockJob('service.control', { state: JobState.Success }),
      ]),
      mockProvider(Router),
      mockProvider(LoaderService),
      mockProvider(FilesystemService, {
        getTopLevelDatasetsNodes: jest.fn(() => {
          return of([
            {
              path: '/mnt/pool',
              name: 'pool',
            },
          ]);
        }),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(true),
        })),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        info: jest.fn(() => of(true)),
      }),
      mockProvider(SnackbarService),
      // Mocks the services `<ix-form>` injects, and zeroes the min-feedback hold so a
      // successful close stays synchronous.
      ...ixFormTestingProviders(),
      provideMockStore({
        selectors: [{
          selector: selectServices,
          value: [],
        },
        {
          selector: selectIsEnterprise,
          value: true,
        }],
      }),
      provideTnFormFieldErrors(),
      provideTnFormFieldDismissibleErrors(),
    ],
  });

  /** `beforeInit` runs before the form first renders, for mocks the form must see from the start. */
  async function setupTest(share?: Partial<SmbShare>, beforeInit?: () => void): Promise<void> {
    spectator = createComponent({
      props: {
        smbShareData: {
          existingSmbShare: share
            ? { ...existingShare, ...share }
            : null,
        },
      },
      detectChanges: false,
    });
    beforeInit?.();
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    mockStore$ = spectator.inject(MockStore);
    api = spectator.inject(ApiService);

    // The Advanced/Basic toggle is rendered by the side-panel host from `footerActions`;
    // only invoke it when it currently offers to reveal the advanced section.
    const [toggleAdvanced] = spectator.component.footerActions;
    if (toggleAdvanced.label === 'Advanced Options') {
      toggleAdvanced.onClick();
      spectator.detectChanges();
    }
    await spectator.fixture.whenStable();
  }

  /**
   * Applies the migrated tn-* and remaining ix-* common fields used across create/update payloads.
   * `Path` is a tn-file-picker; the rest are tn-* controls driven via their harnesses.
   */
  async function applyCommonValues(): Promise<void> {
    const pathControl = await getPathPicker();
    await withDebounces(() => pathControl.setValue('/mnt/pool123/ds222'));
    await setName('Default');
    await (await getTnInput('comment')).setValue('Description');
    await setTnCheckbox('enabled', true);
    await setTnCheckbox('readonly', true);
    await setTnCheckbox('browsable', true);
    await setTnCheckbox('access_based_share_enumeration', true);
    await setTnCheckbox('enable', false);
  }

  /**
   * Runs a harness action under fake timers, then lets the form's debounces elapse: the strip-ACL check
   * (100ms) and the name's async validator (SmbValidationService, 300ms). whenStable() does not wait
   * for timers, so without this the form is still PENDING when the test reads or submits it.
   */
  async function withDebounces(action: () => Promise<void>): Promise<void> {
    jest.useFakeTimers();
    try {
      let isDone = false;
      const result = action().finally(() => {
        isDone = true;
      });
      while (!isDone) {
        await jest.advanceTimersByTimeAsync(10);
      }
      await result;
      // Debounces chain here: the path's strip-ACL check, then the name the path sets and that name's own
      // check. Run timers until none are left rather than guessing how long the chain is.
      let rounds = 0;
      do {
        await jest.advanceTimersByTimeAsync(100);
        rounds++;
      } while (jest.getTimerCount() > 0 && rounds < 100);
    } finally {
      jest.useRealTimers();
    }
    await spectator.fixture.whenStable();
  }

  async function setName(name: string): Promise<void> {
    await withDebounces(async () => (await getTnInput('name')).setValue(name));
  }

  /** The side-panel host's footer Save drives the form through `submit()`. */
  async function clickSave(): Promise<void> {
    spectator.component.submit();
    await spectator.fixture.whenStable();
  }

  describe('legacy share', () => {
    beforeEach(async () => {
      await setupTest({ purpose: SmbSharePurpose.LegacyShare });

      await selectPurpose('Legacy Share');
    });

    it('should show confirmation warning when afp is checked', async () => {
      const afpCheckbox = await getTnCheckbox('afp');
      await afpCheckbox.check();
      expect(spectator.inject(DialogService).confirm).toHaveBeenLastCalledWith({
        title: helptextSharingSmb.afpWarningTitle,
        message: helptextSharingSmb.afpWarningMessage,
        hideCheckbox: false,
        buttonText: helptextSharingSmb.afpDialogButton,
        hideCancel: false,
      });
    });

    it('shows a warning when opening Legacy Share for editing', async () => {
      const warning = await loader.getHarness(TnBannerHarness);
      expect(await warning.getText()).toContain(
        'For the best experience, we recommend choosing a modern SMB share purpose instead of the legacy option.',
      );
    });

    it('should show restart dialog when save is clicked with any changes', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      mockStore$.overrideSelector(selectServices, [{
        id: 4,
        service: ServiceName.Cifs,
        enable: true,
        state: ServiceStatus.Running,
      } as Service]);

      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/new'));

      await clickSave();

      expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(RestartSmbDialog);

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        helptextSharingSmb.restartedSmbDialog.message,
      );
    });

    it('should not restart service when user clicks No in restart dialog', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const tnDialog = spectator.inject(TnDialog);
      tnDialog.open = jest.fn(() => ({
        closed: of(false),
      })) as unknown as typeof tnDialog.open;

      mockStore$.overrideSelector(selectServices, [{
        id: 4,
        service: ServiceName.Cifs,
        enable: true,
        state: ServiceStatus.Running,
      } as Service]);

      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/new'));

      await clickSave();

      expect(tnDialog.open).toHaveBeenCalledWith(RestartSmbDialog);
      // The wrapper still shows its own "SMB share updated" success toast, but the
      // service-restart toast must not appear when the user declines the restart.
      expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalledWith(
        helptextSharingSmb.restartedSmbDialog.message,
      );
    });

    it('should show strip acl warning if acl is trivial when path changes', async () => {
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool2/ds22'));

      // Wait for path change to be processed and ACL checkbox to appear
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      const aclCheckbox = await getTnCheckbox('acl');
      await aclCheckbox.uncheck();

      expect(spectator.inject(DialogService).confirm).toHaveBeenLastCalledWith({
        title: helptextSharingSmb.stripACLDialog.title,
        message: helptextSharingSmb.stripACLDialog.message,
        hideCheckbox: true,
        buttonText: helptextSharingSmb.stripACLDialog.button,
        hideCancel: true,
      });
    });
  });

  describe('creating share of each type', () => {
    beforeEach(async () => {
      await setupTest();
      jest.spyOn(console, 'warn').mockImplementation();
    });

    it('creates default share', async () => {
      await selectPurpose('Default Share');
      await applyCommonValues();
      await (await getTnCheckbox('aapl_name_mangling')).check();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [{
        purpose: SmbSharePurpose.DefaultShare,
        name: 'Default',
        path: '/mnt/pool123/ds222',
        enabled: true,
        comment: 'Description',
        readonly: true,
        browsable: true,
        access_based_share_enumeration: true,
        audit: {
          enable: false,
          ignore_list: [],
          watch_list: [],
        },
        options: {
          aapl_name_mangling: true,
          hostsallow: [],
          hostsdeny: [],
        },
      }, { force_path_conflicts: false }]);
    });

    describe('path used by another consumer', () => {
      beforeEach(async () => {
        spectator.inject(MockApiService).mockCall('sharing.smb.path_compatibility_checks', {
          '/mnt/pool123/ds222': [
            {
              service: 'container', id: 1, name: 'c1', path: '/mnt/pool123/ds222',
            } as PathConsumer,
          ],
        });
        await selectPurpose('Default Share');
        await applyCommonValues();
      });

      it('creates the share with force_path_conflicts once the user accepts the conflict', async () => {
        const dialog = spectator.inject(DialogService);
        jest.mocked(dialog.confirm).mockClear().mockReturnValueOnce(of(true));

        await clickSave();

        expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Path Used Elsewhere' }));
        expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
          expect.objectContaining({ path: '/mnt/pool123/ds222' }),
          { force_path_conflicts: true },
        ]);
      });

      it('does not create the share when the user cancels', async () => {
        const dialog = spectator.inject(DialogService);
        jest.mocked(dialog.confirm).mockClear().mockReturnValueOnce(of(false));

        await clickSave();

        expect(dialog.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Path Used Elsewhere' }));
        expect(api.call).not.toHaveBeenCalledWith('sharing.smb.create', expect.anything());
      });
    });

    it('creates time machine share', async () => {
      await selectPurpose('Time Machine Share');
      await applyCommonValues();
      const timeMachineQuota = await getTnInput('timemachine_quota');
      await timeMachineQuota.setValue('10G');
      await (await getTnInput('vuid')).setValue('08e00781-18ac-4c6c-bfeb-9c1c504ea0d7');
      await (await getTnCheckbox('auto_snapshot')).check();
      await (await getTnCheckbox('auto_dataset_creation')).check();
      await (await getTnInput('dataset_naming_schema')).setValue('%u');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.TimeMachineShare,
          options: {
            timemachine_quota: 10 * GiB,
            vuid: '08e00781-18ac-4c6c-bfeb-9c1c504ea0d7',
            auto_snapshot: true,
            auto_dataset_creation: true,
            dataset_naming_schema: '%u',
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates Multi-Protocol share', async () => {
      await selectPurpose('Multi-Protocol Share');
      await applyCommonValues();
      await (await getTnCheckbox('aapl_name_mangling')).check();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.MultiProtocolShare,
          options: {
            aapl_name_mangling: true,
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates Time Locked share', async () => {
      await selectPurpose('Time Locked Share');
      await applyCommonValues();
      await (await getTnInput('grace_period')).setValue('900');
      await (await getTnCheckbox('aapl_name_mangling')).check();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.TimeLockedShare,
          options: {
            grace_period: 900,
            aapl_name_mangling: true,
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates Private Datasets share', async () => {
      await selectPurpose('Private Datasets Share');
      await applyCommonValues();
      await (await getTnInput('dataset_naming_schema')).setValue('%u');
      await (await getTnInput('auto_quota')).setValue('20');
      await (await getTnCheckbox('aapl_name_mangling')).check();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.PrivateDatasetsShare,
          options: {
            dataset_naming_schema: '%u',
            auto_quota: 20,
            aapl_name_mangling: true,
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates External share', async () => {
      await selectPurpose('External Share');
      await setName('Default');
      await (await getTnInput('comment')).setValue('Description');
      await setTnCheckbox('enabled', true);
      await (await getTnChipInput('remote_path')).addChip('192.168.0.1\\SHARE');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.ExternalShare,
          options: {
            remote_path: ['192.168.0.1\\SHARE'],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates Veeam Repository share', async () => {
      await selectPurpose('Veeam Repository Share');
      await applyCommonValues();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.VeeamRepositoryShare,
          options: {
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('creates FCP (Final Cut Pro Storage Share) share', async () => {
      await selectPurpose('Final Cut Pro Storage Share');
      await applyCommonValues();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.FcpShare,
          name: 'Default',
          path: '/mnt/pool123/ds222',
          enabled: true,
          comment: 'Description',
          readonly: true,
          browsable: true,
          access_based_share_enumeration: true,
          audit: {
            enable: false,
            ignore_list: [],
            watch_list: [],
          },
          options: {
            aapl_name_mangling: true,
            hostsallow: [],
            hostsdeny: [],
          },
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('sends hosts allow and deny values when specified', async () => {
      await selectPurpose('Default Share');
      await applyCommonValues();
      const hostsAllow = await getTnChipInput('hostsallow');
      await hostsAllow.addChip('192.168.1.0/24');
      await hostsAllow.addChip('10.0.0.1');
      await (await getTnChipInput('hostsdeny')).addChip('172.16.0.0/16');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.DefaultShare,
          options: expect.objectContaining({
            hostsallow: ['192.168.1.0/24', '10.0.0.1'],
            hostsdeny: ['172.16.0.0/16'],
          }),
        }),
        { force_path_conflicts: false },
      ]);
    });
  });

  describe('Time Machine quota', () => {
    it('reads a unitless quota as MiB', async () => {
      await setupTest();
      jest.spyOn(console, 'warn').mockImplementation();

      await selectPurpose('Time Machine Share');
      await applyCommonValues();
      await (await getTnInput('timemachine_quota')).setValue('10');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          options: expect.objectContaining({ timemachine_quota: 10 * MiB }),
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('re-submits an existing quota unchanged when the field is not edited', async () => {
      // A stored quota is shown in a unit that states it exactly — '1500 MiB', not the
      // natural-unit '1.46 GiB', which denotes ~5 MB less than the share actually has.
      // So an untouched resubmit sends back the byte count that was read.
      await setupTest({
        purpose: SmbSharePurpose.TimeMachineShare,
        options: { timemachine_quota: 1500 * MiB },
      });
      jest.spyOn(console, 'warn').mockImplementation();

      expect(await (await getTnInput('timemachine_quota')).getValue()).toBe('1500 MiB');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.update', [
        1,
        expect.objectContaining({
          options: expect.objectContaining({ timemachine_quota: 1500 * MiB }),
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('submits an edited quota as the exact byte count that was typed', async () => {
      // An edited quota is submitted as the exact bytes the typed text denotes, and
      // the text left on screen still denotes them: '1500M' tidies to '1500 MiB', not
      // to a '1.46 GiB' that would mean 1_567_663_063 — ~5 MB short of what is saved.
      await setupTest({
        purpose: SmbSharePurpose.TimeMachineShare,
        options: { timemachine_quota: 10 * GiB },
      });
      jest.spyOn(console, 'warn').mockImplementation();

      const quota = await getTnInput('timemachine_quota');
      await quota.setValue('1500M');
      await quota.blur();

      expect(await quota.getValue()).toBe('1500 MiB');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.update', [
        1,
        expect.objectContaining({
          options: expect.objectContaining({ timemachine_quota: 1500 * MiB }),
        }),
        { force_path_conflicts: false },
      ]);
    });
  });

  describe('edit default share', () => {
    beforeEach(async () => {
      await setupTest({ purpose: SmbSharePurpose.DefaultShare });

      await selectPurpose('Default Share');
    });

    it('shows values of existing share when editing', async () => {
      expect(await (await getTnSelect('purpose')).getDisplayText()).toBe('Default Share');
      expect(await (await getTnInput('name')).getValue()).toBe('ds222');
      expect(await (await getTnInput('comment')).getValue()).toBe('Description');
      expect(await (await getTnCheckbox('enabled')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('readonly')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('browsable')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('access_based_share_enumeration')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('enable')).isChecked()).toBe(false);
      expect(await (await getTnChipInput('hostsallow')).getChips()).toEqual([]);
      expect(await (await getTnChipInput('hostsdeny')).getChips()).toEqual([]);
      expect(await (await getTnCheckbox('aapl_name_mangling')).isChecked()).toBe(true);

      const pathControl = await getPathPicker();
      expect(await pathControl.getValue()).toBe('/mnt/pool123/ds222');
    });

    it('should show warning if aaple_name_mangling value changes when editing', async () => {
      const aaplNameManglingCheckbox = await getTnCheckbox('aapl_name_mangling');

      if ((existingShare.options as LegacySmbShareOptions).aapl_name_mangling) {
        await aaplNameManglingCheckbox.uncheck();
      } else {
        await aaplNameManglingCheckbox.check();
      }
      expect(spectator.inject(DialogService).confirm).toHaveBeenNthCalledWith(1, {
        title: helptextSharingSmb.manglingDialog.title,
        message: helptextSharingSmb.manglingDialog.message,
        hideCheckbox: true,
        buttonText: helptextSharingSmb.manglingDialog.action,
        hideCancel: true,
      });
    });

    it('should not show warning if aaple_name_mangling value is unchanged when editing', async () => {
      await setTnCheckbox(
        'aapl_name_mangling',
        (existingShare.options as LegacySmbShareOptions).aapl_name_mangling,
      );

      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalled();
    });
  });

  describe('edit share with legacy audit logging', () => {
    beforeEach(async () => {
      await setupTest({
        purpose: SmbSharePurpose.DefaultShare,
        audit: {
          enable: true,
          watch_list: [],
          ignore_list: [],
        },
      });
    });

    it('disables save when audit logging has no groups', async () => {
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('edit share whose audit group was deleted', () => {
    it('saves the share as loaded, without flagging a group the user did not edit', async () => {
      await setupTest({
        purpose: SmbSharePurpose.DefaultShare,
        audit: {
          enable: true,
          watch_list: ['deleted_group'],
          ignore_list: [],
        },
        // An empty result is what the directory reads as "no such group".
      }, () => spectator.inject(MockApiService).mockQuery('group.query', []));

      // Past the existence check's 300ms debounce, had it started.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      const watchListField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Watch List' }));
      expect(await watchListField.hasError()).toBe(false);
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('edit FCP share', () => {
    it('shows aapl_name_mangling checkbox as checked and disabled for FCP share', async () => {
      await setupTest({
        purpose: SmbSharePurpose.FcpShare,
        options: { aapl_name_mangling: true },
      } as FcpSmbShare);

      const checkbox = await getTnCheckbox('aapl_name_mangling');

      expect(await checkbox.isChecked()).toBe(true);
      expect(await checkbox.isDisabled()).toBe(true);
    });

    it('does not show aapl_name_mangling checkbox for purposes that do not support it', async () => {
      // Test External Share which doesn't include aapl_name_mangling in its preset
      await setupTest({
        purpose: SmbSharePurpose.ExternalShare,
      } as SmbShare);

      const checkboxes = await getTnCheckboxes('aapl_name_mangling');

      expect(checkboxes).toHaveLength(0);
    });

    it('disables aapl_name_mangling checkbox for FCP purpose', async () => {
      await setupTest();

      // Start with Default Share - checkbox should be enabled
      await selectPurpose('Default Share');
      spectator.detectChanges();
      let checkbox = await getTnCheckbox('aapl_name_mangling');
      expect(await checkbox.isDisabled()).toBe(false);

      // Switch to FCP - checkbox should be checked and disabled
      await selectPurpose('Final Cut Pro Storage Share');
      spectator.detectChanges();
      checkbox = await getTnCheckbox('aapl_name_mangling');
      expect(await checkbox.isChecked()).toBe(true);
      expect(await checkbox.isDisabled()).toBe(true);

      // Switch back to Default - checkbox should be enabled again
      await selectPurpose('Default Share');
      spectator.detectChanges();
      checkbox = await getTnCheckbox('aapl_name_mangling');
      expect(await checkbox.isDisabled()).toBe(false);
    });
  });

  describe('smb form operations (default share)', () => {
    beforeEach(async () => {
      await setupTest();
      store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');

      await selectPurpose('Default Share');
    });

    it('toggle between Basic/Advanced fields when corresponding buttons are pressed', async () => {
      // Start with advanced options visible because we opened it in beforeEach
      expect(await (await getTnSelect('purpose')).getDisplayText()).toBe('Default Share');
      const pathControl = await getPathPicker();
      expect(pathControl).toBeTruthy();
      expect(await getTnInput('name')).toBeTruthy();
      expect(await getTnInput('comment')).toBeTruthy();
      expect(await getTnCheckbox('enabled')).toBeTruthy();
      expect(await getTnCheckbox('readonly')).toBeTruthy();
      expect(await getTnCheckbox('browsable')).toBeTruthy();
      expect(await getTnCheckbox('access_based_share_enumeration')).toBeTruthy();
      expect(await getTnChipInput('hostsallow')).toBeTruthy();
      expect(await getTnChipInput('hostsdeny')).toBeTruthy();
      expect(await getTnCheckbox('enable')).toBeTruthy();
      expect(await getTnCheckbox('aapl_name_mangling')).toBeTruthy();

      const [basicOptions] = spectator.component.footerActions;
      expect(basicOptions.label).toBe('Basic Options');
      basicOptions.onClick();
      spectator.detectChanges();

      // Advanced-only controls are gone after switching to Basic Options.
      expect(await getTnCheckboxes('readonly')).toHaveLength(0);
      expect(await getTnCheckboxes('access_based_share_enumeration')).toHaveLength(0);
      expect(await getTnCheckboxes('aapl_name_mangling')).toHaveLength(0);
      expect(await getFields('hostsallow')).toHaveLength(0);

      // Basic controls remain.
      expect(await getTnSelect('purpose')).toBeTruthy();
      expect(await getTnInput('name')).toBeTruthy();
      expect(await getTnInput('comment')).toBeTruthy();
      expect(await getTnCheckbox('enabled')).toBeTruthy();
    });

    it('sets the correct options array for purpose field', async () => {
      const purposeSelect = await getTnSelect('purpose');
      await purposeSelect.open();
      const optionLabels = await purposeSelect.getOptions();
      expect(optionLabels).toEqual([
        'Default Share',
        'Time Machine Share',
        'Multi-Protocol Share',
        'Time Locked Share',
        'Private Datasets Share',
        'External Share',
        'Veeam Repository Share',
        'Final Cut Pro Storage Share',
      ]);
    });

    it('omits Veeam Repository Share when the system is not entitled to SMB_BLOCK_CLONING', async () => {
      const entitled$ = jest.spyOn(spectator.inject(EntitlementsService), 'entitled$').mockReturnValue(of(false));
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      const purposeSelect = await getTnSelect('purpose');
      await purposeSelect.open();

      expect(entitled$).toHaveBeenCalledWith(EntitlementFeature.SmbBlockCloning);
      expect(await purposeSelect.getOptions()).not.toContain('Veeam Repository Share');
    });

    it('should autofill name from path if name is empty', async () => {
      // Verify name is initially empty
      expect(spectator.component.form.name().value()).toBeFalsy();
      expect(spectator.component.form.name().dirty()).toBeFalsy();

      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool2/ds22'));

      // Wait for debounced changes to trigger autofill
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Form control should be updated
      expect(spectator.component.form.name().value()).toBe('ds22');
    });

    it('should dispatch', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      mockStore$.overrideSelector(selectServices, [{
        id: 4,
        service: ServiceName.Cifs,
        enable: false,
        state: ServiceStatus.Stopped,
      } as Service]);
      mockStore$.refreshState();

      await applyCommonValues();
      await clickSave();

      expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }));
    });

    it('should change purpose to External when path contains IP address/share format', async () => {
      const pathControl = await getPathPicker();
      const purposeControl = await getTnSelect('purpose');

      // Initially should be Default Share
      expect(await purposeControl.getDisplayText()).toBe('Default Share');

      // Set IP address path format
      await withDebounces(() => pathControl.setValue('192.168.0.200\\SHARE'));

      // Wait for debounced changes to trigger
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();

      // Purpose should now be External Share
      expect(await (await getTnSelect('purpose')).getDisplayText()).toBe('External Share');
    });

    it('should change purpose to External when path starts with EXTERNAL prefix', async () => {
      const pathControl = await getPathPicker();
      const purposeControl = await getTnSelect('purpose');

      expect(await purposeControl.getDisplayText()).toBe('Default Share');

      await withDebounces(() => pathControl.setValue('EXTERNAL:192.168.0.200\\SHARE'));

      // Wait for debounced changes to trigger
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();

      expect(await (await getTnSelect('purpose')).getDisplayText()).toBe('External Share');
    });

    it('should change purpose to External when path starts with EXTERNAL only', async () => {
      const pathControl = await getPathPicker();
      const purposeControl = await getTnSelect('purpose');

      expect(await purposeControl.getDisplayText()).toBe('Default Share');

      await withDebounces(() => pathControl.setValue('external:'));

      // Wait for debounced changes to trigger
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();

      expect(await (await getTnSelect('purpose')).getDisplayText()).toBe('External Share');
    });
  });

  describe('smb validation', () => {
    beforeEach(() => {
      spectator = createComponent();
      api = spectator.inject(ApiService);
      spectator.inject(MockApiService).mockCallError('sharing.smb.share_precheck', {
        reason: '[EEXIST] sharing.smb.share_precheck.name: Share with this name already exists. [EINVAL] sharing.smb.share_precheck: TrueNAS server must be joined to a directory service or have at least one local SMB user before creating an SMB share.',
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
      mockStore$ = spectator.inject(MockStore);
      store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');
    });

    it('should have error for duplicate share name', async () => {
      await setName('ds222');

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      const nameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }));
      expect(await nameField.getErrorMessage()).toContain('Share with this name already exists');
    });

    it('should have a component for warning user about missing SMB users', () => {
      const warningComponent = spectator.query(SmbUsersWarningComponent);
      expect(warningComponent).toBeTruthy();
    });
  });

  describe('handle error', () => {
    beforeEach(() => {
      spectator = createComponent();
      api = spectator.inject(ApiService);
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    async function fillAndSave(): Promise<void> {
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/ds222'));
      await setName('test-share');
      await selectPurpose('Default Share');

      await clickSave();
      spectator.detectChanges();
      await spectator.fixture.whenStable();
    }

    it('sends an error that is not a validation error to the form error handler', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      spectator.inject(MockApiService).mockCallError('sharing.smb.create', {
        reason: '[EINVAL] sharingsmb_create.afp: Apple SMB2/3 protocol extension support is required by this parameter.',
      });
      const handleValidationErrors = jest.spyOn(spectator.inject(SignalFormErrors, true), 'handleValidationErrors');

      await fillAndSave();

      expect(handleValidationErrors).toHaveBeenCalledTimes(1);
      expect(await getTnCheckboxes('readonly')).toHaveLength(0);
    });

    it('opens Advanced Settings and shows a validation error under the advanced field it names', async () => {
      const message = 'Name mangling cannot be changed for this share.';
      spectator.inject(MockApiService).mockCallError('sharing.smb.create', {
        errname: ApiErrorName.Validation,
        reason: message,
        extra: [['sharingsmb_create.options.aapl_name_mangling', message]],
      });
      // Starts in basic mode — advanced-only controls are absent.
      expect(await getTnCheckboxes('aapl_name_mangling')).toHaveLength(0);

      await fillAndSave();
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      expect(await getTnCheckbox('aapl_name_mangling')).toBeTruthy();
      const errors = spectator.component.form.aapl_name_mangling().errors();
      expect(errors.map((error) => error.message)).toEqual([message]);
    });
  });

  describe('External share to Default share transition', () => {
    it('should not show warning when changing from External share to another purpose', async () => {
      // Set up an External share that doesn't support aapl_name_mangling
      await setupTest({
        purpose: SmbSharePurpose.ExternalShare,
        options: { remote_path: ['EXTERNAL:192.168.1.100\\share'] },
      });

      // Change to a share type that supports aapl_name_mangling
      await selectPurpose('Default Share');

      // Wait for the form to update and render the new fields
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Change the aapl_name_mangling value
      const aaplNameManglingCheckbox = await getTnCheckbox('aapl_name_mangling');
      await aaplNameManglingCheckbox.check();

      // Mangle warning should NOT be shown since External shares don't support this field
      // Check that the manglingDialog specifically was not called
      const dialogService = spectator.inject(DialogService);
      const confirmCalls = (dialogService.confirm as jest.Mock).mock.calls as { message: string }[][];

      const manglingDialogCall = confirmCalls.find(
        (call) => call?.[0]?.message === helptextSharingSmb.manglingDialog.message,
      );

      expect(manglingDialogCall).toBeUndefined();
    });
  });


  describe('ACL strip warning scope', () => {
    it('should show ACL strip warning only for Legacy shares', async () => {
      await setupTest({
        purpose: SmbSharePurpose.LegacyShare,
      });

      await selectPurpose('Legacy Share');

      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool2/ds22'));

      // Wait for path change to be processed
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 100);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      const aclCheckbox = await getTnCheckbox('acl');
      await aclCheckbox.uncheck();

      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
        title: helptextSharingSmb.stripACLDialog.title,
        message: helptextSharingSmb.stripACLDialog.message,
        hideCheckbox: true,
        buttonText: helptextSharingSmb.stripACLDialog.button,
        hideCancel: true,
      });
    });

    it('should not show ACL strip warning for non-Legacy shares', async () => {
      await setupTest({
        purpose: SmbSharePurpose.DefaultShare,
      });

      await selectPurpose('Default Share');

      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool2/ds22'));

      // Default shares don't have ACL checkbox, so this simulates the scenario
      spectator.detectChanges();

      expect(spectator.inject(DialogService).confirm).not.toHaveBeenCalledWith(
        expect.objectContaining({
          title: helptextSharingSmb.stripACLDialog.title,
        }),
      );
    });
  });

  describe('ACL configuration dialog scope', () => {
    it('should process new shares without errors', async () => {
      await setupTest(); // New share

      // Verify form processes successfully for new shares
      await selectPurpose('Default Share');

      expect(spectator.component.isNew).toBe(true);
    });

    it('should recognize existing shares correctly', async () => {
      await setupTest({
        purpose: SmbSharePurpose.DefaultShare,
      });

      // Verify form recognizes this as an existing share
      await selectPurpose('Default Share');

      expect(spectator.component.isNew).toBe(false);
    });
  });

  describe('Auto quota default value', () => {
    it('should set auto_quota to 0 when Private Datasets purpose is selected', async () => {
      await setupTest();

      await selectPurpose('Private Datasets Share');

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      expect(await (await getTnInput('auto_quota')).getNumericValue()).toBe(0);
    });

    it('should not override existing auto_quota value', async () => {
      await setupTest({
        purpose: SmbSharePurpose.PrivateDatasetsShare,
        options: { auto_quota: 50 },
      });

      await selectPurpose('Private Datasets Share');

      expect(await (await getTnInput('auto_quota')).getNumericValue()).toBe(50);
    });
  });

  describe('audit logging validation', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('should disable save button when audit logging is enabled without groups', async () => {
      // Fill in required fields first
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // User should see save button disabled due to validation error
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('should enable save button when group is added to watch list', async () => {
      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify save button is initially disabled
      expect(spectator.component.canSubmit()).toBe(false);

      // Add a group to watch list
      const watchListChips = await getGroupChips('watch_list');
      // The group's existence check is debounced.
      await withDebounces(() => watchListChips.addChip('test'));

      // User should now see save button enabled
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('should enable save button when group is added to ignore list', async () => {
      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify save button is initially disabled
      expect(spectator.component.canSubmit()).toBe(false);

      // Add a group to ignore list
      const ignoreListChips = await getGroupChips('ignore_list');
      // The group's existence check is debounced.
      await withDebounces(() => ignoreListChips.addChip('test'));

      // User should now see save button enabled
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('should enable save button when audit logging is disabled', async () => {
      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify save button is initially disabled
      expect(spectator.component.canSubmit()).toBe(false);

      // Disable audit logging
      await (await getTnCheckbox('enable')).uncheck();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // User should now see save button enabled
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('should display error message when audit logging is enabled without groups', async () => {
      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error message is displayed
      expect(getErrorText()).toContain('At least one group must be specified');
    });

    it('should re-validate and show error when group is added then removed (reactivity)', async () => {
      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error is initially displayed
      expect(getErrorText()).toContain('At least one group must be specified');

      // Add a group to watch list
      const watchListChips = await getGroupChips('watch_list');
      await watchListChips.addChip('test');

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error is gone
      expect(getErrorText()).toBe('');

      // Remove the group
      await watchListChips.removeChip('test');

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error appears again (validates reactivity)
      expect(getErrorText()).toContain('At least one group must be specified');
    });

    it('should show error when non-existent group is entered in watch list', async () => {
      // An EMPTY result is what the directory reads as "no such group"; a lookup
      // that ERRORS is a transport failure and leaves the name unflagged.
      spectator.inject(MockApiService).mockQuery('group.query', []);

      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Manually add a non-existent group using the form control
      const watchList = spectator.component.form.audit.watch_list;
      watchList().value.set(['nonexistent']);
      watchList().markAsDirty();
      watchList().markAsTouched();

      // Wait for async validation and debounce (300ms)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error message is displayed
      const watchListField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Watch List' }));
      expect(await watchListField.getErrorMessage()).toContain('The following groups do not exist: nonexistent');

      // Verify save button is disabled
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('should show error when non-existent group is entered in ignore list', async () => {
      // An EMPTY result is what the directory reads as "no such group"; a lookup
      // that ERRORS is a transport failure and leaves the name unflagged.
      spectator.inject(MockApiService).mockQuery('group.query', []);

      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Manually add a non-existent group using the form control
      const ignoreList = spectator.component.form.audit.ignore_list;
      ignoreList().value.set(['nonexistent']);
      ignoreList().markAsDirty();
      ignoreList().markAsTouched();

      // Wait for async validation and debounce (300ms)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify error message is displayed
      const ignoreListField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Ignore List' }));
      expect(await ignoreListField.getErrorMessage()).toContain('The following groups do not exist: nonexistent');

      // Verify save button is disabled
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('should pass validation when all entered groups exist', async () => {
      // Mock API to return success for existing groups
      const userService = spectator.inject(UserService);
      jest.spyOn(userService, 'getGroupByNameCached').mockReturnValue(of({
        id: 1,
        gid: 1000,
        name: 'test',
        group: 'test',
        builtin: false,
      } as Group));

      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Add an existing group
      const watchList = spectator.component.form.audit.watch_list;
      watchList().value.set(['test']);
      watchList().markAsDirty();
      watchList().markAsTouched();

      // Wait for async validation and debounce (300ms)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify no error message is displayed
      expect(getErrorText()).toBe('');

      // Verify save button is enabled
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('should disable save button during async validation', async () => {
      // A delayed response, to catch the PENDING state.
      const userService = spectator.inject(UserService) as {
        isGroupInAutocompleteCache: jest.Mock;
        isGroupCachedAsNonExistent: jest.Mock;
      };

      // Fill in required fields and enable audit logging
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/test'));
      await setName('TestShare');
      await selectPurpose('Default Share');
      await (await getTnCheckbox('enable')).check();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Stall the group lookup only now, once the share name's own check has answered.
      const delayedCount$ = new Subject<number>();
      jest.spyOn(spectator.inject(ApiService), 'queryCount').mockReturnValue(delayedCount$.asObservable());
      userService.isGroupInAutocompleteCache = jest.fn(() => false);
      userService.isGroupCachedAsNonExistent = jest.fn(() => false);

      // Add a group to trigger async validation
      const watchList = spectator.component.form.audit.watch_list;
      watchList().value.set(['test']);
      watchList().markAsDirty();
      watchList().markAsTouched();

      // Wait for debounce (300ms + buffer)
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      spectator.detectChanges();

      // Verify save button is disabled while validation is pending
      expect(spectator.component.canSubmit()).toBe(false);

      // Complete the async validation
      delayedCount$.next(1);
      delayedCount$.complete();

      spectator.detectChanges();
      await spectator.fixture.whenStable();

      // Verify save button is now enabled
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('Dataset Naming Schema null value', () => {
    it('should allow null value for dataset_naming_schema when auto_dataset_creation is enabled', async () => {
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();

      await spectator.fixture.whenStable();

      // The harness displays null as empty string in the UI
      expect(await (await getTnInput('dataset_naming_schema')).getValue()).toBe('');
    });

    it('should clear dataset_naming_schema when auto_dataset_creation is disabled', async () => {
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();
      await (await getTnInput('dataset_naming_schema')).setValue('test-schema');

      await spectator.fixture.whenStable();

      await (await getTnCheckbox('auto_dataset_creation')).uncheck();

      await spectator.fixture.whenStable();

      // dataset_naming_schema field is hidden once auto_dataset_creation is off.
      expect(await getFields('dataset_naming_schema')).toHaveLength(0);
    });

    it('should send null to API when dataset_naming_schema is empty', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.TimeMachineShare,
          name: 'time-machine',
          path: '/mnt/pool/time-machine',
          enabled: true,
          options: expect.objectContaining({
            auto_dataset_creation: true,
            dataset_naming_schema: null,
          }),
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('should convert empty string to null when user clears the field', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();
      await (await getTnInput('dataset_naming_schema')).setValue('initial-value');

      await spectator.fixture.whenStable();

      // The tn-input harness can't sendKeys an empty string; clear via the control to
      // mirror the user emptying the field (the component converts '' to null on submit).
      spectator.component.form.dataset_naming_schema().value.set('');
      spectator.detectChanges();

      await spectator.fixture.whenStable();

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          purpose: SmbSharePurpose.TimeMachineShare,
          options: expect.objectContaining({
            dataset_naming_schema: null, // Should be converted to null
          }),
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('should handle toggling auto_dataset_creation on/off/on correctly', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();
      await (await getTnInput('dataset_naming_schema')).setValue('%u');

      await spectator.fixture.whenStable();

      // Disable auto-creation (should clear the field)
      await (await getTnCheckbox('auto_dataset_creation')).uncheck();

      await spectator.fixture.whenStable();
      expect(await getFields('dataset_naming_schema')).toHaveLength(0);

      // Re-enable auto-creation (field should stay null/empty, allowing server defaults)
      await (await getTnCheckbox('auto_dataset_creation')).check();

      await spectator.fixture.whenStable();
      // Field should display as empty, allowing user to leave blank or enter custom value
      expect(await (await getTnInput('dataset_naming_schema')).getValue()).toBe('');

      // User can optionally enter a new value
      await (await getTnInput('dataset_naming_schema')).setValue('custom-schema');

      await spectator.fixture.whenStable();
      expect(await (await getTnInput('dataset_naming_schema')).getValue()).toBe('custom-schema');

      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          options: expect.objectContaining({
            auto_dataset_creation: true,
            dataset_naming_schema: 'custom-schema',
          }),
        }),
        { force_path_conflicts: false },
      ]);
    });

    it('should send null when toggling auto_dataset_creation and leaving field empty', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      await setupTest();

      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/time-machine'));
      await setName('time-machine');
      await (await getTnCheckbox('auto_dataset_creation')).check();
      await (await getTnInput('dataset_naming_schema')).setValue('%u');

      await spectator.fixture.whenStable();

      // Disable and re-enable auto-creation
      await (await getTnCheckbox('auto_dataset_creation')).uncheck();

      await spectator.fixture.whenStable();

      await (await getTnCheckbox('auto_dataset_creation')).check();

      await spectator.fixture.whenStable();

      // Leave field empty (should send null for server defaults)
      await clickSave();

      expect(api.call).toHaveBeenLastCalledWith('sharing.smb.create', [
        expect.objectContaining({
          options: expect.objectContaining({
            auto_dataset_creation: true,
            dataset_naming_schema: null, // Should send null for server defaults
          }),
        }),
        { force_path_conflicts: false },
      ]);
    });
  });

  describe('Apple SMB2/3 extensions', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('saves a Time Machine share without asking to turn anything on in the SMB service', async () => {
      await selectPurpose('Time Machine Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool/timemachine'));
      await setName('timemachine');

      expect(spectator.component.canSubmit()).toBe(true);
      expect(api.call).not.toHaveBeenCalledWith('smb.config');
    });
  });

  describe('grace_period validation', () => {
    beforeEach(async () => {
      await setupTest();
    });

    it('should disable save button when grace_period is below minimum (60)', async () => {
      await selectPurpose('Time Locked Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/locked'));
      await setName('locked-share');
      await (await getTnInput('grace_period')).setValue('59');

      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('should disable save button when grace_period is above maximum (15552000)', async () => {
      await selectPurpose('Time Locked Share');
      const pathControl = await getPathPicker();
      await withDebounces(() => pathControl.setValue('/mnt/pool123/locked'));
      await setName('locked-share');
      await (await getTnInput('grace_period')).setValue('15552001');

      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('server-side validation errors', () => {
    /**
     * A save the API rejects with an error on the name. An existing share is edited, so the form is valid
     * and Save really reaches `sharing.smb.update`: a share whose name is empty never gets submitted.
     */
    async function rejectNameFromServer(message: string): Promise<void> {
      spectator.inject(MockApiService).mockCallError('sharing.smb.update', {
        errname: ApiErrorName.Validation,
        reason: message,
        extra: [['sharingsmb_update.name', message]],
      });
      await clickSave();
      spectator.detectChanges();
      await spectator.fixture.whenStable();
    }

    beforeEach(async () => {
      await setupTest({});
    });

    it('shows the message the server sent under the field it belongs to', async () => {
      await rejectNameFromServer('Share name is already in use');

      const nameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }));

      expect(await nameField.getErrorMessage()).toBe('Share name is already in use');
    });

    it('lets the user close it, since no edit to the form will clear it', async () => {
      // The legacy ix-errors gave every manual error a close icon; the migrated
      // tn-form-field gets the same from the app-wide dismissible-errors provider.
      await rejectNameFromServer('Share name is already in use');

      const nameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }));
      expect(await nameField.isErrorDismissible()).toBe(true);

      await nameField.dismissError();
      spectator.detectChanges();

      expect(await nameField.hasError()).toBe(false);
      // Dismissed, not just hidden: the error no longer holds Save.
      expect(spectator.component.form.name().errors()).toEqual([]);
    });

    it('leaves an ordinary validation error unclosable', async () => {
      spectator.component.form.name().value.set('');
      spectator.component.form.name().markAsTouched();
      spectator.detectChanges();

      const nameField = await loader.getHarness(TnFormFieldHarness.with({ label: 'Name' }));

      expect(await nameField.hasError()).toBe(true);
      expect(await nameField.isErrorDismissible()).toBe(false);
    });
  });
});
