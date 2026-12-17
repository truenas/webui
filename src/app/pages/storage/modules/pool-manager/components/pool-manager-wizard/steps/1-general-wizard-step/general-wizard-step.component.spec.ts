import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal } from '@angular/core';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  TnFormFieldHarness, TnRadioHarness, TnStepperComponent,
} from '@truenas/ui-components';
import { of, Subject } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { EntitlementReason } from 'app/enums/entitlement-reason.enum';
import { helptextPoolCreation } from 'app/helptext/storage/volumes/pool-creation/pool-creation';
import { Pool } from 'app/interfaces/pool.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { PoolWarningsComponent } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/components/pool-warnings/pool-warnings.component';
import {
  GeneralWizardStepComponent,
} from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/1-general-wizard-step/general-wizard-step.component';
import { PoolWizardNameValidationService } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/1-general-wizard-step/pool-wizard-name-validation.service';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { DiskStore } from 'app/pages/storage/modules/pool-manager/store/disk.store';
import { PoolManagerStore } from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import { selectEntitlements } from 'app/store/entitlements/entitlements.selectors';

describe('GeneralWizardStepComponent', () => {
  let spectator: Spectator<GeneralWizardStepComponent>;
  let loader: HarnessLoader;

  const startOver$ = new Subject<void>();

  const createComponent = createComponentFactory({
    component: GeneralWizardStepComponent,
    imports: [
      PoolWarningsComponent,
    ],
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockQuery('pool.query', []),
        mockCall('pool.validate_name', true),
        mockCall('system.advanced.sed_global_password_is_set', false),
      ]),
      mockProvider(PoolWizardNameValidationService, {
        checkName: () => of(null),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(PoolManagerStore, {
        startOver$,
        isLoading: signal(false),
        hasSedCapableDisks: signal(false),
        encryptionType: signal(EncryptionType.None),
        setGeneralOptions: jest.fn(),
        setEncryptionOptions: jest.fn(),
        setDiskWarningOptions: jest.fn(),
      }),
      mockProvider(DiskStore, {
        selectableDisks: signal([]),
      }),
      provideMockStore({
        selectors: [
          // Loaded map with no gated keys, i.e. entitled to everything.
          { selector: selectEntitlements, value: {} },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  function getNameInput(): Promise<TnFormControlHarness> {
    return loader.getHarness(TnFormControlHarness.with({ label: 'Name' }));
  }

  function errorKinds(field: () => { errors: () => { kind: string }[] }): string[] {
    return field().errors().map((error) => error.kind);
  }

  /** The encryption type first: changing it clears the password fields, as picking it in the UI does. */
  async function fillSed(passwords: { sedPassword: string; sedPasswordConfirm: string }): Promise<void> {
    const form = spectator.component.form;
    form.name().value.set('testpool');
    form.encryptionType().value.set(EncryptionType.Sed);
    await spectator.fixture.whenStable();
    form.sedPassword().value.set(passwords.sedPassword);
    form.sedPasswordConfirm().value.set(passwords.sedPasswordConfirm);
    await spectator.fixture.whenStable();
  }

  function selectEncryptionType(label: string): Promise<void> {
    return loader.getHarness(TnRadioHarness.with({ label })).then((radio) => radio.check());
  }

  it('updates store when name is edited', async () => {
    const nameInput = await getNameInput();
    await nameInput.setValue('newpool');

    expect(spectator.inject(PoolManagerStore).setGeneralOptions).toHaveBeenCalledWith({
      name: 'newpool',
      nameErrors: null,
    });
  });

  it('shows encryption type radio group with None and Software options when no SED disks', async () => {
    // The group label lives on the wrapping tn-form-field; assert it so the options aren't
    // just checked positionally against whatever radios happen to be in the DOM.
    expect(await loader.getHarness(TnFormFieldHarness.with({ label: 'Encryption' }))).toBeTruthy();

    const radios = await loader.getAllHarnesses(TnRadioHarness);

    expect(radios).toHaveLength(2);
    expect(await radios[0].getLabelText()).toBe('None');
    expect(await radios[1].getLabelText()).toBe('Software Encryption (ZFS)');
  });

  it('shows warning when Software Encryption is selected', async () => {
    await selectEncryptionType('Software Encryption (ZFS)');

    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(
      expect.objectContaining({
        message: helptextPoolCreation.encryptionMessage,
        buttonText: 'I Understand',
      }),
    );
  });

  it('updates store when Software Encryption is selected', async () => {
    await selectEncryptionType('Software Encryption (ZFS)');
    spectator.detectChanges();

    const nameInput = await getNameInput();
    await nameInput.setValue('test');

    expect(spectator.inject(PoolManagerStore).setEncryptionOptions).toHaveBeenCalledWith({
      encryptionType: EncryptionType.Software,
      sedPassword: null,
    });
  });

  it('requires SED password when SED encryption type is selected', async () => {
    spectator.component.form.encryptionType().value.set(EncryptionType.Sed);
    // Whether a global password is set is answered on a microtask.
    await spectator.fixture.whenStable();

    expect(errorKinds(spectator.component.form.sedPassword)).toContain('required');
    expect(errorKinds(spectator.component.form.sedPasswordConfirm)).toContain('required');
  });

  it('validates that SED passwords match', async () => {
    await fillSed({ sedPassword: 'password123', sedPasswordConfirm: 'password456' });

    expect(errorKinds(spectator.component.form.sedPasswordConfirm)).toEqual(['matchOther']);

    spectator.component.form.sedPasswordConfirm().value.set('password123');

    expect(spectator.component.form.sedPasswordConfirm().errors()).toEqual([]);
    expect(spectator.component.form().invalid()).toBe(false);
  });

  it('updates store with SED password when SED is selected', async () => {
    await fillSed({ sedPassword: 'password123', sedPasswordConfirm: 'password123' });

    expect(spectator.inject(PoolManagerStore).setEncryptionOptions).toHaveBeenCalledWith({
      encryptionType: EncryptionType.Sed,
      sedPassword: 'password123',
    });
  });

  it('clears the SED passwords when the encryption type changes', async () => {
    await fillSed({ sedPassword: 'password123', sedPasswordConfirm: 'password123' });

    spectator.component.form.encryptionType().value.set(EncryptionType.None);
    await spectator.fixture.whenStable();

    expect(spectator.component.form.sedPassword().value()).toBe('');
    expect(spectator.component.form.sedPasswordConfirm().value()).toBe('');
    expect(spectator.inject(PoolManagerStore).setEncryptionOptions).toHaveBeenLastCalledWith({
      encryptionType: EncryptionType.None,
      sedPassword: null,
    });
  });

  it('does not require SED password when encryption type is None', async () => {
    await spectator.fixture.whenStable();

    expect(errorKinds(spectator.component.form.sedPassword)).not.toContain('required');
    expect(errorKinds(spectator.component.form.sedPasswordConfirm)).not.toContain('required');
  });

  it('flags a name already used by another pool', async () => {
    spectator.inject(MockApiService).mockQuery('pool.query', [{ name: 'tank' }] as Pool[]);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    await (await getNameInput()).setValue('tank');

    expect(errorKinds(spectator.component.form.name)).toEqual(['forbidden']);
    expect(spectator.inject(PoolManagerStore).setGeneralOptions).toHaveBeenLastCalledWith({
      name: 'tank',
      nameErrors: { forbidden: true },
    });
  });

  it('flags a name middleware rejects', async () => {
    const nameValidation = spectator.inject(PoolWizardNameValidationService);
    jest.spyOn(nameValidation, 'checkName').mockReturnValue(of('Invalid pool name'));
    jest.useFakeTimers();

    spectator.component.form.name().value.set('bad/name');
    spectator.detectChanges();
    for (let i = 0; i < 10 && jest.getTimerCount() > 0; i++) {
      await jest.advanceTimersByTimeAsync(100);
    }
    jest.useRealTimers();
    await spectator.fixture.whenStable();

    expect(nameValidation.checkName).toHaveBeenCalledWith('bad/name');
    expect(errorKinds(spectator.component.form.name)).toEqual(['invalidPoolName']);
    expect(spectator.inject(PoolManagerStore).setGeneralOptions).toHaveBeenLastCalledWith({
      name: 'bad/name',
      nameErrors: { invalidPoolName: true },
    });
  });

  it('sets encryption type to SED when adding VDEVs to SED pool', () => {
    const poolWithSed = { all_sed: true, name: 'testpool' } as Pool;
    spectator.setInput('isAddingVdevs', true);
    spectator.setInput('pool', poolWithSed);

    expect(spectator.component.form.encryptionType().value()).toBe(EncryptionType.Sed);
    expect(spectator.component.form.name().value()).toBe('testpool');
  });

  it('disables encryption fields when adding VDEVs', () => {
    spectator.setInput('isAddingVdevs', true);

    expect(spectator.component.form.encryptionType().disabled()).toBe(true);
    expect(spectator.component.form.sedPassword().disabled()).toBe(true);
    expect(spectator.component.form.sedPasswordConfirm().disabled()).toBe(true);
  });

  it('resets form to default encryption type (None) when Start Over is triggered', async () => {
    const form = spectator.component.form;
    form.name().value.set('Changed');
    form.encryptionType().value.set(EncryptionType.Software);
    await spectator.fixture.whenStable();

    spectator.inject(PoolManagerStore).startOver$.next();
    await spectator.fixture.whenStable();

    expect(form.encryptionType().value()).toBe(EncryptionType.None);
    expect(form.name().value()).toBe('');
  });
});

describe('GeneralWizardStepComponent with SED disks and no global password', () => {
  let spectator: Spectator<GeneralWizardStepComponent>;
  let loader: HarnessLoader;

  const startOver$ = new Subject<void>();
  // The store loads the disks after the step is created; tests that care flip this to `true` first.
  const isLoading = signal(false);

  const createComponent = createComponentFactory({
    component: GeneralWizardStepComponent,
    imports: [PoolWarningsComponent],
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockQuery('pool.query', []),
        mockCall('pool.validate_name', true),
        mockCall('system.advanced.sed_global_password_is_set', false),
      ]),
      mockProvider(PoolWizardNameValidationService, {
        checkName: () => of(null),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(PoolManagerStore, {
        startOver$,
        isLoading,
        hasSedCapableDisks: signal(true),
        encryptionType: signal(EncryptionType.None),
        setGeneralOptions: jest.fn(),
        setEncryptionOptions: jest.fn(),
        setDiskWarningOptions: jest.fn(),
      }),
      mockProvider(DiskStore, {
        selectableDisks: signal([]),
      }),
      provideMockStore({
        selectors: [
          // Loaded map with no gated keys, i.e. entitled to everything.
          { selector: selectEntitlements, value: {} },
        ],
      }),
    ],
  });

  beforeEach(() => {
    isLoading.set(false);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('offers no SED encryption option when the system is not entitled to SED', async () => {
    // Same SED-capable disks as the test below; only the entitlement differs.
    spectator.inject(MockStore).overrideSelector(selectEntitlements, {
      [EntitlementFeature.Sed]: {
        entitled: false,
        reason: EntitlementReason.NoLicense,
        message: 'This system is not licensed to use the SED feature.',
      },
    });
    spectator.inject(MockStore).refreshState();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    const sedRadio = await loader.getHarnessOrNull(TnRadioHarness.with({ label: 'Self-Encrypting Drives (SED)' }));
    expect(sedRadio).toBeNull();

    // Software encryption is ungated and sits beside it — proves the radio group rendered.
    expect(await loader.getHarnessOrNull(TnRadioHarness.with({ label: 'Software Encryption (ZFS)' }))).not.toBeNull();
  });

  it('shows info message when no global SED password is set', async () => {
    await (await loader.getHarness(TnRadioHarness.with({ label: 'Self-Encrypting Drives (SED)' }))).check();
    spectator.detectChanges();

    const infoMessage = spectator.query('ix-warning');
    expect(infoMessage).toBeTruthy();
    expect(infoMessage).toHaveText('The Global SED Password is a system-wide setting that applies to all pools using SED encryption.');
  });

  it('selects SED once the disk load finishes', () => {
    isLoading.set(true);
    spectator = createComponent();

    expect(spectator.component.form.encryptionType().value()).toBe(EncryptionType.None);

    isLoading.set(false);
    spectator.detectChanges();

    expect(spectator.component.form.encryptionType().value()).toBe(EncryptionType.Sed);
  });

  it('keeps an encryption type picked while the disks were loading', async () => {
    isLoading.set(true);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    await (await loader.getHarness(TnRadioHarness.with({ label: 'Software Encryption (ZFS)' }))).check();
    isLoading.set(false);
    spectator.detectChanges();

    expect(spectator.component.form.encryptionType().value()).toBe(EncryptionType.Software);
  });
});

describe('GeneralWizardStepComponent with existing SED password', () => {
  let spectator: Spectator<GeneralWizardStepComponent>;
  let loader: HarnessLoader;

  const startOver$ = new Subject<void>();

  const createComponent = createComponentFactory({
    component: GeneralWizardStepComponent,
    imports: [PoolWarningsComponent],
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockQuery('pool.query', []),
        mockCall('pool.validate_name', true),
        mockCall('system.advanced.sed_global_password_is_set', true),
      ]),
      mockProvider(PoolWizardNameValidationService, {
        checkName: () => of(null),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(PoolManagerStore, {
        startOver$,
        isLoading: signal(false),
        hasSedCapableDisks: signal(true),
        encryptionType: signal(EncryptionType.None),
        setGeneralOptions: jest.fn(),
        setEncryptionOptions: jest.fn(),
        setDiskWarningOptions: jest.fn(),
      }),
      mockProvider(DiskStore, {
        selectableDisks: signal([]),
      }),
      provideMockStore({
        selectors: [
          // Loaded map with no gated keys, i.e. entitled to everything.
          { selector: selectEntitlements, value: {} },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('shows warning message when global SED password is already set', async () => {
    await (await loader.getHarness(TnRadioHarness.with({ label: 'Self-Encrypting Drives (SED)' }))).check();
    spectator.detectChanges();

    const warningMessage = spectator.query('ix-warning');
    expect(warningMessage).toBeTruthy();
    expect(warningMessage).toHaveText(
      'A Global SED Password is already configured. Changing it only updates the password TrueNAS stores for unlocking drives (in Advanced Settings). It does not change the password on drives that are already initialized.',
    );
    expect(warningMessage).not.toHaveText('for all pools using SED encryption');
  });
});
