import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Provider } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnCheckboxHarness,
  TnDialog,
  TnFormFieldHarness,
  TnFormListHarness,
  TnInputHarness,
  TnFilePickerHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName } from 'app/enums/api.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { EntitlementReason } from 'app/enums/entitlement-reason.enum';
import { NfsProtocol } from 'app/enums/nfs-protocol.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { NfsConfig } from 'app/interfaces/nfs-config.interface';
import { NfsShare } from 'app/interfaces/nfs-share.interface';
import { Service } from 'app/interfaces/service.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  IxIpInputWithNetmaskComponent,
} from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  IxGroupComboboxHarness,
  IxUserComboboxHarness,
} from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { ApiService } from 'app/modules/websocket/api.service';
import { NfsFormComponent } from 'app/pages/sharing/nfs/nfs-form/nfs-form.component';
import { FilesystemService } from 'app/services/filesystem.service';
import { UserService } from 'app/services/user.service';
import { AppState } from 'app/store';
import { selectEntitlements } from 'app/store/entitlements/entitlements.selectors';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';
import { selectServices } from 'app/store/services/services.selectors';

describe('NfsFormComponent', () => {
  const existingShare = {
    id: 1,
    comment: 'My share',
    enabled: true,
    hosts: ['127.0.0.1', '192.168.1.23'],
    locked: false,
    mapall_group: '',
    mapall_user: '',
    maproot_group: 'operator',
    maproot_user: 'news',
    networks: ['192.168.1.78/21'],
    path: '/mnt/nfs/ds',
    quiet: false,
    ro: false,
  } as NfsShare;

  let spectator: Spectator<NfsFormComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;
  let api: ApiService;
  let mockStore$: MockStore<AppState>;
  let store$: Store<AppState>;

  const getTnCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  // Path is the form's only file picker.
  const getPathExplorer = (): Promise<TnFilePickerHarness> => loader.getHarness(TnFilePickerHarness);
  // The Advanced/Basic toggle is rendered by the side-panel host from `footerActions`.
  const clickAdvancedOptions = async (): Promise<void> => {
    const [toggleAdvanced] = spectator.component.footerActions;
    expect(toggleAdvanced.label).toBe('Advanced Options');
    toggleAdvanced.onClick();
    spectator.detectChanges();
    await spectator.fixture.whenStable();
  };
  const setDescription = async (value: string): Promise<void> => {
    const description = await loader.getHarness(TnFormControlHarness.with({ label: 'Description' }));
    await description.setValue(value);
  };

  // The four user/group autocompletes. `[formField]` leaves no attribute to tell them apart by, and
  // the field harness is no container, so they go by order: Maproot comes before Mapall in each pair.
  const getAutocomplete = async (
    field: 'maproot_user' | 'maproot_group' | 'mapall_user' | 'mapall_group',
  ): Promise<IxUserComboboxHarness | IxGroupComboboxHarness> => {
    const index = field.startsWith('maproot') ? 0 : 1;
    const pickers = field.endsWith('_user')
      ? await loader.getAllHarnesses(IxUserComboboxHarness)
      : await loader.getAllHarnesses(IxGroupComboboxHarness);
    return pickers[index];
  };

  const typeCustomValue = async (
    harness: IxUserComboboxHarness | IxGroupComboboxHarness,
    value: string,
  ): Promise<void> => {
    await harness.setInputValue(value);
    await harness.blur();
  };

  const makeProviders = (nfsConfig: NfsConfig): (Provider | Provider[])[] => [
    mockApi([
      mockCall('sharing.nfs.path_compatibility_checks', {}),
      mockCall('sharing.nfs.create', null),
      mockCall('sharing.nfs.update', null),
      mockCall('nfs.config', nfsConfig),
    ]),
    mockAuth(),
    mockProvider(FilesystemService),
    mockProvider(UserService, {
      userQueryDsCache: () => of([
        { username: 'news' },
        { username: 'root' },
      ]),
      groupQueryDsCache: () => of([
        { group: 'sys' },
        { group: 'operator' },
      ]),
      getUserByNameCached: (username: string) => of({ username } as { username: string }),
      getGroupByNameCached: (groupName: string) => of({ group: groupName }),
    }),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
    }),
    mockProvider(TnDialog, {
      open: jest.fn(() => ({
        closed: of(true),
      })),
    }),
    provideMockStore({
      selectors: [
        {
          selector: selectServices,
          value: [],
        },
        {
          selector: selectEntitlements,
          value: {
            [EntitlementFeature.NfsSnapshot]: {
              entitled: false,
              reason: EntitlementReason.KeyMissing,
              message: "This system's license does not include NFS snapshot exposure.",
            },
          },
        },
      ],
    }),
    // The `<ix-form>` this form renders needs its own service mocks, and the bundle also
    // zeroes the min-feedback hold so a successful close stays synchronous.
    ...ixFormTestingProviders(),
    // Renders a server error's message under the field, as the app does.
    provideTnFormFieldErrors(),
  ];

  const createComponent = createComponentFactory({
    component: NfsFormComponent,
    imports: [
      IxIpInputWithNetmaskComponent,
    ],
    providers: makeProviders({ protocols: [NfsProtocol.V3] } as NfsConfig),
  });

  describe('creates a new NFS share', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
      mockStore$ = spectator.inject(MockStore);
      store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');
    });

    it('gives the Description input an accessible name via its field label', async () => {
      // The tn-form-field label is auto-associated (aria-labelledby) since 0.3.23, so the
      // input carries no aria-label of its own. White-box: no harness API for labelledby yet.
      const description = await loader.getHarness(TnInputHarness.with({ ancestor: 'tn-form-section:nth-of-type(2)' }));
      expect(await description.getAriaLabel()).toBeNull();

      const inputEl = spectator.query('tn-form-section:nth-of-type(2) tn-input input');
      expect(inputEl.getAttribute('aria-labelledby')).toBeTruthy();
    });

    it('shows Access fields when Advanced Options button is pressed', async () => {
      await clickAdvancedOptions();

      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Maproot User' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Maproot Group' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Mapall User' }))).toBe(true);
      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Mapall Group' }))).toBe(true);
      expect(await loader.getAllHarnesses(IxUserComboboxHarness)).toHaveLength(2);
      expect(await loader.getAllHarnesses(IxGroupComboboxHarness)).toHaveLength(2);
      expect(await loader.hasHarness(TnCheckboxHarness.with({ label: 'Read Only' }))).toBe(true);
    });

    it('hides the Security select when the NFS service does not have v4 enabled', async () => {
      // Factory default mocks nfs.config with protocols: [NfsProtocol.V3].
      await clickAdvancedOptions();

      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Security' }))).toBe(false);
    });

    it('creates a new NFS share when form is submitted', async () => {
      mockStore$.overrideSelector(selectServices, [{ id: 1, service: ServiceName.Nfs, enable: false } as Service]);

      await clickAdvancedOptions();

      await (await getPathExplorer()).setValue('/mnt/new/ds');
      await typeCustomValue(await getAutocomplete('maproot_user'), 'news');
      await typeCustomValue(await getAutocomplete('maproot_group'), 'sys');
      await setDescription('New share');
      await (await getTnCheckbox('Read Only')).check();

      const networkList = await loader.getHarness(TnFormListHarness.with({ label: 'Networks' }));
      await networkList.add();
      const hostsList = await loader.getHarness(TnFormListHarness.with({ label: 'Hosts' }));
      await hostsList.add();
      await form.fillForm({
        Network: '192.168.1.189/24',
      });
      const hostInput = await loader.getHarness(TnInputHarness.with({ ancestor: 'tn-form-list-item' }));
      await hostInput.setValue('truenas.com');

      expect(await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Expose Snapshots' }))).toBeNull();

      // An empty map is a loaded map with no gated keys, i.e. entitled.
      mockStore$.overrideSelector(selectEntitlements, {});
      mockStore$.refreshState();

      await (await getTnCheckbox('Expose Snapshots')).check();

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.nfs.create', [{
        path: '/mnt/new/ds',
        comment: 'New share',
        enabled: true,
        ro: true,
        mapall_user: '',
        mapall_group: '',
        security: [],
        maproot_user: 'news',
        maproot_group: 'sys',
        networks: ['192.168.1.189/24'],
        hosts: ['truenas.com'],
        expose_snapshots: true,
      }, { force_path_conflicts: false }]);
      expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }));
      expect(closed).toHaveBeenCalledWith(true);
    });
  });

  describe('with NFSv4 protocol enabled', () => {
    const createComponentWithV4 = createComponentFactory({
      component: NfsFormComponent,
      imports: [
        IxIpInputWithNetmaskComponent,
      ],
      providers: makeProviders({ protocols: [NfsProtocol.V3, NfsProtocol.V4] } as NfsConfig),
    });

    beforeEach(() => {
      spectator = createComponentWithV4();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows the Security select in the Access fieldset', async () => {
      await clickAdvancedOptions();

      expect(await loader.hasHarness(TnFormFieldHarness.with({ label: 'Security' }))).toBe(true);
      // Accessible-name guard: the tn-form-field label is visual-only, so the combobox
      // relies on [ariaLabel] for its name.
      expect(spectator.query('tn-select [aria-label="Security"]')).toBeTruthy();
    });
  });

  describe('updates NFS share', () => {
    beforeEach(async () => {
      spectator = createComponent({
        props: { nfsShareData: { existingNfsShare: existingShare } },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
      api = spectator.inject(ApiService);
      mockStore$ = spectator.inject(MockStore);
      store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');
    });

    it('shows values for an existing NFS share when it is open for edit', async () => {
      await clickAdvancedOptions();

      const description = await loader.getHarness(TnFormControlHarness.with({ label: 'Description' }));
      expect(await description.getValue()).toBe('My share');
      expect(await (await getTnCheckbox('Enabled')).isChecked()).toBe(true);
      expect(await (await getTnCheckbox('Read Only')).isChecked()).toBe(false);

      expect(await (await getPathExplorer()).getValue()).toBe('/mnt/nfs/ds');
      expect(await (await getAutocomplete('maproot_user')).getInputValue()).toBe('news');
      expect(await (await getAutocomplete('maproot_group')).getInputValue()).toBe('operator');

      const networks = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Network' }));
      const hosts = await loader.getAllHarnesses(TnInputHarness.with({ ancestor: 'tn-form-list-item' }));
      expect(networks).toHaveLength(1);
      expect(hosts).toHaveLength(2);
      expect(await networks[0].getValue()).toBe('192.168.1.78/21');
      expect(await hosts[0].getValue()).toBe('127.0.0.1');
      expect(await hosts[1].getValue()).toBe('192.168.1.23');
    });

    it('updates an existing NFS share when an edit form is submitted', async () => {
      mockStore$.overrideSelector(selectServices, [{ service: ServiceName.Nfs, enable: true } as Service]);

      await setDescription('Updated share');
      await (await getTnCheckbox('Enabled')).uncheck();

      const networkList = await loader.getHarness(TnFormListHarness.with({ label: 'Networks' }));
      await networkList.add();

      const networks = await loader.getAllHarnesses(TnFormControlHarness.with({ label: 'Network' }));
      await networks[1].setValue('10.56.1.1/20');

      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.nfs.update', [
        1,
        {
          comment: 'Updated share',
          enabled: false,
          hosts: ['127.0.0.1', '192.168.1.23'],
          mapall_group: '',
          mapall_user: '',
          maproot_group: 'operator',
          maproot_user: 'news',
          networks: ['192.168.1.78/21', '10.56.1.1/20'],
          path: '/mnt/nfs/ds',
          ro: false,
          security: [],
        },
        { force_path_conflicts: false },
      ]);
      expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }));
      expect(closed).toHaveBeenCalledWith(true);
    });

    it('keeps a validation error on Maproot User visible when the field is focused and left', async () => {
      // A rejected save: the error pins the message under the field it names.
      await clickAdvancedOptions();
      const message = 'maproot_user and mapall_user are mutually exclusive';
      spectator.inject(MockApiService).mockCallError('sharing.nfs.update', {
        errname: ApiErrorName.Validation,
        reason: message,
        extra: [['sharingnfs_update.maproot_user', message]],
      });
      spectator.component.submit();
      await spectator.fixture.whenStable();
      spectator.detectChanges();

      const maprootUser = await getAutocomplete('maproot_user');
      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Maproot User' }));
      await maprootUser.focus();

      expect(await maprootUser.isOpen()).toBe(false);
      expect(await field.getErrorMessage()).toBe(message);

      await maprootUser.open();
      await maprootUser.blur();
      await spectator.fixture.whenStable();

      expect(await field.getErrorMessage()).toBe(message);
      expect(spectator.component.form.maproot_user().value()).toBe('news');
    });

    it('checks if NFS service is not enabled and enables it after confirmation', async () => {
      mockStore$.overrideSelector(selectServices, [{ id: 1, service: ServiceName.Nfs, enable: false } as Service]);

      await setDescription('Updated share');

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(store$.dispatch).toHaveBeenCalledWith(checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }));
    });
  });

  describe('edit data supplied by the side-panel host', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: { nfsShareData: { existingNfsShare: existingShare } },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      api = spectator.inject(ApiService);
    });

    it('resolves incoming data from the nfsShareData input and emits closed when saved', async () => {
      const closedSpy = jest.fn();
      spectator.component.closed.subscribe(closedSpy);

      await setDescription('Panel edit');
      expect(spectator.component.canSubmit()).toBe(true);
      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(api.call).toHaveBeenCalledWith('sharing.nfs.update', [
        1,
        expect.objectContaining({ comment: 'Panel edit', path: '/mnt/nfs/ds' }),
        { force_path_conflicts: false },
      ]);
      expect(closedSpy).toHaveBeenCalledWith(true);
    });
  });
});
