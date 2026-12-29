import { HarnessLoader, HarnessPredicate } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { CallResponse } from '@truenas/api-client';
import {
  FormFieldHarnessFilters, TnChipInputHarness, TnFormFieldHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { LifetimeUnit } from 'app/enums/lifetime-unit.enum';
import { KeychainCredential } from 'app/interfaces/keychain-credential.interface';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { LanguageService } from 'app/modules/language/language.service';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  ReplicationFormComponent,
} from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { ReplicationFormModel } from 'app/pages/data-protection/replication/replication-form/replication-form.model';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { ReplicationService } from 'app/services/replication.service';
import { selectTimezone } from 'app/store/system-config/system-config.selectors';

/**
 * The replication form's sections render groups of one model the form owns, so their specs mount the whole
 * form: a section on its own has no tree to bind. This is the setup they share.
 */

/** A `tn-form-field` found by its label, for the chip input it wraps: `TnChipInputHarness` has no label filter. */
export class ChipFieldHarness extends TnFormFieldHarness {
  static override readonly hostSelector = 'tn-form-field';

  readonly chipInput = this.locatorFor(TnChipInputHarness);

  static override with(options: FormFieldHarnessFilters = {}): HarnessPredicate<ChipFieldHarness> {
    return new HarnessPredicate(ChipFieldHarness, options)
      .addOption('label', options.label, (harness, label) => {
        return HarnessPredicate.stringMatches(harness.getLabel(), label);
      });
  }
}

/** What the local explorers list through. */
export const localNodeProvider = jest.fn(() => of([]));
/** What an explorer on the other end of an SSH connection lists through. */
export const remoteNodeProvider = jest.fn(() => of([]));

export const replicationFormFactory = createComponentFactory({
  component: ReplicationFormComponent,
  providers: [
    ...ixFormTestingProviders(),
    mockAuth(),
    mockApi([
      mockQuery('keychaincredential.query', [
        { id: 1, name: 'connection 1', attributes: { username: 'root' } },
        { id: 2, name: 'connection 2', attributes: { username: 'root' } },
        { id: 123, name: 'non-root-ssh-connection', attributes: { username: 'user1' } },
      ] as KeychainCredential[]),
      mockQuery('pool.snapshottask.query', [
        {
          id: 1,
          dataset: 'files',
          naming_schema: 'auto-%Y-%m',
          lifetime_value: 2,
          lifetime_unit: LifetimeUnit.Week,
          enabled: true,
        },
        {
          id: 2,
          dataset: 'system',
          naming_schema: '%Y-%m-%d',
          lifetime_value: 1,
          lifetime_unit: LifetimeUnit.Day,
          enabled: false,
        },
      ] as PeriodicSnapshotTask[]),
      mockCall('replication.count_eligible_manual_snapshots', {
        eligible: 3,
        total: 5,
      }),
      mockCall('replication.create', { id: 1 } as unknown as CallResponse<WebUiApiDirectory, 'replication.create'>),
      mockCall('replication.update', { id: 1 } as unknown as CallResponse<WebUiApiDirectory, 'replication.update'>),
    ]),
    mockProvider(DatasetService, {
      getDatasetNodeProvider: jest.fn(() => localNodeProvider),
    }),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
    }),
    mockProvider(SnackbarService),
    mockProvider(FormSidePanelService),
    mockProvider(LanguageService),
    mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
    provideMockStore({
      selectors: [{ selector: selectTimezone, value: 'America/New_York' }],
    }),
  ],
  // Replaces the component's own providers, so the real SignalFormErrors goes back in beside the mock.
  componentProviders: [
    SignalFormErrors,
    mockProvider(ReplicationService, {
      getTreeNodeProvider: jest.fn(() => remoteNodeProvider),
      generateEncryptionHexKey: jest.fn(() => 'generated'),
    }),
  ],
});

export interface ReplicationFormTestbed {
  spectator: Spectator<ReplicationFormComponent>;
  loader: HarnessLoader;
  /** A loader inside one section, e.g. `section('source')`: Begin and End appear in two of them. */
  section: (name: 'general' | 'transport' | 'source' | 'target' | 'schedule') => Promise<HarnessLoader>;
  /** The form's model, read off its field tree. */
  model: () => ReplicationFormModel;
  /** The form's field tree, for the field state (disabled, errors) a harness cannot read. */
  tree: () => FieldTree<ReplicationFormModel>;
}

export async function setupReplicationForm(
  props: { replicationToEdit?: ReplicationTask } = {},
): Promise<ReplicationFormTestbed> {
  const spectator = replicationFormFactory({ props });
  const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  await spectator.fixture.whenStable();

  const tree = (): FieldTree<ReplicationFormModel> => {
    return (spectator.component as unknown as { form: FieldTree<ReplicationFormModel> }).form;
  };
  return {
    spectator,
    loader,
    section: (name) => loader.getChildLoader(`ix-replication-${name}-section`),
    tree,
    model: () => tree()().value(),
  };
}

/** Sets a value straight on the model, for what the section under test reads from another section. */
export async function setReplicationValue<
  G extends keyof ReplicationFormModel,
  K extends keyof ReplicationFormModel[G],
>(
  testbed: ReplicationFormTestbed,
  group: G,
  field: K,
  value: ReplicationFormModel[G][K],
): Promise<void> {
  const groupTree = testbed.tree()[group] as unknown as Record<K, FieldTree<ReplicationFormModel[G][K]>>;
  // The field tree's value type is conditional on the model's, which TypeScript cannot resolve for a generic key.
  groupTree[field]().value.set(value as never);
  testbed.spectator.detectChanges();
  await testbed.spectator.fixture.whenStable();
}
