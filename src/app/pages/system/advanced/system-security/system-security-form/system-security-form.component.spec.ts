import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator, SpectatorFactory } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import { TnSlideToggleHarness } from '@truenas/ui-components';
import { catchError, EMPTY, Observable, of, throwError } from 'rxjs';
import { stigPasswordRequirements } from 'app/constants/stig-password-requirements.constants';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { fakeSuccessfulJob } from 'app/core/testing/utils/fake-job.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NavigateAndHighlightService } from 'app/directives/navigate-and-interact/navigate-and-highlight.service';
import { DockerStatus } from 'app/enums/docker-status.enum';
import { PasswordComplexityRuleset } from 'app/enums/password-complexity-ruleset.enum';
import { CredentialType } from 'app/interfaces/credential-type.interface';
import { DialogWithSecondaryCheckboxResult } from 'app/interfaces/dialog.interface';
import { SystemSecurityConfig } from 'app/interfaces/system-security-config.interface';
import { User } from 'app/interfaces/user.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SlideInResult } from 'app/modules/slide-ins/slide-in-result';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { UserFormComponent } from 'app/pages/credentials/users/user-form/user-form.component';
import { SystemSecurityFormComponent } from 'app/pages/system/advanced/system-security/system-security-form/system-security-form.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { RebootInfoDialogSuppressionService } from 'app/services/reboot-info-dialog-suppression.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { selectIsHaLicensed } from 'app/store/ha-info/ha-info.selectors';
import { refreshRebootInfo } from 'app/store/reboot-info/reboot-info.actions';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';

type MockParams = unknown[] | object | void;

interface StigRequirementsApiMock {
  call: jest.Mock;
  query: jest.Mock;
  job: jest.Mock;
}

/**
 * The typed client reads `user.query` and `auth.sessions` through `query`. Routing it through the double's own
 * `call`, as a `call(method, [filters])`, keeps a single dispatcher per test, which the tests below re-script
 * by spying on `call`.
 */
function queryThroughCall(): jest.Mock {
  return jest.fn(function query(this: Pick<StigRequirementsApiMock, 'call'>, method: string, filters?: unknown[]) {
    return this.call(method, filters ? [filters] : undefined) as Observable<unknown>;
  });
}

const fakeSystemSecurityConfig: SystemSecurityConfig = {
  enable_fips: false,
  enable_gpos_stig: false,
  require_nts: false,
  min_password_age: 10,
  max_password_age: 90,
  password_complexity_ruleset: { $set: [PasswordComplexityRuleset.Upper, PasswordComplexityRuleset.Lower] },
  min_password_length: 12,
  password_history_length: 5,
};

interface StigRequirementsApiOverrides {
  twoFactorEnabled?: boolean;
  twoFactorSshEnabled?: boolean;
  dockerStatus?: DockerStatus;
  currentUserPwName?: string;
  currentUserHas2fa?: boolean;
  currentSessionIs2fa?: boolean;
  rootPasswordDisabled?: boolean;
  adminPasswordDisabled?: boolean;
  usersWithout2fa?: User[];
}

/**
 * Creates an API mock with default "all requirements satisfied" values
 * that can be overridden for specific test scenarios.
 */
function createStigRequirementsApiMock(overrides: StigRequirementsApiOverrides = {}): StigRequirementsApiMock {
  const defaults = {
    twoFactorEnabled: true,
    twoFactorSshEnabled: true,
    dockerStatus: DockerStatus.Unconfigured,
    currentUserPwName: 'testuser',
    currentUserHas2fa: true,
    currentSessionIs2fa: true,
    rootPasswordDisabled: true,
    adminPasswordDisabled: true,
    usersWithout2fa: [] as User[],
  };

  const config = { ...defaults, ...overrides };

  return {
    call: jest.fn((method: string, params?: MockParams) => {
      if (method === 'system.security.config') {
        return of(fakeSystemSecurityConfig);
      }
      if (method === 'auth.twofactor.config') {
        return of({
          enabled: config.twoFactorEnabled,
          services: { ssh: config.twoFactorSshEnabled },
        });
      }
      if (method === 'user.query') {
        // Check if this is the local user query (for root/admin check)
        if (Array.isArray(params) && params[0] && Array.isArray(params[0]) && params[0][0]?.[0] === 'local') {
          return of([
            { username: 'root', password_disabled: config.rootPasswordDisabled } as User,
            { username: 'truenas_admin', password_disabled: config.adminPasswordDisabled } as User,
          ]);
        }
        // For the user.query call that checks for users without 2FA
        return of(config.usersWithout2fa);
      }
      if (method === 'docker.status') {
        return of({ status: config.dockerStatus, description: '' });
      }
      if (method === 'auth.me') {
        return of({
          pw_name: config.currentUserPwName,
          two_factor_config: { secret_configured: config.currentUserHas2fa },
        });
      }
      if (method === 'auth.sessions') {
        return of([{
          current: true,
          credentials: config.currentSessionIs2fa ? CredentialType.TwoFactor : CredentialType.LoginPassword,
        }]);
      }
      return of(null);
    }),
    query: queryThroughCall(),
    job: jest.fn(() => of(fakeSuccessfulJob())),
  };
}

const stigToggleLabel = 'Enable TrueNAS STIG compatibility mode';

const toggleLabels: Record<string, string> = {
  enable_fips: 'Enable FIPS',
  enable_gpos_stig: stigToggleLabel,
  require_nts: 'Require NTS',
};

const inputLabels: Record<string, string> = {
  min_password_age: 'Min Password Age',
  max_password_age: 'Max Password Age',
  min_password_length: 'Min Password Length',
  password_history_length: 'Password History Length',
};

/** The component's signal form; protected, so read the way a spec reads a non-public member. */
function formOf(spectator: Spectator<SystemSecurityFormComponent>): SystemSecurityFormComponent['form'] {
  // eslint-disable-next-line @typescript-eslint/dot-notation -- `form` is protected
  return spectator.component['form'];
}

/** Writes form values the way the user would leave them, without going through the controls. */
function patchForm(
  spectator: Spectator<SystemSecurityFormComponent>,
  patch: Partial<ReturnType<ReturnType<SystemSecurityFormComponent['form']>['value']>>,
): void {
  formOf(spectator)().value.update((value) => ({ ...value, ...patch }));
}

