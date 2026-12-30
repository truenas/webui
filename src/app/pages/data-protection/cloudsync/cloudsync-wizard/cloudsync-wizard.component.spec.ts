import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnSelectHarness } from '@truenas/ui-components';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Direction } from 'app/enums/direction.enum';
import { TransferMode } from 'app/enums/transfer-mode.enum';
import { CloudSyncCredentialEntry } from 'app/interfaces/cloudsync-credential.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { StorjProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/storj-provider-form/storj-provider-form.component';
import { googlePhotosCreds, googlePhotosProvider, storjProvider } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.testing.utils';
import { CloudSyncWizardComponent } from './cloudsync-wizard.component';

describe('CloudSyncWizardComponent', () => {
  let spectator: Spectator<CloudSyncWizardComponent>;
  let loader: HarnessLoader;
  let nextButton: TnButtonHarness | null;
  const createComponent = createComponentFactory({
    component: CloudSyncWizardComponent,
    imports: [
      StorjProviderFormComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockAuth(),
      mockApi([
        mockCall('cloudsync.path_compatibility_checks', {}),
        mockQuery('cloudsync.credentials.query', [googlePhotosCreds as CloudSyncCredentialEntry]),
        mockCall('cloudsync.credentials.create', googlePhotosCreds as CloudSyncCredentialEntry),
        mockCall('cloudsync.credentials.update', googlePhotosCreds as CloudSyncCredentialEntry),
        mockCall('cloudsync.credentials.delete', true),
        mockCall('cloudsync.providers', [googlePhotosProvider, storjProvider]),
        mockCall('cloudsync.create', null),
        mockCall('cloudsync.delete', null),
      ]),
      mockProvider(DialogService),
      mockProvider(SnackbarService),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await updateStepHarnesses();
  });

  async function updateStepHarnesses(): Promise<void> {
    // tn-stepper renders only the active step's content, so the single visible
    // Next button resolves straight from the document-root loader.
    nextButton = await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Next' }));
  }

  async function goToNextStep(): Promise<void> {
    await nextButton!.click();
    await updateStepHarnesses();
  }

  // The wizard reaches `FormSidePanelContainerComponent` through
  // `as unknown as Type<SidePanelForm>`, so the compiler cannot check that it still satisfies the
  // host contract. The container's closeGuard calls `hasUnsavedChanges()` un-chained — losing the
  // method is a TypeError on close, not a build error, so pin it here.
  describe('host contract', () => {
    it('reports no unsaved changes while both steps are pristine', () => {
      expect(spectator.component.hasUnsavedChanges()).toBe(false);
    });

    it('reports unsaved changes once a step is dirty', () => {
      spectator.component.cloudSyncProvider().form().markAsDirty();

      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });

  it('creates objects when wizard is submitted', async () => {
    // The first step holds only the Credentials picker, and it starts unpicked.
    const credentials = await loader.getHarness(TnFormControlHarness.with({ label: 'Credentials' }));
    expect(await credentials.getValue()).toBe('');

    await (await loader.getHarness(TnSelectHarness.with({ ancestor: 'ix-cloud-credentials-select' })))
      .selectOption('Google Photos (Google Photos)');

    await goToNextStep();

    const descriptionInput = await loader.getHarness(TnFormControlHarness.with({ label: 'Description' }));
    // Picking the credential named the task after its provider and the default path.
    expect(await descriptionInput.getValue()).toBe('Google Photos - /mnt');
    await descriptionInput.setValue('Sync Google Photos - TestUser');

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenLastCalledWith('cloudsync.create', [{
      attributes: {
        folder: '/',
      },
      bwlimit: [],
      create_empty_src_dirs: false,
      credentials: 1,
      description: 'Sync Google Photos - TestUser',
      direction: Direction.Pull,
      enabled: true,
      encryption: false,
      exclude: [],
      follow_symlinks: false,
      include: undefined,
      path: '/mnt',
      post_script: '',
      pre_script: '',
      schedule: {
        dom: '*',
        dow: '*',
        hour: '0',
        minute: '0',
        month: '*',
      },
      snapshot: false,
      transfer_mode: TransferMode.Copy,
      transfers: 4,
    }, { force_path_conflicts: false }]);

    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Task created');
  });
});
