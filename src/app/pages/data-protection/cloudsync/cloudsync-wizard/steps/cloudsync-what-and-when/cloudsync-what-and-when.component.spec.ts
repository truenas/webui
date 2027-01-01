import { CdkStepper } from '@angular/cdk/stepper';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialog } from '@angular/material/dialog';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudSyncCredential } from 'app/interfaces/cloudsync-credential.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxExplorerHarness } from 'app/modules/forms/ix-forms/components/ix-explorer/ix-explorer.harness';
import { IxInputHarness } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.harness';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import { googlePhotosCreds, googlePhotosProvider, storjProvider } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.testing.utils';
import { CloudSyncWhatAndWhenComponent } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/steps/cloudsync-what-and-when/cloudsync-what-and-when.component';
import { TransferModeExplanationComponent } from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { DatasetService } from 'app/services/dataset/dataset.service';

const storjCreds = {
  id: 2,
  name: 'Storj',
  provider: { type: CloudSyncProviderName.Storj },
} as CloudSyncCredential;

describe('CloudSyncWhatAndWhenComponent', () => {
  let spectator: Spectator<CloudSyncWhatAndWhenComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;
  const slideInRef: SlideInRef<unknown, unknown> = {
    close: jest.fn(),
    swap: jest.fn(),
    getData: jest.fn(),
    requireConfirmationWhen: jest.fn(),
  };

  const createComponent = createComponentFactory({
    component: CloudSyncWhatAndWhenComponent,
    imports: [
      ReactiveFormsModule,
      TransferModeExplanationComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockProvider(CdkStepper),
      mockProvider(SlideInRef, slideInRef),
      mockAuth(),
      mockApi([
        mockCall('cloudsync.create'),
        mockCall('cloudsync.update'),
        mockCall('cloudsync.credentials.query', [googlePhotosCreds, storjCreds]),
        mockCall('cloudsync.providers', [googlePhotosProvider, storjProvider]),
        mockCall('cloudsync.list_buckets', [{ Name: 'my-bucket', Path: 'my-bucket', Enabled: true }]),
      ]),
      mockProvider(SlideIn),
      mockProvider(DatasetService),
      mockProvider(MatDialog, {
        open: jest.fn(() => ({
          afterClosed: () => of(),
        })),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    form = await loader.getHarness(IxFormHarness);

    await form.fillForm({
      'Directory/Files': '/mnt/gphotos',
      Description: 'Sync Google Photos',
    });
  });

  it('returns fields when getPayload() is called', () => {
    expect(spectator.component.getPayload()).toEqual({
      attributes: {
        folder: '/',
      },
      bwlimit: [],
      create_empty_src_dirs: false,
      credentials: null,
      description: 'Sync Google Photos',
      direction: 'PULL',
      enabled: true,
      encryption: false,
      exclude: [],
      follow_symlinks: false,
      include: undefined,
      path: '/mnt/gphotos',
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
      transfer_mode: 'COPY',
      transfers: 4,
    });
  });

  it('sends the bucket root as the folder for a push task with an empty Folder', async () => {
    await form.fillForm({ Direction: 'PUSH' });

    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      direction: 'PUSH',
      attributes: { folder: '/' },
    }));
  });

  it('when an required field is empty, the "Save" button is disabled', async () => {
    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));

    await form.fillForm({ Description: '' });
    expect(await saveButton.isDisabled()).toBe(true);

    await form.fillForm({ Description: 'Sync Google Photos' });
    expect(await saveButton.isDisabled()).toBe(false);
  });

  it('emits (save) when Save is selected', async () => {
    jest.spyOn(spectator.component.save, 'emit');
    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
    await saveButton.click();
    expect(spectator.component.save.emit).toHaveBeenCalled();
  });

  it('opens an advanced form when Advanced Options is pressed', async () => {
    const advancedButton = await loader.getHarness(MatButtonHarness.with({ text: 'Advanced Options' }));
    await advancedButton.click();
    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      buttonText: 'Continue',
      cancelText: 'Cancel',
      message:
        'Switching to Advanced Options will lose data entered on second step. Do you want to continue?',
      title: 'Switch to Advanced Options',
      hideCheckbox: true,
    });
    expect(slideInRef.swap).toHaveBeenCalledWith(CloudSyncFormComponent, { wide: true });
  });

  it('checks payload when use invalid s3 credentials', async () => {
    const bucketSelect = await loader.getHarness(IxSelectHarness.with({ label: 'Bucket' }));
    expect(await bucketSelect.getValue()).toBe('');

    spectator.component.isCredentialInvalid$.next(true);
    spectator.detectChanges();

    const bucketInput = await loader.getHarness(IxInputHarness.with({ label: 'Bucket' }));
    await bucketInput.setValue('selected');

    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      attributes: expect.objectContaining({
        bucket: 'selected',
      }),
    }));

    await bucketInput.setValue('test-bucket');
    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      attributes: expect.objectContaining({
        bucket: 'test-bucket',
      }),
    }));
  });

  it('keeps Folder disabled until a bucket is selected for a provider with buckets', async () => {
    spectator.setInput('credentialId', storjCreds.id);
    await spectator.fixture.whenStable();

    const directionSelect = await loader.getHarness(IxSelectHarness.with({ label: 'Direction' }));
    await directionSelect.setValue('PUSH');

    const folderExplorer = await loader.getHarness(IxExplorerHarness.with({ label: 'Folder' }));
    expect(await folderExplorer.isDisabled()).toBe(true);

    const bucketSelect = await loader.getHarness(IxSelectHarness.with({ label: 'Bucket' }));
    await bucketSelect.setValue('my-bucket');

    expect(await folderExplorer.isDisabled()).toBe(false);
  });
});