/** A field's errors as `kind` to message, or `null` when it has none, the way Reactive `errors` read. */
function errorsOf(field: () => { errors: () => { kind: string; message?: string }[] }): Record<string, string> | null {
  const errors = field().errors();
  return errors.length ? Object.fromEntries(errors.map((error) => [error.kind, error.message])) : null;
}

/** Flips STIG through its toggle, as the user does: that, not a model write, is what checks the requirements. */
async function setStig(loader: HarnessLoader, checked: boolean): Promise<void> {
  const toggle = await loader.getHarness(TnSlideToggleHarness.with({ label: stigToggleLabel }));
  if (checked) {
    await toggle.check();
  } else {
    await toggle.uncheck();
  }
}

/**
 * Helper to set up a component with STIG mode enabled for testing requirement errors.
 * Returns the spectator for the test to make its own assertions.
 */
async function setupStigRequirementTest(
  createValidationComponent: SpectatorFactory<SystemSecurityFormComponent>,
  apiOverrides: StigRequirementsApiOverrides,
): Promise<Spectator<SystemSecurityFormComponent>> {
  const validationSpectator = createValidationComponent({
    providers: [
      mockProvider(ApiService, createStigRequirementsApiMock(apiOverrides)),
    ],
  });
  const validationLoader = TestbedHarnessEnvironment.loader(validationSpectator.fixture);
  validationSpectator.detectChanges();

  await setStig(validationLoader, true);

  await validationSpectator.fixture.whenStable();
  validationSpectator.detectChanges();

  return validationSpectator;
}

