// eslint-disable-next-line max-classes-per-file
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import {
  createComponentFactory, mockProvider, Spectator,
} from '@ngneat/spectator/jest';
import { TnButtonHarness, TnInputHarness, TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CloudSyncProviderName } from 'app/enums/cloudsync-provider.enum';
import { CloudSyncCredential, CloudSyncCredentialEntry } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  CloudProviderForm,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/base-provider-form';
import {
  S3ProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/s3-provider-form/s3-provider-form.component';
import { StorjProviderFormComponent } from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/storj-provider-form/storj-provider-form.component';
import {
  TokenProviderFormComponent,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/provider-forms/token-provider-form/token-provider-form.component';
import { storjProvider } from 'app/pages/data-protection/cloudsync/cloudsync-wizard/cloudsync-wizard.testing.utils';
import { CloudCredentialFormInput, CloudCredentialsFormComponent } from './cloud-credentials-form.component';

jest.mock('./provider-forms/s3-provider-form/s3-provider-form.component', () => {
  return {
    S3ProviderFormComponent: Component({
      selector: 'ix-s3-provider-form',
      template: '',
    })(class implements CloudProviderForm {
      provider: CloudSyncProvider;
      setValues = jest.fn();
      getSubmitAttributes = jest.fn(() => ({
        s3attribute: 's3 value',
      })) as CloudProviderForm['getSubmitAttributes'];

      beforeSubmit = jest.fn(() => of(true)) as CloudProviderForm['beforeSubmit'];
      isValid = (): boolean => true;
      isDirty = (): boolean => false;
    }),
  };
});

jest.mock('./provider-forms/token-provider-form/token-provider-form.component', () => {
  return {
    TokenProviderFormComponent: Component({
      selector: 'ix-token-provider-form',
      template: '',
    })(class {
      provider: CloudSyncProvider;
      isValid = (): boolean => true;
    }),
  };
});

// The parent's own Name input is then the only `tn-input` rendered.
jest.mock('./provider-forms/storj-provider-form/storj-provider-form.component', () => {
  return {
    StorjProviderFormComponent: Component({
      selector: 'ix-storj-provider-form',
      template: '',
    })(class {
      provider: CloudSyncProvider;
      isValid = (): boolean => true;
      isDirty = (): boolean => false;
    }),
  };
});

describe('CloudCredentialsFormComponent', () => {
  let spectator: Spectator<CloudCredentialsFormComponent>;
  let loader: HarnessLoader;
  const s3Provider = {
    name: CloudSyncProviderName.AmazonS3,
    title: 'Amazon S3',
  } as CloudSyncProvider;
  const boxProvider = {
    name: CloudSyncProviderName.Box,
    title: 'Box',
  } as CloudSyncProvider;
  // What middleware answers with, and what the form hands back after `CloudCredentialService`
  // reshapes it; the same data seen through both types.
  const fakeCloudSyncCredentialEntry = {
    id: 233,
    name: 'My backup server',
    provider: {
      type: CloudSyncProviderName.AmazonS3,
      access_key_id: 'key',
      secret_access_key: 'secret',
    },
  } as CloudSyncCredentialEntry;
  const fakeCloudSyncCredential = fakeCloudSyncCredentialEntry as unknown as CloudSyncCredential;

  // The provider sub-forms are mocked, so the Name input and the Provider select are the only ones rendered.
  const getInput = (_: 'name'): Promise<TnInputHarness> => loader.getHarness(TnInputHarness);
  const getProviderSelect = (): Promise<TnSelectHarness> => loader.getHarness(TnSelectHarness);

  const createComponent = createComponentFactory({
    component: CloudCredentialsFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockProvider(SnackbarService),
      mockProvider(DialogService),
      mockApi([
        mockQuery('cloudsync.credentials.query', []),
        mockCall('cloudsync.credentials.create', fakeCloudSyncCredentialEntry),
        mockCall('cloudsync.credentials.update', fakeCloudSyncCredentialEntry),
        mockCall('cloudsync.credentials.verify', {
          valid: true,
        }),
        mockCall('cloudsync.providers', [s3Provider, boxProvider, storjProvider]),
      ]),
      mockAuth(),
    ],
  });

  describe('rendering', () => {
    beforeEach(() => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('loads a list of providers and shows them in Provider select', async () => {
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.providers');

      const providersSelect = await getProviderSelect();
      await providersSelect.open();
      expect(await providersSelect.getOptions()).toEqual(['Amazon S3', 'Box', 'Storj']);
    });

    it('renders dynamic provider specific form when Provider is selected', async () => {
      const providersSelect = await getProviderSelect();
      await providersSelect.selectOption('Amazon S3');

      const providerForm = spectator.query(S3ProviderFormComponent)!;
      expect(providerForm).toBeTruthy();
      expect(providerForm.provider).toEqual(s3Provider);
    });

    it('starts with no provider and an empty name, and cannot be saved', async () => {
      expect(await (await getProviderSelect()).getDisplayText()).not.toBe('Storj');
      expect(await (await getInput('name')).getValue()).toBe('');
      expect(spectator.query(StorjProviderFormComponent)).toBeNull();
      expect(spectator.component.canSubmit()).toBe(false);

      const verifyButton = await loader.getHarness(TnButtonHarness.with({ label: 'Verify Credential' }));
      expect(await verifyButton.isDisabled()).toBe(true);
    });

    it('renders the Storj form when Storj is selected', async () => {
      const providersSelect = await getProviderSelect();
      await providersSelect.selectOption('Storj');

      const providerForm = spectator.query(StorjProviderFormComponent)!;
      expect(providerForm).toBeTruthy();
      expect(providerForm.provider).toEqual(storjProvider);
    });

    it('renders a token only form for some providers', async () => {
      const providersSelect = await getProviderSelect();
      await providersSelect.selectOption('Box');

      const providerForm = spectator.query(TokenProviderFormComponent)!;
      expect(providerForm).toBeTruthy();
      expect(providerForm.provider).toEqual(boxProvider);
    });

    describe('verification', () => {
      it('verifies entered values when user presses Verify', async () => {
        await (await getProviderSelect()).selectOption('Amazon S3');
        await (await getInput('name')).setValue('New sync');

        const verifyButton = await loader.getHarness(TnButtonHarness.with({ label: 'Verify Credential' }));
        await verifyButton.click();

        expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.credentials.verify', [{
          type: CloudSyncProviderName.AmazonS3,
          s3attribute: 's3 value',
        }]);
      });

      it('calls beforeSubmit before verifying entered values', async () => {
        await (await getProviderSelect()).selectOption('Amazon S3');
        await (await getInput('name')).setValue('New sync');

        const saveButton = await loader.getHarness(TnButtonHarness.with({ label: 'Verify Credential' }));
        await saveButton.click();

        const providerForm = spectator.query(S3ProviderFormComponent)!;
        expect(providerForm.beforeSubmit).toHaveBeenCalled();
      });

      it('shows an error when verification fails', async () => {
        const websocketMock = spectator.inject(MockApiService);
        websocketMock.mockCall('cloudsync.credentials.verify', {
          valid: false,
          excerpt: 'Missing some important field',
          error: 'Some error',
        });

        await (await getProviderSelect()).selectOption('Amazon S3');
        await (await getInput('name')).setValue('New sync');

        const verifyButton = await loader.getHarness(TnButtonHarness.with({ label: 'Verify Credential' }));
        await verifyButton.click();

        expect(spectator.inject(DialogService).error).toHaveBeenCalledWith({
          title: 'Error',
          message: 'Missing some important field',
          stackTrace: expect.anything(),
        });
      });
    });

    describe('saving', () => {
      it('calls beforeSubmit before saving form', async () => {
        await (await getProviderSelect()).selectOption('Amazon S3');
        await (await getInput('name')).setValue('New sync');

        spectator.component.submit();

        const providerForm = spectator.query(S3ProviderFormComponent)!;
        expect(providerForm.beforeSubmit).toHaveBeenCalled();
      });

      it('saves new credentials when new form is saved', async () => {
        const closedSpy = jest.spyOn(spectator.component.closed, 'emit');

        await (await getProviderSelect()).selectOption('Amazon S3');
        await (await getInput('name')).setValue('New sync');

        spectator.component.submit();
        // The fake client answers on a microtask, as a socket would.
        await spectator.fixture.whenStable();

        expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.credentials.create', [{
          name: 'New sync',
          provider: {
            type: CloudSyncProviderName.AmazonS3,
            s3attribute: 's3 value',
          },
        }]);
        expect(closedSpy).toHaveBeenCalledWith(fakeCloudSyncCredential);
        expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
      });

      it('sets default name when provider is selected and name field has not been touched by the user', async () => {
        await (await getProviderSelect()).selectOption('Amazon S3');
        expect(await (await getInput('name')).getValue()).toBe('Amazon S3');

        await (await getProviderSelect()).selectOption('Box');
        expect(await (await getInput('name')).getValue()).toBe('Box');

        const nameInput = await getInput('name');
        await nameInput.setValue('My Box');
        await nameInput.blur();
        await (await getProviderSelect()).selectOption('Amazon S3');

        expect(await (await getInput('name')).getValue()).toBe('My Box');
        expect(await (await getProviderSelect()).getDisplayText()).toBe('Amazon S3');
      });
    });
  });

  describe('limited to one provider, as when opened from TrueCloud Backup', () => {
    function setup(credentials: CloudSyncCredentialEntry[] = []): void {
      spectator = createComponent({
        detectChanges: false,
        props: { editInput: { providers: [CloudSyncProviderName.Storj] } as CloudCredentialFormInput },
      });
      spectator.inject(MockApiService).mockQuery('cloudsync.credentials.query', credentials);
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    }

    it('preselects the provider and its default name', async () => {
      setup();

      expect(await (await getProviderSelect()).getDisplayText()).toBe('Storj');
      expect(await (await getInput('name')).getValue()).toBe('Storj');
      expect(spectator.query(StorjProviderFormComponent)!.provider).toEqual(storjProvider);
    });

    it('preselects a name that is not in use yet', async () => {
      setup([{ id: 1, name: 'Storj' } as CloudSyncCredentialEntry]);

      expect(await (await getInput('name')).getValue()).toBe('Storj (2)');
    });

    it('reports unsaved changes when only the provider sub-form has been edited', async () => {
      setup();
      await spectator.fixture.whenStable();
      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      spectator.query(StorjProviderFormComponent)!.isDirty = () => true;
      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });

  describe('names in use', () => {
    beforeEach(() => {
      spectator = createComponent({ detectChanges: false });
      spectator.inject(MockApiService).mockQuery('cloudsync.credentials.query', [
        { name: 'Amazon S3' } as CloudSyncCredentialEntry,
      ]);
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('picks a default name that is not in use yet', async () => {
      await (await getProviderSelect()).selectOption('Amazon S3');

      expect(await (await getInput('name')).getValue()).toBe('Amazon S3 (2)');
    });

    it('does not allow saving under a name that is already in use', async () => {
      await (await getProviderSelect()).selectOption('Amazon S3');
      const nameInput = await getInput('name');
      await nameInput.setValue('Amazon S3');
      await nameInput.blur();

      expect(spectator.fixture.nativeElement).toHaveText('The name "Amazon S3" is already in use.');
      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('saving with credentials', () => {
    beforeEach(() => {
      spectator = createComponent({
        props: { editInput: { existingCredential: fakeCloudSyncCredential } },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('shows existing values when form is opened for edit', async () => {
      expect(await (await getInput('name')).getValue()).toBe('My backup server');
      expect(await (await getProviderSelect()).getDisplayText()).toBe('Amazon S3');

      const providerForm = spectator.query(S3ProviderFormComponent)!;
      expect(providerForm).toBeTruthy();
      expect(providerForm.setValues).toHaveBeenCalledWith({
        type: CloudSyncProviderName.AmazonS3,
        access_key_id: 'key',
        secret_access_key: 'secret',
      });
    });

    it('updates existing credentials when edit form is saved', async () => {
      const closedSpy = jest.spyOn(spectator.component.closed, 'emit');

      await (await getInput('name')).setValue('My updated server');

      spectator.component.submit();
      // The fake client answers on a microtask, as a socket would.
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('cloudsync.credentials.update', [
        233,
        {
          name: 'My updated server',
          provider: {
            type: CloudSyncProviderName.AmazonS3,
            s3attribute: 's3 value',
          },
        },
      ]);
      expect(closedSpy).toHaveBeenCalledWith(fakeCloudSyncCredential);
      expect(spectator.inject(SnackbarService).success).toHaveBeenCalled();
    });
  });

  describe('editing with other credentials present', () => {
    beforeEach(() => {
      spectator = createComponent({
        detectChanges: false,
        props: { editInput: { existingCredential: fakeCloudSyncCredential } },
      });
      spectator.inject(MockApiService).mockQuery('cloudsync.credentials.query', [
        fakeCloudSyncCredentialEntry,
        { id: 234, name: 'Other server' } as CloudSyncCredentialEntry,
      ]);
      spectator.detectChanges();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    });

    it('keeps its own name valid, so it can be saved without renaming it', () => {
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('still flags the name of another credential', async () => {
      const nameInput = await getInput('name');
      await nameInput.setValue('Other server');
      await nameInput.blur();

      expect(spectator.fixture.nativeElement).toHaveText('The name "Other server" is already in use.');
      expect(spectator.component.canSubmit()).toBe(false);
    });
  });
});
