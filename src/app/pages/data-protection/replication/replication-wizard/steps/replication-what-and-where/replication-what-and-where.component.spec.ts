import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnButtonHarness,
  TnCheckboxHarness,
  TnDialog,
  TnInputHarness,
  TnRadioHarness,
  TnSelectHarness,
  TnStepperComponent,
  TnFilePickerHarness,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DatasetSource } from 'app/enums/dataset.enum';
import { Direction } from 'app/enums/direction.enum';
import { EncryptionKeyFormat } from 'app/enums/encryption-key-format.enum';
import { mntPath } from 'app/enums/mnt-path.enum';
import { TransportMode } from 'app/enums/transport-mode.enum';
import { helptextReplicationWizard } from 'app/helptext/data-protection/replication/replication-wizard';
import { KeychainCredential } from 'app/interfaces/keychain-credential.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import {
  SshCredentialsSelectComponent,
} from 'app/modules/forms/custom-selects/ssh-credentials-select/ssh-credentials-select.component';
import { ixManualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ReplicationFormComponent } from 'app/pages/data-protection/replication/replication-form/replication-form.component';
import { ReplicationWhatAndWhereComponent } from 'app/pages/data-protection/replication/replication-wizard/steps/replication-what-and-where/replication-what-and-where.component';
import { DatasetService } from 'app/services/dataset/dataset.service';

const existingTasks = [
  {
    id: 1,
    name: 'task1',
    direction: Direction.Push,
    ssh_credentials: { id: 123 },
    source_datasets: ['pool21', 'pool22'],
    target_dataset: 'pool23',
    transport: TransportMode.Ssh,
  },
];