describe('SystemSecurityFormComponent', () => {
  let spectator: Spectator<SystemSecurityFormComponent>;
  let loader: HarnessLoader;

  const setToggle = async (controlName: string, checked: boolean): Promise<void> => {
    const toggle = await loader.getHarness(TnSlideToggleHarness.with({ label: toggleLabels[controlName] }));
    if (checked) {
      await toggle.check();
    } else {
      await toggle.uncheck();
    }
  };

  const setInput = async (controlName: string, value: number): Promise<void> => {
    const input = await loader.getHarness(TnFormControlHarness.with({ label: inputLabels[controlName] }));
    await input.setValue(String(value));
  };

  // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
  const saveForm = (): void => {
    spectator.component.submit();
    spectator.detectChanges();
  };

  const createComponent = createComponentFactory({
    component: SystemSecurityFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      provideMockStore({
        selectors: [
          { selector: selectSystemInfo, value: { hostname: 'host.truenas.com' } },
          { selector: selectIsHaLicensed, value: true },
        ],
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
        jobDialog: jest.fn(() => ({ afterClosed: () => of(undefined) })),
      }),
      mockProvider(SnackbarService),
      mockProvider(SystemGeneralService),
      mockProvider(ErrorHandlerService, {
        withErrorHandler: jest.fn(() => (source$: Observable<unknown>) => source$),
      }),
      mockProvider(Router, {
        navigate: jest.fn(),
      }),
      mockProvider(RebootInfoDialogSuppressionService, {
        suppress: jest.fn(),
        unsuppress: jest.fn(),
      }),
      mockAuth(),
      mockProvider(ApiService, createStigRequirementsApiMock()),
    ],
  });

  describe('System Security config', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      spectator.detectChanges();
      await spectator.fixture.whenStable();

      const mockAuthService = spectator.inject(MockAuthService);
      jest.spyOn(mockAuthService, 'clearAuthToken').mockImplementation();
    });

    // `hasUnsavedChanges()` is what the `<tn-side-panel>` host's closeGuard calls.
    it('reports unsaved changes only once the form is dirty', () => {
      formOf(spectator)().reset();
      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      formOf(spectator)().markAsDirty();
      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });

    it('saves full system security config when Save is clicked', async () => {
      await setToggle('enable_fips', true);
      await setToggle('enable_gpos_stig', false);
      await setToggle('require_nts', true);
      await setInput('min_password_age', 15);
      await setInput('max_password_age', 120);
      await setInput('min_password_length', 10);
      await setInput('password_history_length', 4);
      formOf(spectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
      ]);

      saveForm();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('system.security.update', [{
        enable_fips: true,
        enable_gpos_stig: false,
        require_nts: true,
        min_password_age: 15,
        max_password_age: 120,
        password_complexity_ruleset: { $set: ['UPPER', 'LOWER'] },
        min_password_length: 10,
        password_history_length: 4,
      }]);

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith(
        'System Security Settings Updated.',
      );
    });

    it('dispatches refreshRebootInfo and unsuppresses reboot info dialog after save', async () => {
      const store$ = spectator.inject(Store);
      jest.spyOn(store$, 'dispatch');

      await setToggle('enable_fips', true);

      saveForm();

      expect(store$.dispatch).toHaveBeenCalledWith(refreshRebootInfo());
      expect(spectator.inject(RebootInfoDialogSuppressionService).unsuppress).toHaveBeenCalled();
    });

    it('leaves a null password_complexity_ruleset out of the update', () => {
      // What a config without a ruleset loads as. The Reactive form held `undefined` there, which the
      // request dropped, so the update still leaves the ruleset alone.
      patchForm(spectator, {
        enable_fips: true,
        enable_gpos_stig: false,
        min_password_age: 15,
        max_password_age: 120,
        min_password_length: 10,
        password_history_length: 4,
        password_complexity_ruleset: null,
      });

      saveForm();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('system.security.update', [{
        enable_fips: true,
        enable_gpos_stig: false,
        min_password_age: 15,
        max_password_age: 120,
        min_password_length: 10,
        password_history_length: 4,
      }]);
    });

    it('handles empty array password_complexity_ruleset when saving', async () => {
      await setToggle('enable_fips', true);
      await setToggle('enable_gpos_stig', false);
      await setInput('min_password_age', 15);
      await setInput('max_password_age', 120);
      await setInput('min_password_length', 10);
      await setInput('password_history_length', 4);
      formOf(spectator).password_complexity_ruleset().value.set([]);

      saveForm();

      expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('system.security.update', [{
        enable_fips: true,
        enable_gpos_stig: false,
        min_password_age: 15,
        max_password_age: 120,
        password_complexity_ruleset: { $set: [] },
        min_password_length: 10,
        password_history_length: 4,
      }]);
    });

    it('loads and displays current values from config', () => {
      expect(formOf(spectator)().value()).toEqual({
        enable_fips: false,
        enable_gpos_stig: false,
        require_nts: false,
        min_password_age: 10,
        max_password_age: 90,
        password_complexity_ruleset: [PasswordComplexityRuleset.Upper, PasswordComplexityRuleset.Lower],
        min_password_length: 12,
        password_history_length: 5,
      });
    });

    it.each([
      ['Min Password Age', 'Must be between 1 and 365.'],
      ['Max Password Age', 'Must be between 7 and 365, or no more than 60 when STIG mode is enabled.'],
      ['Password Complexity Ruleset', 'All four are required when STIG mode is enabled.'],
      ['Min Password Length', 'Must be between 8 and 128 characters, or at least 15 when STIG mode is enabled.'],
      ['Password History Length', 'Must be between 1 and 10, or at least 5 when STIG mode is enabled.'],
    ])('states the regular and STIG limits in the %s tooltip', async (label, limits) => {
      const field = await loader.getHarness(TnFormControlHarness.with({ label }));

      expect(await field.getTooltip()).toContain(limits);
    });

    it('enables FIPS and corrects invalid values when STIG is enabled', async () => {
      await setInput('min_password_age', 0);
      await setInput('max_password_age', 90);
      await setInput('min_password_length', 10);
      await setInput('password_history_length', 3);
      formOf(spectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
      ]);

      await setToggle('enable_gpos_stig', true);

      expect(formOf(spectator)().value()).toMatchObject({
        enable_fips: true,
        min_password_age: stigPasswordRequirements.minPasswordAge,
        max_password_age: stigPasswordRequirements.maxPasswordAge,
        min_password_length: stigPasswordRequirements.minPasswordLength,
        password_history_length: stigPasswordRequirements.passwordHistoryLength,
        password_complexity_ruleset: [
          PasswordComplexityRuleset.Upper,
          PasswordComplexityRuleset.Lower,
          PasswordComplexityRuleset.Number,
          PasswordComplexityRuleset.Special,
        ],
      });
    });

    it('preserves valid values when STIG is enabled', async () => {
      await setInput('min_password_age', 1);
      await setInput('max_password_age', 45);
      await setInput('min_password_length', 16);
      await setInput('password_history_length', 6);
      formOf(spectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
        PasswordComplexityRuleset.Number,
        PasswordComplexityRuleset.Special,
      ]);

      await setToggle('enable_gpos_stig', true);

      expect(formOf(spectator)().value()).toMatchObject({
        enable_fips: true,
        min_password_age: 1,
        max_password_age: 45,
        min_password_length: 16,
        password_history_length: 6,
        password_complexity_ruleset: [
          PasswordComplexityRuleset.Upper,
          PasswordComplexityRuleset.Lower,
          PasswordComplexityRuleset.Number,
          PasswordComplexityRuleset.Special,
        ],
      });
    });

    it('preserves more restrictive values when STIG is enabled', async () => {
      await setInput('min_password_age', 2);
      await setInput('max_password_age', 30);
      await setInput('min_password_length', 20);
      await setInput('password_history_length', 8);
      formOf(spectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
        PasswordComplexityRuleset.Number,
        PasswordComplexityRuleset.Special,
      ]);

      await setToggle('enable_gpos_stig', true);

      expect(formOf(spectator)().value()).toMatchObject({
        enable_fips: true,
        min_password_age: 2,
        max_password_age: 30,
        min_password_length: 20,
        password_history_length: 8,
        password_complexity_ruleset: [
          PasswordComplexityRuleset.Upper,
          PasswordComplexityRuleset.Lower,
          PasswordComplexityRuleset.Number,
          PasswordComplexityRuleset.Special,
        ],
      });
    });

    it('does not disable FIPS when STIG is disabled first', async () => {
      await setToggle('enable_fips', true);
      await setToggle('enable_gpos_stig', true);

      await setToggle('enable_gpos_stig', false);

      expect(formOf(spectator)().value()).toMatchObject({
        enable_fips: true,
      });
    });

    it('clears auth token when STIG is enabled', async () => {
      await setToggle('enable_gpos_stig', true);

      saveForm();

      expect(spectator.inject(MockAuthService).clearAuthToken).toHaveBeenCalled();
    });

    it('validates STIG requirements when STIG mode is enabled', async () => {
      // Enable STIG mode to activate validation
      await setToggle('enable_gpos_stig', true);

      // Try to set values below STIG requirements
      await setInput('min_password_age', 0); // Below STIG minimum of 1
      await setInput('max_password_age', 90); // Above STIG maximum of 60
      await setInput('min_password_length', 10); // Below STIG minimum of 15
      await setInput('password_history_length', 3); // Below STIG minimum of 5
      formOf(spectator).password_complexity_ruleset().value.set([PasswordComplexityRuleset.Upper]);

      // Form should be invalid due to STIG validation
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('allows editing password settings when STIG is disabled', async () => {
      // Form starts with STIG disabled
      expect(formOf(spectator).enable_gpos_stig().value()).toBe(false);

      // Set values that would be invalid under STIG
      await setInput('min_password_age', 1); // This is valid even under basic validation
      await setInput('max_password_age', 365);
      await setInput('min_password_length', 8);
      await setInput('password_history_length', 1);
      formOf(spectator).password_complexity_ruleset().value.set([PasswordComplexityRuleset.Upper]);

      // Form should be valid since STIG validation is not active
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('STIG validation', () => {
    let stigSpectator: Spectator<SystemSecurityFormComponent>;
    let stigLoader: HarnessLoader;

    const setStigToggle = (checked: boolean): Promise<void> => setStig(stigLoader, checked);

    beforeEach(async () => {
      stigSpectator = createComponent();
      stigLoader = TestbedHarnessEnvironment.loader(stigSpectator.fixture);
      stigSpectator.detectChanges();
      await stigSpectator.fixture.whenStable();
    });

    it('displays STIG info message when STIG mode is enabled', async () => {
      await setStigToggle(true);

      stigSpectator.detectChanges();

      const infoMessage = stigSpectator.query('.stig-info');
      expect(infoMessage).toBeTruthy();
      expect(infoMessage?.textContent).toContain('STIG mode is enabled');
    });

    it('validates password complexity with partial rules when STIG is enabled', async () => {
      // Enable STIG mode first
      await setStigToggle(true);

      // Wait for the form to process the STIG toggle and update values
      await stigSpectator.fixture.whenStable();
      stigSpectator.detectChanges();

      // When STIG is enabled, the form automatically adds missing required rules
      // So the values should already include all required complexity rules
      expect(formOf(stigSpectator).password_complexity_ruleset().value()).toEqual([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
        PasswordComplexityRuleset.Number,
        PasswordComplexityRuleset.Special,
      ]);

      // Try to set incomplete complexity rules
      formOf(stigSpectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
      ]);

      // Check that validation error is set
      expect(errorsOf(formOf(stigSpectator).password_complexity_ruleset)).toEqual({
        stigPasswordComplexity: 'STIG requires Upper, Lower, Number, and Special complexity rules.',
      });
    });

    it('validates each field type correctly with STIG validator', async () => {
      // Enable STIG mode
      await setStigToggle(true);

      // Test min_password_age validation
      formOf(stigSpectator).min_password_age().value.set(0);
      expect(errorsOf(formOf(stigSpectator).min_password_age)).toHaveProperty('stigMinPasswordAge');

      // Test max_password_age validation
      formOf(stigSpectator).max_password_age().value.set(90);
      expect(errorsOf(formOf(stigSpectator).max_password_age)).toHaveProperty('stigMaxPasswordAge');

      // Test min_password_length validation
      formOf(stigSpectator).min_password_length().value.set(10);
      expect(errorsOf(formOf(stigSpectator).min_password_length)).toHaveProperty('stigMinPasswordLength');

      // Test password_history_length validation
      formOf(stigSpectator).password_history_length().value.set(3);
      expect(errorsOf(formOf(stigSpectator).password_history_length)).toHaveProperty('stigPasswordHistoryLength');
    });

    it('returns null for valid values when STIG is enabled', async () => {
      // Enable STIG mode
      await setStigToggle(true);

      // Set valid values
      formOf(stigSpectator).min_password_age().value.set(1);
      formOf(stigSpectator).max_password_age().value.set(60);
      formOf(stigSpectator).min_password_length().value.set(15);
      formOf(stigSpectator).password_history_length().value.set(5);
      formOf(stigSpectator).password_complexity_ruleset().value.set([
        PasswordComplexityRuleset.Upper,
        PasswordComplexityRuleset.Lower,
        PasswordComplexityRuleset.Number,
        PasswordComplexityRuleset.Special,
      ]);


      // Check that there are no STIG-related errors
      expect(errorsOf(formOf(stigSpectator).min_password_age)).toBeNull();
      expect(errorsOf(formOf(stigSpectator).max_password_age)).toBeNull();
      expect(errorsOf(formOf(stigSpectator).min_password_length)).toBeNull();
      expect(errorsOf(formOf(stigSpectator).password_history_length)).toBeNull();
      expect(errorsOf(formOf(stigSpectator).password_complexity_ruleset)).toBeNull();
    });

    it('handles null values in STIG validator', async () => {
      // Enable STIG mode
      await setStigToggle(true);

      // Set null values
      formOf(stigSpectator).min_password_age().value.set(null);

      // Null values should not cause validation errors (they're handled by required validator)
      expect(errorsOf(formOf(stigSpectator).min_password_age)).toBeNull();
    });
  });

  describe('2FA warning when enabling STIG', () => {
    let warningSpectator: Spectator<SystemSecurityFormComponent>;
    let warningLoader: HarnessLoader;
    let apiService: ApiService;
    let dialogService: DialogService;

    const setStigToggle = (checked: boolean): Promise<void> => setStig(warningLoader, checked);

    beforeEach(async () => {
      jest.clearAllMocks();
      warningSpectator = createComponent();
      warningLoader = TestbedHarnessEnvironment.loader(warningSpectator.fixture);
      warningSpectator.detectChanges();
      await warningSpectator.fixture.whenStable();
      apiService = warningSpectator.inject(ApiService);
      dialogService = warningSpectator.inject(DialogService);
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('shows warning dialog when users without 2FA exist', async () => {
      const usersWithoutTwoFa = [
        { username: 'user1', roles: [{ id: 1 }] } as unknown as User,
        { username: 'user2', roles: [{ id: 2 }] } as unknown as User,
      ];

      const apiMock = createStigRequirementsApiMock({ usersWithout2fa: usersWithoutTwoFa });
      jest.spyOn(apiService, 'call').mockImplementation(apiMock.call as jest.Mock);

      const dialogSpy = jest.spyOn(dialogService, 'confirm').mockReturnValue(of(true) as unknown as Observable<DialogWithSecondaryCheckboxResult>);

      // Enable STIG mode
      await setStigToggle(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      expect(dialogSpy).toHaveBeenCalledWith({
        title: 'STIG Mode Warning',
        message: expect.stringContaining('user1, user2'),
        buttonText: 'Enable STIG Mode Anyway',
        cancelText: 'Cancel',
        hideCheckbox: true,
      });
    });

    it('does not show warning when all users have 2FA configured', async () => {
      const apiMock = createStigRequirementsApiMock();
      jest.spyOn(apiService, 'call').mockImplementation(apiMock.call as jest.Mock);

      const dialogSpy = jest.spyOn(dialogService, 'confirm');

      // Enable STIG mode
      await setStigToggle(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      expect(dialogSpy).not.toHaveBeenCalled();
      expect(apiService.job).toHaveBeenCalledWith('system.security.update', expect.any(Array));
    });

    it('cancels STIG enablement when user cancels warning dialog', async () => {
      const usersWithoutTwoFa = [{ username: 'user1', roles: [{ id: 1 }] } as unknown as User];

      const apiMock = createStigRequirementsApiMock({ usersWithout2fa: usersWithoutTwoFa });
      jest.spyOn(apiService, 'call').mockImplementation(apiMock.call as jest.Mock);

      jest.spyOn(dialogService, 'confirm').mockReturnValue(of(false) as unknown as Observable<DialogWithSecondaryCheckboxResult>); // User cancels

      // Enable STIG mode
      await setStigToggle(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      expect(apiService.job).not.toHaveBeenCalled(); // Save should not proceed
    });

    it('proceeds with save when user confirms warning dialog', async () => {
      const usersWithoutTwoFa = [{ username: 'user1', roles: [{ id: 1 }] } as unknown as User];

      const apiMock = createStigRequirementsApiMock({ usersWithout2fa: usersWithoutTwoFa });
      jest.spyOn(apiService, 'call').mockImplementation(apiMock.call as jest.Mock);

      jest.spyOn(dialogService, 'confirm').mockReturnValue(of(true) as unknown as Observable<DialogWithSecondaryCheckboxResult>); // User confirms

      // Enable STIG mode
      await setStigToggle(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      expect(apiService.job).toHaveBeenCalledWith('system.security.update', [expect.objectContaining({
        enable_gpos_stig: true,
      })]);
    });

    it('handles API error when checking users and shows error modal', async () => {
      const error = new Error('API Error');
      const errorHandler = warningSpectator.inject(ErrorHandlerService);

      // Mock showErrorModal to verify it's called with the error and prevent dialog from opening
      const showErrorModalSpy = jest.spyOn(errorHandler, 'showErrorModal').mockReturnValue(EMPTY);

      // We need to mock withErrorHandler to ensure it calls showErrorModal with the error
      // Unfortunately, Jest's type inference for generic methods requires this type assertion
      const errorHandlerSpy = jest.spyOn(errorHandler, 'withErrorHandler') as unknown as jest.SpyInstance<
        ReturnType<ErrorHandlerService['withErrorHandler']>,
        []
      >;
      errorHandlerSpy.mockImplementation(() => {
        return (source$: Observable<unknown>) => {
          return source$.pipe(
            catchError((err: unknown) => {
              errorHandler.showErrorModal(err);
              return EMPTY;
            }),
          );
        };
      });

      jest.spyOn(apiService, 'call').mockImplementation((method: string) => {
        if (method === 'system.security.config') {
          return of(fakeSystemSecurityConfig as unknown as CallResponse<WebUiApiDirectory, 'system.security.config'>);
        }
        if (method === 'user.query') {
          return throwError(() => error);
        }
        if (method === 'auth.twofactor.config') {
          return of({ enabled: true, services: { ssh: true } });
        }
        if (method === 'docker.status') {
          return of({ status: DockerStatus.Unconfigured });
        }
        if (method === 'auth.me') {
          return of({
            pw_name: 'testuser',
            two_factor_config: { secret_configured: true },
          });
        }
        if (method === 'auth.sessions') {
          return of([{ current: true, credentials: CredentialType.TwoFactor }]);
        }
        return of(null);
      });

      // Enable STIG mode
      await setStigToggle(true);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      // Verify error modal was shown with the error
      expect(showErrorModalSpy).toHaveBeenCalledWith(error);
      // Verify save was not attempted
      expect(apiService.job).not.toHaveBeenCalled();
    });

    it('loads a saved STIG config as it is, without checking requirements or raising the policy', async () => {
      const savedConfig = {
        ...fakeSystemSecurityConfig, enable_gpos_stig: true, enable_fips: true, min_password_age: 3,
      };
      const apiCallSpy = jest.spyOn(apiService, 'call').mockImplementation((method: string) => {
        return method === 'system.security.config' ? of(savedConfig) : of(null);
      });

      warningSpectator.component.ngOnInit();
      await warningSpectator.fixture.whenStable();

      expect(formOf(warningSpectator).min_password_age().value()).toBe(3);
      expect(apiCallSpy).not.toHaveBeenCalledWith('auth.twofactor.config');
      expect(warningSpectator.component.hasUnsavedChanges()).toBe(false);
    });

    it('does not check users when disabling STIG', async () => {
      // The form loads its config from the API, so seed STIG as already enabled there.
      jest.spyOn(apiService, 'call').mockImplementation((method: string) => {
        if (method === 'system.security.config') {
          return of({ ...fakeSystemSecurityConfig, enable_gpos_stig: true });
        }
        return of(null);
      });

      // Re-initialize component with STIG enabled
      warningSpectator.component.ngOnInit();
      warningSpectator.detectChanges();

      // Reset the api.call spy to clear any previous calls
      jest.clearAllMocks();
      const apiCallSpy = jest.spyOn(apiService, 'call').mockImplementation((method: string) => {
        if (method === 'auth.twofactor.config') {
          return of({ enabled: true });
        }
        return of(null);
      });

      // Disable STIG mode
      await setStigToggle(false);

      // Panel-hosted form: the `<tn-side-panel>` footer owns Save and calls `submit()`.
      warningSpectator.component.submit();
      warningSpectator.detectChanges();

      // Should not call user.query when disabling STIG
      expect(apiCallSpy).not.toHaveBeenCalledWith('user.query', expect.any(Array));
      expect(apiService.job).toHaveBeenCalledWith('system.security.update', [expect.objectContaining({
        enable_gpos_stig: false,
      })]);
    });
  });

  describe('External STIG mode requirements', () => {
    let validationSpectator: Spectator<SystemSecurityFormComponent>;
    let validationLoader: HarnessLoader;

    const setStigToggle = setStig;

    // Minimal factory without pre-configured API mocks
    const createValidationComponent = createComponentFactory({
      component: SystemSecurityFormComponent,
      providers: [
        ...ixFormTestingProviders(),
        mockProvider(ErrorHandlerService, {
          withErrorHandler: jest.fn(() => (source$: Observable<unknown>) => source$),
        }),
        mockProvider(Router, {
          navigate: jest.fn(),
        }),
        mockAuth(),
        // API mock will be set up in each individual test
        mockProvider(ApiService, {
          call: jest.fn(() => of(null)),
          query: queryThroughCall(),
          job: jest.fn(() => fakeSuccessfulJob()),
        }),
      ],
    });

    it('shows all validation errors correctly', async () => {
      // Create component with all requirements NOT satisfied
      validationSpectator = createValidationComponent({
        providers: [
          mockProvider(ApiService, createStigRequirementsApiMock({
            twoFactorEnabled: false,
            twoFactorSshEnabled: false,
            dockerStatus: DockerStatus.Running,
            currentUserHas2fa: false,
            currentSessionIs2fa: false,
            rootPasswordDisabled: false,
            adminPasswordDisabled: false,
            usersWithout2fa: [
              { username: 'testuser', roles: [{ id: 1 }], twofactor_auth_configured: false } as unknown as User,
            ],
          })),
        ],
      });
      validationLoader = TestbedHarnessEnvironment.loader(validationSpectator.fixture);
      validationSpectator.detectChanges();
      await validationSpectator.fixture.whenStable();

      // First ensure STIG requirements are met
      patchForm(validationSpectator, {
        min_password_age: 1,
        max_password_age: 60,
        min_password_length: 15,
        password_history_length: 5,
        password_complexity_ruleset: [
          PasswordComplexityRuleset.Upper,
          PasswordComplexityRuleset.Lower,
          PasswordComplexityRuleset.Number,
          PasswordComplexityRuleset.Special,
        ],
      });

      await setStigToggle(validationLoader, true);

      // Wait for async operations to complete
      await validationSpectator.fixture.whenStable();
      validationSpectator.detectChanges();

      expect(errorsOf(formOf(validationSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });

      // The error message should be displayed in the stig-errors element showing missing requirements
      const errorElement = validationSpectator.query('.stig-errors');
      expect(errorElement).toBeTruthy();
      expect(errorElement?.textContent).toContain('Requirements to enable STIG mode:');

      // Verify all 5 requirement errors are shown
      expect(errorElement?.textContent).toContain('Global Two-Factor Authentication must be enabled.');
      expect(errorElement?.textContent).toContain('SSH Two-Factor Authentication must be enabled.');
      expect(errorElement?.textContent).toContain('The apps service must be disabled and the pool unset.');
      expect(errorElement?.textContent).toContain('The root user must have their password disabled.');
      expect(errorElement?.textContent).toContain('The truenas_admin user must have their password disabled.');
      expect(errorElement?.textContent).toContain('The current user must be logged in with 2FA.');

      // Verify the warning is shown in stig-hints
      const hintElement = validationSpectator.query('.stig-hints');
      expect(hintElement?.textContent).toContain('Optional requirements to enable STIG mode:');
      expect(hintElement?.textContent).toContain('All users must have 2FA enabled and set up.');

      expect(validationSpectator.component.canSubmit()).toBe(false);
    });

    it('shows no validation errors when all requirements are satisfied', async () => {
      // Create component with all requirements satisfied (using defaults)
      validationSpectator = createValidationComponent({
        providers: [
          mockProvider(ApiService, createStigRequirementsApiMock()),
        ],
      });
      validationLoader = TestbedHarnessEnvironment.loader(validationSpectator.fixture);
      validationSpectator.detectChanges();
      await validationSpectator.fixture.whenStable();

      // Set valid STIG values
      patchForm(validationSpectator, {
        min_password_age: 1,
        max_password_age: 60,
        min_password_length: 15,
        password_history_length: 5,
        password_complexity_ruleset: [
          PasswordComplexityRuleset.Upper,
          PasswordComplexityRuleset.Lower,
          PasswordComplexityRuleset.Number,
          PasswordComplexityRuleset.Special,
        ],
      });

      await setStigToggle(validationLoader, true);

      // Wait for async operations to complete
      await validationSpectator.fixture.whenStable();
      validationSpectator.detectChanges();

      // Check that the form control does NOT have any errors
      expect(errorsOf(formOf(validationSpectator).enable_gpos_stig)).toBeNull();

      // Verify no requirement error messages are shown in the DOM
      const errorElements = validationSpectator.queryAll('.stig-errors');
      const requirementsError = errorElements.find((el) => el.textContent?.includes('Requirements to enable STIG mode:'));
      expect(requirementsError).toBeFalsy();

      // Verify no warning messages are shown in the DOM
      const hintElements = validationSpectator.queryAll('.stig-hints');
      const warningsHint = hintElements.find((el) => el.textContent?.includes('Optional requirements to enable STIG mode:'));
      expect(warningsHint).toBeFalsy();

      // The host-owned Save should be enabled
      expect(validationSpectator.component.canSubmit()).toBe(true);
    });

    it('removes stigRequirementsNotMet error when requirements become satisfied', async () => {
      // Start with all requirements NOT satisfied
      const apiServiceMock = createStigRequirementsApiMock({
        twoFactorEnabled: false,
        twoFactorSshEnabled: false,
        dockerStatus: DockerStatus.Running,
        currentUserHas2fa: false,
        currentSessionIs2fa: false,
        rootPasswordDisabled: false,
        adminPasswordDisabled: false,
      });

      validationSpectator = createValidationComponent({
        providers: [
          mockProvider(ApiService, apiServiceMock),
        ],
      });
      validationLoader = TestbedHarnessEnvironment.loader(validationSpectator.fixture);
      validationSpectator.detectChanges();
      await validationSpectator.fixture.whenStable();

      // Enable STIG to trigger the error
      await setStigToggle(validationLoader, true);

      await validationSpectator.fixture.whenStable();
      validationSpectator.detectChanges();

      // Verify stigRequirementsNotMet error is present
      expect(errorsOf(formOf(validationSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });

      // Now mock all requirements as satisfied by replacing the implementation
      const satisfiedMock = createStigRequirementsApiMock();
      (apiServiceMock.call as jest.Mock).mockImplementation(satisfiedMock.call);

      // Toggle STIG off and on to trigger re-check with new mocks
      await setStigToggle(validationLoader, false);
      await setStigToggle(validationLoader, true);

      await validationSpectator.fixture.whenStable();
      validationSpectator.detectChanges();

      // Verify stigRequirementsNotMet error is removed
      expect(errorsOf(formOf(validationSpectator).enable_gpos_stig)).toBeNull();
    });

    it('shows error when current user is root', async () => {
      const rootUserSpectator = await setupStigRequirementTest(
        createValidationComponent,
        { currentUserPwName: 'root' },
      );

      const errorElement = rootUserSpectator.query('.stig-errors');
      expect(errorElement).toBeTruthy();
      expect(errorElement?.textContent).toContain('You must log in as a user other than root with admin access');
      expect(errorsOf(formOf(rootUserSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });
    });

    it('shows error when current user is truenas_admin', async () => {
      const adminUserSpectator = await setupStigRequirementTest(
        createValidationComponent,
        { currentUserPwName: 'truenas_admin' },
      );

      const errorElement = adminUserSpectator.query('.stig-errors');
      expect(errorElement).toBeTruthy();
      expect(errorElement?.textContent).toContain('You must log in as a user other than root with admin access');
      expect(errorsOf(formOf(adminUserSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });
    });

    it('shows error when user has 2FA configured but session is not 2FA', async () => {
      const sessionNot2faSpectator = await setupStigRequirementTest(
        createValidationComponent,
        { currentSessionIs2fa: false },
      );

      const errorElement = sessionNot2faSpectator.query('.stig-errors');
      expect(errorElement).toBeTruthy();
      expect(errorElement?.textContent).toContain('You must be logged in with 2FA. If you have already configured 2FA');
      expect(errorsOf(formOf(sessionNot2faSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });
    });

    it('shows error when user does not have 2FA configured', async () => {
      const userNo2faSpectator = await setupStigRequirementTest(
        createValidationComponent,
        { currentUserHas2fa: false, currentSessionIs2fa: false },
      );

      const errorElement = userNo2faSpectator.query('.stig-errors');
      expect(errorElement).toBeTruthy();
      expect(errorElement?.textContent).toContain('The current user must be logged in with 2FA. After configuring 2FA, you will have to log out and log back in again');
      expect(errorsOf(formOf(userNo2faSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });
    });

    it('gives every requirement link its own test id when several share a label', async () => {
      const multipleDisablesSpectator = await setupStigRequirementTest(
        createValidationComponent,
        { dockerStatus: DockerStatus.Running, rootPasswordDisabled: false, adminPasswordDisabled: false },
      );

      const testIds = Array.from(multipleDisablesSpectator.queryAll('.stig-errors [data-test]'))
        .map((element) => element.getAttribute('data-test'));

      expect(testIds).toEqual([
        'link-configure-apps-service',
        'link-configure-root-password',
        'link-configure-admin-password',
      ]);
    });
  });

  describe('STIG Error Navigation Links', () => {
    // Component factory for testing navigation/action behaviors when STIG requirements are not met
    const createTwoFactorTestComponent = createComponentFactory({
      component: SystemSecurityFormComponent,
      providers: [
        ...ixFormTestingProviders(),
        mockProvider(FormSidePanelService, {
          open: jest.fn(() => SlideInResult.empty()),
          openForm: jest.fn(() => SlideInResult.empty()),
        }),
        mockProvider(NavigateAndHighlightService, {
          navigateAndHighlight: jest.fn(),
          scrollIntoView: jest.fn(),
        }),
        mockProvider(ErrorHandlerService, {
          withErrorHandler: jest.fn(() => (source$: Observable<unknown>) => source$),
        }),
        mockProvider(Router, {
          navigate: jest.fn(() => Promise.resolve()),
        }),
        mockAuth(),
        mockProvider(ApiService, createStigRequirementsApiMock({
          twoFactorEnabled: false,
          twoFactorSshEnabled: false,
          rootPasswordDisabled: false,
          adminPasswordDisabled: false,
          currentSessionIs2fa: false,
        })),
      ],
    });

    it('opens the user edit side panel when clicking the configure button for root/truenas_admin error', async () => {
      const navigationSpectator = createTwoFactorTestComponent();
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();
      const formPanel = navigationSpectator.inject(FormSidePanelService);

      const openSpy = jest.spyOn(formPanel, 'open').mockReturnValue(SlideInResult.empty());

      // Trigger setupStigRequirements - should show root/admin password requirement
      await setStig(TestbedHarnessEnvironment.loader(navigationSpectator.fixture), true);
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();

      // Find the Configure button for the root/admin password requirement
      const errorMessages = navigationSpectator.queryAll('.stig-errors li');
      const passwordError = errorMessages.find((el) => el.textContent.includes('root user'));
      expect(passwordError).toBeTruthy();

      const configureButton = passwordError.querySelector('.link-button') as HTMLElement;
      expect(configureButton).toBeTruthy();

      // Click the Configure button
      configureButton.click();

      expect(openSpy).toHaveBeenCalledWith(UserFormComponent, {
        title: 'Edit User',
        inputs: { editUser: { username: 'root', password_disabled: false } as User },
      });
    });

    it('navigates to Advanced Settings and opens Global Two-Factor Auth form when clicking Configure', async () => {
      const navigationSpectator = createTwoFactorTestComponent();
      const formPanel = navigationSpectator.inject(FormSidePanelService);

      // Trigger setupStigRequirements - should show "Global Two-Factor Authentication" requirement
      await setStig(TestbedHarnessEnvironment.loader(navigationSpectator.fixture), true);
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();

      // Find the Configure button for the 2FA requirement
      const errorMessages = navigationSpectator.queryAll('.stig-errors li');
      const twoFactorError = errorMessages.find((el) => el.textContent.includes('Global Two-Factor Authentication'));
      expect(twoFactorError).toBeTruthy();

      const configureButton = twoFactorError.querySelector('.link-button') as HTMLElement;
      expect(configureButton).toBeTruthy();

      // Click the Configure button
      configureButton.click();


      // Wait for navigation promise to resolve and action to be called
      await navigationSpectator.fixture.whenStable();

      // Verify the Global 2FA form was opened after navigation
      expect(formPanel.openForm).toHaveBeenCalledWith(
        expect.anything(),
        {
          title: 'Global Two-Factor Authentication',
          editData: { enabled: false, window: undefined, ssh: false },
        },
      );
    });

    it('opens Global Two-Factor Auth form when clicking SSH 2FA configure button', async () => {
      const navigationSpectator = createTwoFactorTestComponent();
      const formPanel = navigationSpectator.inject(FormSidePanelService);

      // Trigger setupStigRequirements - should show SSH 2FA requirement
      await setStig(TestbedHarnessEnvironment.loader(navigationSpectator.fixture), true);
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();

      // Find the Configure button for SSH 2FA requirement
      const errorMessages = navigationSpectator.queryAll('.stig-errors li');
      const sshTwoFactorError = errorMessages.find((el) => el.textContent.includes('SSH Two-Factor Authentication'));
      expect(sshTwoFactorError).toBeTruthy();

      const configureButton = sshTwoFactorError.querySelector('.link-button') as HTMLElement;
      expect(configureButton).toBeTruthy();

      // Click the Configure button
      configureButton.click();

      // Verify the Global 2FA form was opened with the correct data
      expect(formPanel.openForm).toHaveBeenCalledWith(
        expect.anything(),
        {
          title: 'Global Two-Factor Authentication',
          editData: { enabled: false, window: undefined, ssh: false },
        },
      );
    });


    it('marks form as pristine before navigating to avoid unsaved changes dialog', async () => {
      const navigationSpectator = createTwoFactorTestComponent();
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();
      jest.spyOn(navigationSpectator.inject(Router), 'navigate').mockResolvedValue(true);

      // Trigger setupStigRequirements
      await setStig(TestbedHarnessEnvironment.loader(navigationSpectator.fixture), true);
      navigationSpectator.detectChanges();
      await navigationSpectator.fixture.whenStable();

      // Mark form as dirty
      formOf(navigationSpectator)().markAsDirty();
      expect(formOf(navigationSpectator)().dirty()).toBe(true);

      // Find any Configure button and click it
      const configureButton = navigationSpectator.query('.link-button') as HTMLElement;
      expect(configureButton).toBeTruthy();

      configureButton.click();

      // Form should be marked as pristine before navigation
      expect(formOf(navigationSpectator)().dirty()).toBe(false);
    });

    it('re-evaluates STIG requirements after user edit form is closed', async () => {
      // Create a scenario where root password is initially not disabled
      const apiServiceMock = createStigRequirementsApiMock({
        rootPasswordDisabled: false,
      });

      const reevaluationSpectator = createTwoFactorTestComponent({
        providers: [
          mockProvider(ApiService, apiServiceMock),
        ],
      });
      reevaluationSpectator.detectChanges();
      await reevaluationSpectator.fixture.whenStable();
      const formPanel = reevaluationSpectator.inject(FormSidePanelService);

      // Simulate the side panel closing with a successful save
      jest.spyOn(formPanel, 'open').mockReturnValue(SlideInResult.success(true));

      // Enable STIG mode to trigger requirement check
      await setStig(TestbedHarnessEnvironment.loader(reevaluationSpectator.fixture), true);
      reevaluationSpectator.detectChanges();
      await reevaluationSpectator.fixture.whenStable();

      // Verify the root password error is present
      let errorElement = reevaluationSpectator.query('.stig-errors');
      expect(errorElement?.textContent).toContain('The root user must have their password disabled.');
      expect(errorsOf(formOf(reevaluationSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });

      // Find and click the Configure button for root password
      const errorMessages = reevaluationSpectator.queryAll('.stig-errors li');
      const passwordError = errorMessages.find((el) => el.textContent.includes('root user'));
      const configureButton = passwordError.querySelector('.link-button') as HTMLElement;

      // Update mock to simulate the password being disabled after form closes
      (apiServiceMock.call as jest.Mock).mockImplementation((method: string, params?: MockParams) => {
        if (method === 'auth.twofactor.config') {
          return of({ enabled: true, services: { ssh: true } });
        }
        if (method === 'user.query') {
          if (Array.isArray(params) && params[0] && Array.isArray(params[0]) && params[0][0]?.[0] === 'local') {
            // Now return root user with password disabled
            return of([
              { username: 'root', password_disabled: true } as User,
              { username: 'truenas_admin', password_disabled: true } as User,
            ]);
          }
          return of([]);
        }
        if (method === 'docker.status') {
          return of({ status: DockerStatus.Unconfigured, description: '' });
        }
        if (method === 'auth.me') {
          return of({
            pw_name: 'testuser',
            two_factor_config: { secret_configured: true },
          });
        }
        if (method === 'auth.sessions') {
          return of([{ current: true, credentials: CredentialType.TwoFactor }]);
        }
        return of(null);
      });

      // Click the configure button to open the user edit form
      configureButton.click();

      // Wait for the slidein observable to complete (simulating closing the form)
      await reevaluationSpectator.fixture.whenStable();
      reevaluationSpectator.detectChanges();

      // Verify the error is now gone
      errorElement = reevaluationSpectator.query('.stig-errors');
      const errorText = errorElement?.textContent || '';
      expect(errorText).not.toContain('The root user must have their password disabled.');

      // Verify the stigRequirementsNotMet error is cleared
      expect(errorsOf(formOf(reevaluationSpectator).enable_gpos_stig)).toBeNull();
    });

    it('re-evaluates STIG requirements after global 2FA form is closed', async () => {
      // Create a scenario where 2FA is initially not enabled
      const apiServiceMock = createStigRequirementsApiMock({
        twoFactorEnabled: false,
      });

      const reevaluationSpectator = createTwoFactorTestComponent({
        providers: [
          mockProvider(ApiService, apiServiceMock),
        ],
      });
      const formPanel = reevaluationSpectator.inject(FormSidePanelService);

      // Simulate the side panel closing with a successful save
      jest.spyOn(formPanel, 'openForm').mockReturnValue(SlideInResult.success(true));

      // Enable STIG mode to trigger requirement check
      await setStig(TestbedHarnessEnvironment.loader(reevaluationSpectator.fixture), true);
      reevaluationSpectator.detectChanges();
      await reevaluationSpectator.fixture.whenStable();

      // Verify the 2FA error is present
      let errorElement = reevaluationSpectator.query('.stig-errors');
      expect(errorElement?.textContent).toContain('Global Two-Factor Authentication must be enabled.');
      expect(errorsOf(formOf(reevaluationSpectator).enable_gpos_stig)).toEqual({
        stigRequirementsNotMet: 'STIG mode cannot be enabled until the requirements below are met.',
      });

      // Find and click the Configure button for 2FA
      const errorMessages = reevaluationSpectator.queryAll('.stig-errors li');
      const twoFactorError = errorMessages.find((el) => el.textContent.includes('Global Two-Factor Authentication'));
      const configureButton = twoFactorError.querySelector('.link-button') as HTMLElement;

      // Update mock to simulate 2FA being enabled after form closes
      (apiServiceMock.call as jest.Mock).mockImplementation((method: string, params?: MockParams) => {
        if (method === 'auth.twofactor.config') {
          // Now return 2FA as enabled
          return of({ enabled: true, services: { ssh: true } });
        }
        if (method === 'user.query') {
          if (Array.isArray(params) && params[0] && Array.isArray(params[0]) && params[0][0]?.[0] === 'local') {
            return of([
              { username: 'root', password_disabled: false } as User,
              { username: 'truenas_admin', password_disabled: false } as User,
            ]);
          }
          return of([]);
        }
        if (method === 'docker.status') {
          return of({ status: DockerStatus.Unconfigured, description: '' });
        }
        if (method === 'auth.me') {
          return of({
            pw_name: 'testuser',
            two_factor_config: { secret_configured: true },
          });
        }
        if (method === 'auth.sessions') {
          return of([{ current: true, credentials: CredentialType.TwoFactor }]);
        }
        return of(null);
      });

      // Click the configure button to open the 2FA form
      configureButton.click();

      // Wait for the slidein observable to complete (simulating closing the form)
      await reevaluationSpectator.fixture.whenStable();
      reevaluationSpectator.detectChanges();

      // Verify the 2FA error is now gone
      errorElement = reevaluationSpectator.query('.stig-errors');
      const errorText = errorElement?.textContent || '';
      expect(errorText).not.toContain('Global Two-Factor Authentication must be enabled.');

      // Note: Other requirements (root/admin password) will still be present,
      // so we just verify that the 2FA error is gone, not that all errors are cleared
    });
  });
});
