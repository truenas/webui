import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnButtonHarness,
  TnDialog,
  TnStepperComponent,
} from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudSyncCredentialEntry } from 'app/interfaces/cloudsync-credential.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LocaleService } from 'app/modules/language/locale.service';
import { FormSidePanelService } from 'app/modules/slide-ins/form-side-panel/form-side-panel.service';
import { CloudSyncFormComponent } from 'app/pages/data-protection/cloudsync/cloudsync-form/cloudsync-form.component';
import { googlePhotosCreds, googlePhotosProvider, storjProvider } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.testing.utils';
import { CloudSyncWhatAndWhenComponent } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/steps/cloudsync-what-and-when/cloudsync-what-and-when.component';
import { TransferModeExplanationComponent } from 'app/pages/data-protection/cloudsync/transfer-mode-explanation/transfer-mode-explanation.component';
import { CloudCredentialService } from 'app/services/cloud-credential.service';
import { DatasetService } from 'app/services/dataset/dataset.service';

const storjCreds = {
  id: 2,
  name: 'Storj',
  provider: { type: CloudSyncProviderName.Storj },
} as CloudSyncCredentialEntry;

describe('CloudSyncWhatAndWhenComponent', () => {
  let spectator: Spectator<CloudSyncWhatAndWhenComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: CloudSyncWhatAndWhenComponent,
    imports: [
      TransferModeExplanationComponent,
    ],
    providers: [
      mockProvider(LocaleService, { getShortTimeFormat: () => 'HH:mm' }),
      mockProvider(TnStepperComponent),
      mockProvider(FormSidePanelService),
      mockAuth(),
      mockApi([
        mockQuery('cloudsync.credentials.query', [googlePhotosCreds as CloudSyncCredentialEntry, storjCreds]),
        mockCall('cloudsync.providers', [googlePhotosProvider, storjProvider]),
        mockCall('cloudsync.list_buckets', [{ Name: 'my-bucket', Path: 'my-bucket', Enabled: true }]),
        mockCall('cloudsync.create', null),
        mockCall('cloudsync.update', null),
      ]),
      mockProvider(DatasetService),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of(),
        })),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
    ],
  });

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );

  async function selectDirection(direction: 'PUSH' | 'PULL'): Promise<void> {
    await (await getField('Direction')).setValue(direction);
  }

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);

    // `Direction.Pull` (the default) shows the single local Directory/Files picker.
    await (await getField('Directory/Files')).setValue('/mnt/gphotos');
    await (await getField('Description')).setValue('Sync Google Photos');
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
    await selectDirection('PUSH');

    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      direction: 'PUSH',
      attributes: { folder: '/' },
    }));
  });

  it('when an required field is empty, the "Save" button is disabled', async () => {
    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));

    await (await getField('Description')).setValue('');
    expect(await saveButton.isDisabled()).toBe(true);

    await (await getField('Description')).setValue('Sync Google Photos');
    expect(await saveButton.isDisabled()).toBe(false);
  });

  it('emits (save) when Save is selected', async () => {
    jest.spyOn(spectator.component.save, 'emit');
    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    await saveButton.click();
    expect(spectator.component.save.emit).toHaveBeenCalled();
  });

  it('opens an advanced form when Advanced Options is pressed', async () => {
    const advancedButton = await loader.getHarness(TnButtonHarness.with({ label: 'Advanced Options' }));
    await advancedButton.click();
    expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith({
      buttonText: 'Continue',
      cancelText: 'Cancel',
      message:
        'Switching to Advanced Options will lose data entered on the second step. Do you want to continue?',
      title: 'Switch to Advanced Options',
      hideCheckbox: true,
    });
    expect(spectator.inject(FormSidePanelService).swap).toHaveBeenCalledWith(
      CloudSyncFormComponent,
      { title: 'Add Cloud Sync Task', wide: true },
    );
  });

  it('sends a bucket typed in when the buckets of the credential cannot be listed', async () => {
    jest.spyOn(spectator.inject(CloudCredentialService), 'getBuckets').mockReturnValue(
      throwError(() => new Error('Invalid credentials')),
    );
    spectator.setInput('credentialId', storjCreds.id);
    await spectator.fixture.whenStable();

    expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Bucket' })))
      .toBeInstanceOf(TnFormControlHarness);
    await (await getField('Bucket')).setValue('test-bucket');

    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      credentials: storjCreds.id,
      attributes: { folder: '/', bucket: 'test-bucket' },
    }));
  });

  it('keeps Folder disabled until a bucket is selected for a provider with buckets', async () => {
    spectator.setInput('credentialId', storjCreds.id);
    await spectator.fixture.whenStable();

    await selectDirection('PUSH');

    expect(await (await getField('Folder')).isDisabled()).toBe(true);

    await (await getField('Bucket')).setValue('my-bucket');

    expect(await (await getField('Folder')).isDisabled()).toBe(false);
    expect(spectator.component.getPayload()).toEqual(expect.objectContaining({
      attributes: { folder: '/', bucket: 'my-bucket' },
    }));
  });

  it('sends several directories of a push as their parent and an include list, and no snapshot for Move', async () => {
    await selectDirection('PUSH');
    await (await getField('Transfer Mode')).setValue('MOVE');
    await (await getField('Directory/Files')).setValue(['/mnt/pool/a', '/mnt/pool/b']);

    const payload = spectator.component.getPayload();
    expect(payload).toEqual(expect.objectContaining({
      direction: 'PUSH',
      transfer_mode: 'MOVE',
      path: '/mnt/pool',
      include: ['/a/**', '/b/**'],
      snapshot: undefined,
    }));
  });

  it('keeps Save disabled while picked directories do not share a parent', async () => {
    await selectDirection('PUSH');
    await (await getField('Directory/Files')).setValue(['/mnt/pool/a', '/mnt/other/b']);

    const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Save' }));
    expect(await saveButton.isDisabled()).toBe(true);
  });

  it('follows the picked path in Description until Description is edited', async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    spectator.component.form.description().value.set('Storj - /mnt');

    await (await getField('Directory/Files')).setValue('/mnt/photos');
    await spectator.fixture.whenStable();

    expect(await (await getField('Description')).getValue()).toBe('Storj - /mnt/photos');
  });
});
