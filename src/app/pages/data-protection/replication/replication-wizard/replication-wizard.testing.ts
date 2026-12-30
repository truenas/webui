import { HarnessLoader, HarnessPredicate } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  FormFieldHarnessFilters, TnButtonHarness, TnCheckboxHarness, TnFilePickerHarness, TnFormFieldHarness, TnRadioHarness,
  TnSelectHarness,
} from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Direction } from 'app/enums/direction.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { KeychainCredential } from 'app/interfaces/keychain-credential.interface';
import { PeriodicSnapshotTask } from 'app/interfaces/periodic-snapshot-task.interface';
import { ReplicationTask } from 'app/interfaces/replication-task.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { SummaryComponent } from 'app/modules/summary/summary.component';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReplicationWizardComponent } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.component';
import { ReplicationWizardModel } from 'app/pages/data-protection/replication/replication-wizard/replication-wizard.model';
import { DatasetService } from 'app/services/dataset/dataset.service';

/**
 * The wizard's steps render groups of one model the wizard owns, so their specs mount the whole wizard: a
 * step on its own has no tree to bind. This is the setup they share.
 */

/** A `tn-form-field` found by its label, for the file picker it wraps. */
class FilePickerFieldHarness extends TnFormFieldHarness {
  static override readonly hostSelector = 'tn-form-field';

  readonly picker = this.locatorFor(TnFilePickerHarness);

  static override with(options: FormFieldHarnessFilters = {}): HarnessPredicate<FilePickerFieldHarness> {
    return new HarnessPredicate(FilePickerFieldHarness, options)
      .addOption('label', options.label, (harness, label) => {
        return HarnessPredicate.stringMatches(harness.getLabel(), label);
      });
  }
}

/** A push task to load from Load Previous Replication Task, as `task1 (never ran)`. */
export const existingTasks = [
  {
    id: 1,
    name: 'task1',
    direction: Direction.Push,
    ssh_credentials: { id: 123 },
    source_datasets: ['pool21', 'pool22'],
    target_dataset: 'pool23',
    transport: TransportMode.Ssh,
  },
] as ReplicationTask[];

export const replicationWizardFactory = createComponentFactory({
  component: ReplicationWizardComponent,
  declarations: [MockComponent(SummaryComponent)],
  providers: [
    mockAuth(),
    mockApi([
      mockQuery('keychaincredential.query', [
        { id: 7, name: 'root-ssh-connection', attributes: { username: 'root' } },
        { id: 123, name: 'non-root-ssh-connection', attributes: { username: 'user1' } },
      ] as KeychainCredential[]),
      mockQuery('replication.query', existingTasks as unknown as WebUiQueryEntity<'replication.query'>[]),
      mockCall('replication.count_eligible_manual_snapshots', { total: 0, eligible: 0 }),
      mockCall('replication.target_unmatched_snapshots', {}),
      mockQuery('pool.snapshottask.query', []),
      mockCall('pool.snapshottask.create', { id: 33 } as PeriodicSnapshotTask),
      mockCall('pool.snapshot.create', null),
      mockCall('replication.create', existingTasks[0] as unknown as CallResponse<WebUiApiDirectory, 'replication.create'>),
    ]),
    mockProvider(DatasetService, {
      getDatasetNodeProvider: jest.fn(() => jest.fn(() => of([]))),
    }),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
    }),
    mockProvider(FormSidePanelService),
    mockProvider(SnackbarService),
    mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
  ],
});

export interface ReplicationWizardTestbed {
  spectator: Spectator<ReplicationWizardComponent>;
  loader: HarnessLoader;
  /** The wizard's field tree, for the field state (disabled, errors) a harness cannot read. */
  tree: () => FieldTree<ReplicationWizardModel>;
  /** The wizard's model, read off its field tree. */
  model: () => ReplicationWizardModel;
  control: (label: string) => Promise<TnFormControlHarness>;
  checkbox: (label: string) => Promise<TnCheckboxHarness>;
  radio: (label: string) => Promise<TnRadioHarness>;
  /** The file picker under a field label: Source or Destination. */
  explorer: (label: string) => Promise<TnFilePickerHarness>;
  /** The SSH Connection select of whichever end is remote; only one shows at a time. */
  sshConnection: () => Promise<TnSelectHarness>;
  button: (label: string) => Promise<TnButtonHarness>;
  /** Lets the step's debounced snapshot count (300 ms) fire. The testbed runs on Jest fake timers. */
  settleCount: () => Promise<void>;
}

/**
 * Mounts the wizard on Jest fake timers, installed first so the step's debounced count is scheduled on them.
 * They also advance with real time, since harness interactions (selects, overlays) wait on timers of their
 * own; `settleCount` jumps the count's debounce instead of waiting it out. Pair it with
 * `afterEach(() => jest.useRealTimers())`.
 */
export async function setupReplicationWizard(): Promise<ReplicationWizardTestbed> {
  jest.useFakeTimers({ advanceTimers: true });
  const spectator = replicationWizardFactory();
  const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  await spectator.fixture.whenStable();

  const tree = (): FieldTree<ReplicationWizardModel> => {
    return (spectator.component as unknown as { form: FieldTree<ReplicationWizardModel> }).form;
  };
  return {
    spectator,
    loader,
    tree,
    model: () => tree()().value(),
    control: (label) => loader.getHarness(TnFormControlHarness.with({ label })),
    checkbox: (label) => loader.getHarness(TnCheckboxHarness.with({ label })),
    radio: (label) => loader.getHarness(TnRadioHarness.with({ label })),
    explorer: async (label) => (await loader.getHarness(FilePickerFieldHarness.with({ label }))).picker(),
    sshConnection: () => loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-ssh-credentials-select' })),
    button: (label) => loader.getHarness(TnButtonHarness.with({ label })),
    settleCount: async () => {
      await jest.advanceTimersByTimeAsync(300);
      spectator.detectChanges();
      await spectator.fixture.whenStable();
    },
  };
}
