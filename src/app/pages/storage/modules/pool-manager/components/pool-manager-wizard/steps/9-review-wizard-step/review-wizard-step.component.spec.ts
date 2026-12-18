import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { computed, signal } from '@angular/core';
import {
  byTextContent, createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import {
  TnButtonHarness, TnCheckboxHarness, TnDialog, TnStepperComponent,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { GiB } from 'app/constants/bytes.constant';
import { mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockEntitlements } from 'app/core/testing/utils/mock-entitlements.utils';
import { DiskType } from 'app/enums/disk-type.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import { CreateVdevLayout, VDevType } from 'app/enums/v-dev-type.enum';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { FileSizePipe } from 'app/modules/pipes/file-size/file-size.pipe';
import { MapValuePipe } from 'app/modules/pipes/map-value/map-value.pipe';
import {
  InspectVdevsDialog,
} from 'app/pages/storage/modules/pool-manager/components/inspect-vdevs-dialog/inspect-vdevs-dialog.component';
import { DispersalStrategy } from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/2-enclosure-wizard-step/enclosure-wizard-step.component';
import {
  ReviewWizardStepComponent,
} from 'app/pages/storage/modules/pool-manager/components/pool-manager-wizard/steps/9-review-wizard-step/review-wizard-step.component';
import { EncryptionType } from 'app/pages/storage/modules/pool-manager/enums/encryption-type.enum';
import { PoolCreationSeverity } from 'app/pages/storage/modules/pool-manager/enums/pool-creation-severity';
import { PoolCreationWizardStep } from 'app/pages/storage/modules/pool-manager/enums/pool-creation-wizard-step.enum';
import {
  TopologyCategoryDescriptionPipe,
} from 'app/pages/storage/modules/pool-manager/pipes/topology-category-description.pipe';
import { PoolManagerValidationService } from 'app/pages/storage/modules/pool-manager/store/pool-manager-validation.service';
import {
  PoolManagerState,
  PoolManagerStore,
  SedDiskPasswords,
} from 'app/pages/storage/modules/pool-manager/store/pool-manager.store';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

describe('ReviewWizardStepComponent', () => {
  let spectator: Spectator<ReviewWizardStepComponent>;
  let loader: HarnessLoader;
  const state = {
    name: 'test-pool',
    encryptionType: EncryptionType.Software,
    topology: {
      [VDevType.Data]: {
        diskSize: 2 * GiB,
        vdevsNumber: 2,
        layout: CreateVdevLayout.Stripe,
        width: 3,
        diskType: DiskType.Hdd,
        vdevs: [[{ }], [{ }]],
      },
      [VDevType.Log]: {
        layout: CreateVdevLayout.Mirror,
        vdevs: [[
          { devname: 'sdc', size: 10 * GiB, type: DiskType.Ssd },
          { devname: 'sdd', size: 10 * GiB, type: DiskType.Ssd },
        ]],
        hasCustomDiskSelection: true,
      },
    },
    enclosures: [
      {
        name: 'ENC 1',
        id: 'id1',
      },
    ],
    enclosureSettings: {
      limitToSingleEnclosure: null,
    },
  } as PoolManagerState;
  const currentState = signal(state);
  const forceTopology = signal(false);
  const sedDiskPasswords = signal<SedDiskPasswords>({ changes: [], isValid: true });
  const poolManagerStoreMock = {
    sedDiskPasswords,
    setSedDiskPasswords: jest.fn(),
    name: computed(() => currentState().name),
    encryptionType: computed(() => currentState().encryptionType),
    topology: computed(() => currentState().topology),
    enclosures: computed(() => currentState().enclosures),
    enclosureSettings: computed(() => currentState().enclosureSettings),
    forceTopology,
    totalUsableCapacity: signal(2 * GiB),
  };

  beforeEach(() => {
    currentState.set(state);
    forceTopology.set(false);
    sedDiskPasswords.set({ changes: [], isValid: true });
  });

  const createComponent = createComponentFactory({
    component: ReviewWizardStepComponent,
    imports: [
      FileSizePipe,
      MapValuePipe,
      TopologyCategoryDescriptionPipe,
    ],
    providers: [
      mockProvider(TnStepperComponent),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      mockProvider(PoolManagerValidationService, {
        poolCreationErrors: signal([]),
      }),
      mockProvider(PoolManagerStore, poolManagerStoreMock),
      mockProvider(TnDialog),
      mockApi(),
      mockProvider(ErrorHandlerService),
      mockEntitlements([EntitlementFeature.Support]),
      mockAuth(),
    ],
  });

  function getSummaryItem(name: string): string {
    const value = spectator.query(byTextContent(name, { selector: '.summary-item .label' }))!.nextSibling!;
    return value.textContent!.replace(/\s+/g, ' ').trim();
  }

  describe('buttons', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('emits (createPool) when Create Pool is pressed', async () => {
      jest.spyOn(spectator.component.createPool, 'emit');
      const createPool = await loader.getHarness(TnButtonHarness.with({ label: 'Create Pool' }));
      await createPool.click();

      expect(spectator.component.createPool.emit).toHaveBeenCalled();
    });

    it('disables Create Pool while a per-disk SED password choice is incomplete', async () => {
      sedDiskPasswords.set({ changes: [], isValid: false });

      const createPool = await loader.getHarness(TnButtonHarness.with({ label: 'Create Pool' }));
      expect(await createPool.isDisabled()).toBe(true);
    });

    it('opens an Inspect VDEVs dialog when corresponding button is pressed', async () => {
      const inspectButton = await loader.getHarness(TnButtonHarness.with({ label: 'Inspect VDEVs' }));
      await inspectButton.click();

      expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(InspectVdevsDialog, {
        data: {
          topology: state.topology,
          enclosures: state.enclosures,
        },
        panelClass: 'inspect-vdevs-dialog',
      });
    });
  });

  describe('summary', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows pool name', () => {
      expect(getSummaryItem('Pool Name')).toBe('test-pool');
    });

    it('shows software encryption', () => {
      expect(getSummaryItem('Encryption')).toBe('Software (ZFS)');
    });

    it('shows hardware (SED) encryption', () => {
      currentState.set({
        ...state,
        encryptionType: EncryptionType.Sed,
      });
      spectator.detectChanges();

      expect(getSummaryItem('Encryption')).toBe('Hardware (SED)');
    });

    it('does not show encryption when encryption type is None', () => {
      currentState.set({
        ...state,
        encryptionType: EncryptionType.None,
      });
      spectator.detectChanges();

      expect(spectator.query(byTextContent('Encryption', { selector: '.summary-item .label' }))).toBeNull();
    });

    it('shows vdev summary', () => {
      expect(spectator.queryAll('.topology-summary .summary-item')).toHaveLength(2);
      expect(getSummaryItem('Data')).toBe('2 × STRIPE | 3 × 2 GiB (HDD)');
      expect(getSummaryItem('Log')).toBe('Manual layout | 1 × MIRROR | 2 × 10 GiB (SSD) sdc, sdd');
    });

    it('lists the disks of each manually selected vdev', () => {
      currentState.set({
        ...state,
        topology: {
          ...state.topology,
          [VDevType.Spare]: {
            layout: CreateVdevLayout.Stripe,
            diskSize: null,
            diskType: null,
            width: null,
            vdevs: [[
              { devname: 'sde', size: 10 * GiB, type: DiskType.Ssd },
              { devname: 'sdf', size: 10 * GiB, type: DiskType.Ssd },
            ]],
            hasCustomDiskSelection: true,
          },
        },
      } as PoolManagerState);
      spectator.detectChanges();

      expect(getSummaryItem('Spare')).toBe('Manual layout | 2 × 10 GiB (SSD) sde, sdf');
      expect(spectator.queryAll('.vdev-disks').map((item) => item.textContent!.trim())).toEqual(['sdc, sdd', 'sde, sdf']);
    });

    it('does not list disks of vdevs selected automatically', () => {
      const dataValue = spectator.query(byTextContent('Data', { selector: '.summary-item .label' }))!.nextElementSibling!;

      expect(dataValue.querySelectorAll('.vdev-disks')).toHaveLength(0);
    });

    it('shows total capacity', () => {
      expect(getSummaryItem('Est. Usable Capacity')).toBe('2 GiB');
    });

    it('says Maximize Dispersal when this dispersal strategy is used', () => {
      currentState.set({
        ...state,
        enclosureSettings: {
          maximizeEnclosureDispersal: true,
          limitToSingleEnclosure: null,
          dispersalStrategy: DispersalStrategy.Maximize,
        },
      });
      spectator.detectChanges();

      expect(getSummaryItem('Dispersal Strategy')).toBe('Maximize Dispersal');
    });

    it('shows if Limit To Enclosure option is used', () => {
      currentState.set({
        ...state,
        enclosureSettings: {
          maximizeEnclosureDispersal: false,
          limitToSingleEnclosure: 'id1',
          dispersalStrategy: DispersalStrategy.LimitToSingle,
        },
      });
      spectator.detectChanges();

      expect(getSummaryItem('Dispersal Strategy')).toBe('Limit To ENC 1 Enclosure');
    });

    it('handles start over logic', async () => {
      const startOver = await loader.getHarness(TnButtonHarness.with({ label: 'Start Over' }));
      await startOver.click();

      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(expect.objectContaining({
        title: 'Start Over',
      }));

      const store = spectator.inject(PoolManagerStore);
      expect(store.startOver).toHaveBeenCalled();
    });

    it('shows Start Over button when updating an existing pool', async () => {
      spectator.setInput('isAddingVdevs', true);
      spectator.detectChanges();

      const startOverButton = await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Start Over' }));
      expect(startOverButton).toBeTruthy();
    });
  });

  describe('validation', () => {
    beforeEach(() => {
      spectator = createComponent({
        providers: [
          mockProvider(PoolManagerStore, poolManagerStoreMock),
          mockProvider(PoolManagerValidationService, {
            poolCreationErrors: signal([
              {
                text: 'Some error #1',
                severity: PoolCreationSeverity.Error,
                step: PoolCreationWizardStep.General,
              },
              {
                text: 'Some warning #1',
                severity: PoolCreationSeverity.Warning,
                step: PoolCreationWizardStep.General,
              },
            ]),
          }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows list of validation errors from store', () => {
      const errorItem = spectator.query('.error.summary-item')!;
      expect(errorItem).toBeTruthy();
      expect(errorItem.innerHTML).toBe(' Some error #1 ');

      const warningItem = spectator.query('.warning.summary-item')!;
      expect(warningItem).toBeTruthy();
      expect(warningItem.innerHTML).toBe(' Some warning #1 ');
    });

    it('disables pool creation button once there are errors', async () => {
      const createPool = await loader.getHarness(TnButtonHarness.with({ label: 'Create Pool' }));
      expect(await createPool.isDisabled()).toBe(true);
    });
  });

  describe('force topology without a support entitlement', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows the Force checkbox', async () => {
      const checkbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Force' }));
      expect(checkbox).not.toBeNull();
    });

    it('updates the store when the Force checkbox is toggled', async () => {
      const checkbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Force' }));
      await checkbox.check();

      expect(spectator.inject(PoolManagerStore).setForceTopology).toHaveBeenLastCalledWith(true);
    });

    it('unchecks the Force checkbox when the store resets forceTopology (e.g. Start Over)', async () => {
      forceTopology.set(true);
      spectator.detectChanges();
      const checkbox = await loader.getHarness(TnCheckboxHarness.with({ label: 'Force' }));
      expect(await checkbox.isChecked()).toBe(true);

      forceTopology.set(false);
      spectator.detectChanges();
      expect(await checkbox.isChecked()).toBe(false);
    });
  });

  describe('force topology with a support entitlement', () => {
    it('hides the Force checkbox', async () => {
      spectator = createComponent({ providers: [mockEntitlements()] });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      const checkbox = await loader.getHarnessOrNull(TnCheckboxHarness.with({ label: 'Force' }));
      expect(checkbox).toBeNull();
    });
  });
});