describe('ReplicationWhatAndWhereComponent', () => {
  let spectator: Spectator<ReplicationWhatAndWhereComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: ReplicationWhatAndWhereComponent,
    imports: [
      ReactiveFormsModule,
      SshCredentialsSelectComponent,
    ],
    providers: [
      mockProvider(TnStepperComponent),
      mockAuth(),
      mockApi([
        mockQuery('keychaincredential.query', [
          {
            id: 123,
            name: 'non-root-ssh-connection',
            attributes: {
              username: 'user1',
            },
          },
        ] as KeychainCredential[]),
        mockQuery('replication.query', existingTasks as unknown as WebUiQueryEntity<'replication.query'>[]),
        mockCall('replication.count_eligible_manual_snapshots', { total: 0, eligible: 0 }),
      ]),
      mockProvider(DatasetService),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(),
        })),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of()),
      }),
      mockProvider(FormSidePanelService),
      mockProvider(LocaleService),
    ],
  });

  const getCheckbox = (name: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ selector: `[formControlName="${name}"]` }),
  );
  const setCheckbox = async (name: string, value: boolean): Promise<void> => {
    const checkbox = await getCheckbox(name);
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  };
  const getSelect = (name: string): Promise<TnSelectHarness> => loader.getHarness(
    TnSelectHarness.with({ selector: `[formControlName="${name}"]` }),
  );
  const getInput = (name: string): Promise<TnInputHarness> => loader.getHarness(
    TnInputHarness.with({ selector: `[formControlName="${name}"]` }),
  );
  const getExplorer = (name: string): Promise<TnFilePickerHarness> => loader.getHarness(
    TnFilePickerHarness.with({ selector: `[formControlName="${name}"]` }),
  );
  const setRadio = async (label: string): Promise<void> => {
    await (await loader.getHarness(TnRadioHarness.with({ label }))).check();
  };

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    await (await getSelect('source_datasets_from')).selectOption('On this System');
    await (await getSelect('target_dataset_from')).selectOption('On this System');
    await setCheckbox('recursive', true);
    await setCheckbox('custom_snapshots', true);
    await setCheckbox('encryption', true);
    await (await getExplorer('source_datasets')).setValue(['pool1/', 'pool2/']);
    await (await getExplorer('target_dataset')).setValue('pool3/');
    await (await getSelect('encryption_key_format')).selectOption('HEX');
  });

  it('generates payload which will inherit dataset encryption from its parent dataset', async () => {
    await setCheckbox('encryption_inherit', true);
    await setCheckbox('custom_snapshots', true);
    await (await getInput('name_regex')).setValue('.*');

    expect(spectator.component.getPayload()).toEqual({
      exist_replication: null,
      source_datasets_from: DatasetSource.Local,
      target_dataset_from: DatasetSource.Local,
      source_datasets: ['pool1/', 'pool2/'],
      target_dataset: 'pool3/',
      custom_snapshots: true,
      recursive: true,
      name_regex: '.*',
      encryption: true,
      encryption_inherit: true,
      name: 'pool1/,pool2/ - pool3/',
    });
  });

  it('returns fields when getPayload() is called', () => {
    expect(spectator.component.getPayload()).toEqual({
      exist_replication: null,
      source_datasets_from: DatasetSource.Local,
      target_dataset_from: DatasetSource.Local,
      source_datasets: ['pool1/', 'pool2/'],
      target_dataset: 'pool3/',
      custom_snapshots: true,
      recursive: true,
      name_regex: '',
      encryption: true,
      encryption_inherit: false,
      encryption_key_format: EncryptionKeyFormat.Hex,
      encryption_key_generate: true,
      encryption_key_location_truenasdb: true,
      name: 'pool1/,pool2/ - pool3/',
    });
  });

  it('returns summary when getSummary() is called', () => {
    expect(spectator.component.getSummary()).toEqual([
      { label: 'Source', value: 'pool1/,pool2/' },
      { label: 'Destination', value: 'pool3/' },
    ]);
  });

  it('opens sudo enabled dialog when choosing to existing ssh credential', async () => {
    await (await getSelect('source_datasets_from')).selectOption('On a Different System');
    await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');
    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      buttonText: 'Use Sudo For ZFS Commands',
      hideCheckbox: true,
      message: helptextReplicationWizard.sudoWarning,
      title: 'Sudo Enabled',
    });
  });

  it('when an existing name is entered, the "Next" button is disabled', async () => {
    const nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));

    await (await getInput('name')).setValue('task1');
    expect(await nextButton.isDisabled()).toBe(true);

    await (await getInput('name')).setValue('task3');
    await (await getInput('name_regex')).setValue('.*'); // Fill required regex field
    // Wait for async validation to complete
    spectator.fixture.detectChanges();
    await spectator.fixture.whenStable();
    expect(await nextButton.isDisabled()).toBe(false);
  });

  it('keeps "Next" disabled while the name is still being checked', async () => {
    const nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
    await (await getInput('name_regex')).setValue('.*');
    spectator.fixture.detectChanges();
    await spectator.fixture.whenStable();
    expect(await nextButton.isDisabled()).toBe(false);

    spectator.component.form.controls.name.markAsPending();

    expect(spectator.component.completed()).toBe(false);
    expect(await nextButton.isDisabled()).toBe(true);
  });

  it('loads from an existing replication task', async () => {
    await (await getSelect('exist_replication')).selectOption('task1 (never ran)');
    const payload = spectator.component.getPayload();
    expect(payload).toEqual({
      exist_replication: 1,
      source_datasets_from: DatasetSource.Local,
      target_dataset_from: DatasetSource.Remote,
      source_datasets: [`${mntPath}/pool21`, `${mntPath}/pool22`],
      target_dataset: 'pool23',
      ssh_credentials_target: 123,
      custom_snapshots: false,
      recursive: true,
      encryption: true,
      encryption_inherit: false,
      encryption_key_format: EncryptionKeyFormat.Hex,
      encryption_key_generate: true,
      encryption_key_location_truenasdb: true,
      name: 'task1',
      sudo: false,
      transport: TransportMode.Ssh,
    });
  });

  it('opens an advanced dialog when Advanced Replication Creation is pressed', async () => {
    const advancedButton = await loader.getHarness(TnButtonHarness.with({ label: 'Advanced Replication Creation' }));
    await advancedButton.click();
    expect(
      spectator.inject(FormSidePanelService).swap,
    ).toHaveBeenCalledWith(ReplicationFormComponent, { title: 'Add Replication Task', wide: true });
  });

  describe('field availability based on source location', () => {
    it('for Local system: only name_regex is available when custom snapshots enabled', async () => {
      await (await getSelect('source_datasets_from')).selectOption('On this System');
      await (await getSelect('target_dataset_from')).selectOption('On this System');
      await setCheckbox('custom_snapshots', true);

      // For local sources with custom snapshots enabled, only name_regex should be enabled
      expect(spectator.component.form.controls.schema_or_regex.disabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);
      expect(spectator.component.form.controls.name_regex.enabled).toBe(true);
    });

    it('for Local system: name_regex is disabled when custom snapshots disabled', async () => {
      await (await getSelect('source_datasets_from')).selectOption('On this System');
      await (await getSelect('target_dataset_from')).selectOption('On this System');
      await setCheckbox('custom_snapshots', false);

      // For local sources with custom snapshots disabled, name_regex should be disabled
      expect(spectator.component.form.controls.schema_or_regex.disabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);
      expect(spectator.component.form.controls.name_regex.disabled).toBe(true);
    });

    it('for Remote system: schema_or_regex, naming_schema are available, name_regex depends on selection', async () => {
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');
      await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');

      // For remote sources, schema_or_regex and naming_schema should be enabled
      expect(spectator.component.form.controls.schema_or_regex.enabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.enabled).toBe(true);

      // Default naming-schema mode leaves naming_schema enabled
      expect(spectator.component.form.controls.naming_schema.enabled).toBe(true);

      // When switching to regex mode, name_regex should be enabled and naming_schema disabled
      await setRadio('Snapshot Name Regular Expression');

      expect(spectator.component.form.controls.name_regex.enabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);
    });

    it('for Remote system: name_regex is disabled and hidden while Naming Schema is selected', async () => {
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');

      expect(spectator.component.form.controls.name_regex.disabled).toBe(true);
      expect(await loader.getAllHarnesses(
        TnInputHarness.with({ selector: '[formControlName="name_regex"]' }),
      )).toHaveLength(0);

      await setRadio('Snapshot Name Regular Expression');
      expect(spectator.component.form.controls.name_regex.enabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);

      await setRadio('Naming Schema');
      expect(spectator.component.form.controls.name_regex.disabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.enabled).toBe(true);
    });

    it('for Remote system: Next is enabled once source, target and name are filled', async () => {
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');
      await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');
      await (await getExplorer('source_datasets')).setValue(['pool1']);
      await (await getExplorer('target_dataset')).setValue('pool3/');
      await (await getInput('name')).setValue('task3');
      spectator.fixture.detectChanges();
      await spectator.fixture.whenStable();

      const nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
      expect(await nextButton.isDisabled()).toBe(false);
    });

    it('switching from Local to Remote enables schema_or_regex and naming_schema', async () => {
      // Start with Local system
      await (await getSelect('source_datasets_from')).selectOption('On this System');
      await (await getSelect('target_dataset_from')).selectOption('On this System');
      await setCheckbox('custom_snapshots', true);

      // Verify Local system behavior
      expect(spectator.component.form.controls.schema_or_regex.disabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);
      expect(spectator.component.form.controls.name_regex.enabled).toBe(true);

      // Switch to Remote system
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');
      await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');

      // Verify Remote system behavior - schema_or_regex and naming_schema enabled
      expect(spectator.component.form.controls.schema_or_regex.enabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.enabled).toBe(true);
    });

    it('switching from Remote to Local disables schema_or_regex and naming_schema', async () => {
      // Start with Remote system
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');
      await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');

      // Verify Remote system behavior
      expect(spectator.component.form.controls.schema_or_regex.enabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.enabled).toBe(true);

      // Switch to Local system
      await (await getSelect('source_datasets_from')).selectOption('On this System');
      await (await getSelect('target_dataset_from')).selectOption('On this System');
      await setCheckbox('custom_snapshots', true);

      // Verify Local system behavior - only name_regex should be enabled
      expect(spectator.component.form.controls.schema_or_regex.disabled).toBe(true);
      expect(spectator.component.form.controls.naming_schema.disabled).toBe(true);
      expect(spectator.component.form.controls.name_regex.enabled).toBe(true);
    });
  });

  // The setup has already started the 300 ms count debounce on real timers, so fake timers
  // installed now would race it. A longer real wait lets every pending debounce fire first.
  const enterAndWaitForCount = async (name: string, value: string): Promise<void> => {
    await (await getInput(name)).setValue(value);
    await new Promise((resolve) => {
      setTimeout(resolve, 400);
    });
    await spectator.fixture.whenStable();
  };

  describe('counting snapshots on a local source with custom snapshots', () => {
    it('counts by the name regex, not the default naming schema', async () => {
      const api = spectator.inject(MockApiService);
      api.call.mockClear();

      await enterAndWaitForCount('name_regex', 'nas145356 media-.*');

      expect(api.call).toHaveBeenLastCalledWith('replication.count_eligible_manual_snapshots', [{
        datasets: ['pool1/', 'pool2/'],
        transport: TransportMode.Local,
        ssh_credentials: null,
        name_regex: 'nas145356 media-.*',
      }]);
    });
  });

  describe('counting snapshots by naming schema', () => {
    const spacedSchema = 'media weekly-%Y-%m-%d_%H-%M';

    beforeEach(async () => {
      await (await getSelect('source_datasets_from')).selectOption('On a Different System');
      await (await loader.getHarness(TnSelectHarness.with({ ancestor: '[formControlName="ssh_credentials_source"]' }))).selectOption('non-root-ssh-connection');
      await (await getExplorer('source_datasets')).setValue(['pool1', 'pool2']);
    });

    const enterNamingSchema = (schema: string): Promise<void> => enterAndWaitForCount('naming_schema', schema);

    it('counts a remote source by the name regex when that option is selected', async () => {
      const api = spectator.inject(MockApiService);
      await setRadio('Snapshot Name Regular Expression');
      api.call.mockClear();

      await enterAndWaitForCount('name_regex', 'media-.*');

      expect(api.call).toHaveBeenLastCalledWith('replication.count_eligible_manual_snapshots', [{
        datasets: ['pool1', 'pool2'],
        transport: TransportMode.Ssh,
        ssh_credentials: 123,
        name_regex: 'media-.*',
      }]);
    });

    it('counts a naming schema with a space as one schema', async () => {
      const api = spectator.inject(MockApiService);
      api.call.mockClear();

      await enterNamingSchema(spacedSchema);

      expect(api.call).toHaveBeenCalledWith('replication.count_eligible_manual_snapshots', [
        expect.objectContaining({ naming_schema: [spacedSchema] }),
      ]);
    });

    it('clears the error of a failed count once a later count runs', async () => {
      const api = spectator.inject(MockApiService);
      const sourceDatasets = spectator.component.form.controls.source_datasets;

      api.mockCallError('replication.count_eligible_manual_snapshots', { reason: 'Invalid naming schema' });
      await enterNamingSchema('media');
      expect(sourceDatasets.hasError(ixManualValidateErrorKey)).toBe(true);

      api.mockCall('replication.count_eligible_manual_snapshots', { total: 1, eligible: 1 });
      await enterNamingSchema(spacedSchema);
      expect(sourceDatasets.errors).toBeNull();
    });
  });
});
