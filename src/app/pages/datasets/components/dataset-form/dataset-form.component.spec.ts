import { ComponentPortal } from '@angular/cdk/portal';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { mockProvider, Spectator } from '@ngneat/spectator/jest';
import { Store } from '@ngrx/store';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnButtonHarness, TnCheckboxHarness, TnIconTesting, TnMenuTesting,
} from '@truenas/ui-components';
import { of, Subject, throwError } from 'rxjs';
import { GiB } from 'app/constants/bytes.constant';
import { AclMode } from 'app/enums/acl-type.enum';
import {
  DatasetAclType, DatasetCaseSensitivity, DatasetPreset, DatasetSnapdev, DatasetSnapdir, DatasetSync,
} from 'app/enums/dataset.enum';
import { DeduplicationSetting } from 'app/enums/deduplication-setting.enum';
import { OnOff } from 'app/enums/on-off.enum';
import { ServiceName } from 'app/enums/service-name.enum';
import { inherit } from 'app/enums/with-inherit.enum';
import { helptextDatasetForm } from 'app/helptext/storage/volumes/datasets/dataset-form';
import { Dataset, DatasetCreate } from 'app/interfaces/dataset.interface';
import { SmbSharePurpose } from 'app/interfaces/smb-share.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import {
  FormSidePanelContainerComponent, SidePanelFooterAction,
} from 'app/modules/slide-ins/form-side-panel/form-side-panel-container.component';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { UnsavedChangesService } from 'app/modules/unsaved-changes/unsaved-changes.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { DatasetFormComponent } from 'app/pages/datasets/components/dataset-form/dataset-form.component';
import { datasetFormFieldsMap } from 'app/pages/datasets/components/dataset-form/dataset-form.model';
import {
  datasetFormFactory, datasetFormProviders, mockChildDataset, mockDatasetFormService, mockParentDataset,
} from 'app/pages/datasets/components/dataset-form/dataset-form.testing';
import {
  EncryptionSectionComponent,
} from 'app/pages/datasets/components/dataset-form/sections/encryption-section/encryption-section.component';
import {
  OtherOptionsSectionComponent,
} from 'app/pages/datasets/components/dataset-form/sections/other-options-section/other-options-section.component';
import {
  QuotasSectionComponent,
} from 'app/pages/datasets/components/dataset-form/sections/quotas-section/quotas-section.component';
import { DatasetFormService } from 'app/pages/datasets/components/dataset-form/utils/dataset-form.service';
import { DatasetApiService } from 'app/services/dataset/dataset-api.service';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { checkIfServiceIsEnabled } from 'app/store/services/services.actions';

/** Other Options as a new dataset under {@link mockParentDataset} sends them: everything inherited. */
const inheritedOtherOptions = {
  comments: '',
  sync: inherit,
  compression: inherit,
  atime: inherit,
  deduplication: inherit,
  checksum: inherit,
  readonly: inherit,
  exec: inherit,
  snapdir: inherit,
  snapdev: inherit,
  copies: inherit,
  recordsize: inherit,
  acltype: DatasetAclType.Inherit,
  aclmode: AclMode.Inherit,
  casesensitivity: DatasetCaseSensitivity.Sensitive,
  special_small_block_size: inherit,
};

describe('DatasetFormComponent', () => {
  let spectator: Spectator<DatasetFormComponent>;
  let loader: HarnessLoader;

  const create = (params: { datasetId: string; isNew: boolean }, providers: unknown[] = []): void => {
    spectator = datasetFormFactory({ props: { params }, providers });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  };

  /** The `<tn-side-panel>` host owns Save and the Advanced toggle, and drives them through the form. */
  const save = async (): Promise<void> => {
    spectator.component.submit();
    await spectator.fixture.whenStable();
  };
  const advancedAction = (): SidePanelFooterAction => {
    return spectator.component.footerActions.find((action) => action.testId === 'toggle-advanced')!;
  };
  const toggleAdvanced = (): void => {
    advancedAction().onClick();
    spectator.detectChanges();
  };
  const field = (label: string): Promise<TnFormControlHarness> => {
    return loader.getHarness(TnFormControlHarness.with({ label }));
  };
  const setField = async (label: string, value: unknown): Promise<void> => {
    await (await field(label)).setValue(value);
  };
  const checkbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(TnCheckboxHarness.with({ label }));
  /** The SMB name check is debounced; let it run, then let the form settle. */
  const waitForSmbNameCheck = async (): Promise<void> => {
    await new Promise((resolve) => {
      setTimeout(resolve, 350);
    });
    await spectator.fixture.whenStable();
  };
  const createPayload = (): DatasetCreate => {
    return jest.mocked(spectator.inject(DatasetApiService).createDataset).mock.calls[0][0];
  };

  describe('advanced mode on create', () => {
    beforeEach(() => create({ datasetId: 'parent', isNew: true }));

    it('toggles between Advanced mode from the panel footer action', () => {
      expect(spectator.query(OtherOptionsSectionComponent)!.advancedMode()).toBe(false);
      expect(spectator.query(QuotasSectionComponent)).not.toExist();
      expect(advancedAction().label).toBe('Advanced Options');

      toggleAdvanced();

      expect(spectator.query(OtherOptionsSectionComponent)!.advancedMode()).toBe(true);
      expect(spectator.query(QuotasSectionComponent)).toExist();
      expect(advancedAction().label).toBe('Basic Options');

      toggleAdvanced();

      expect(spectator.query(OtherOptionsSectionComponent)!.advancedMode()).toBe(false);
      expect(spectator.query(QuotasSectionComponent)).not.toExist();
    });

    it('stops gating Save on quotas the Basic Options toggle took off screen', async () => {
      await setField('Name', 'dataset');
      toggleAdvanced();
      await setField('Quota for this dataset', '512 MiB');

      expect(spectator.component.canSubmit()).toBe(false);

      toggleAdvanced();

      expect(spectator.query(QuotasSectionComponent)).not.toExist();
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('starts the quotas afresh when they come back on screen', async () => {
      await setField('Name', 'dataset');
      toggleAdvanced();
      await setField('Quota for this dataset', '512 MiB');
      toggleAdvanced();
      toggleAdvanced();

      expect(await (await field('Quota for this dataset')).getValue()).toBeFalsy();
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('path limits', () => {
    it('ensures path limits when form is opened for adding a new dataset', () => {
      create({ datasetId: 'parent/child', isNew: true });

      expect(spectator.inject(DatasetFormService).checkAndWarnForLengthAndDepth).toHaveBeenCalledWith('parent/child');
    });
  });

  describe('creating a dataset', () => {
    beforeEach(() => {
      create({ datasetId: 'parent', isNew: true });
      jest.spyOn(spectator.inject(DatasetApiService), 'createDataset');
      jest.spyOn(spectator.inject(DatasetApiService), 'deleteDataset');
      jest.spyOn(spectator.inject(Store), 'dispatch');
    });

    it('keeps Save disabled until the dataset has a valid name', async () => {
      expect(spectator.component.canSubmit()).toBe(false);

      await setField('Name', 'bad name');
      expect(spectator.component.canSubmit()).toBe(false);

      await setField('Name', 'dataset');
      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('creates a new dataset when new form is submitted', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await setField('Name', 'dataset');
      await save();

      expect(createPayload()).toEqual({
        name: 'parent/dataset',
        share_type: DatasetPreset.Generic,
        ...inheritedOtherOptions,
      });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('zfs.resource.create', [expect.objectContaining({
        path: 'parent/dataset',
      })]);
      // The panel closes with the saved record — the dataset list needs it to switch to the new dataset.
      expect(closed).toHaveBeenCalledWith(expect.objectContaining({
        id: 'parent/dataset',
        mountpoint: '/mnt/parent/dataset',
      }));
    });

    it('creates a new dataset in advanced mode when new form is submitted', async () => {
      await setField('Name', 'dataset');
      toggleAdvanced();
      await setField('Quota for this dataset', '1 GiB');
      await (await loader.getHarness(TnCheckboxHarness.with({
        label: 'Inherit',
        ancestor: '.with-inherit-field:nth-of-type(1)',
      }))).uncheck();
      await setField('Comments', 'My dataset');
      await (await checkbox('Inherit (non-encrypted)')).uncheck();
      await (await checkbox('Encryption')).uncheck();
      await save();

      expect(createPayload()).toEqual({
        name: 'parent/dataset',
        share_type: DatasetPreset.Generic,
        encryption: false,
        ...inheritedOtherOptions,
        comments: 'My dataset',
        refquota: GiB,
        refquota_warning: 80,
      });
    });

    it('creates an encrypted dataset with a generated key', async () => {
      await setField('Name', 'dataset');
      toggleAdvanced();
      await (await checkbox('Inherit (non-encrypted)')).uncheck();
      await save();

      expect(createPayload()).toMatchObject({
        encryption: true,
        encryption_options: { generate_key: true },
        inherit_encryption: false,
      });
    });

    it('creates an SMB share along with an SMB dataset', async () => {
      await setField('Name', 'dataset');
      await setField('Dataset Preset', 'SMB');
      await waitForSmbNameCheck();

      expect(await (await field('SMB Name')).getValue()).toBe('dataset');

      await setField('SMB Name', 'new_smb_name');
      await waitForSmbNameCheck();
      await save();

      expect(createPayload()).toMatchObject({ name: 'parent/dataset', share_type: DatasetPreset.Smb });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.smb.create', [{
        name: 'new_smb_name',
        path: '/mnt/parent/dataset',
      }, { force_path_conflicts: false }]);
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.nfs.create', expect.anything());
      expect(spectator.inject(Store).dispatch).toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }),
      );
      expect(spectator.inject(Store).dispatch).not.toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }),
      );
    });

    it('creates SMB and NFS shares, with the multiprotocol purpose, for a Multiprotocol dataset', async () => {
      await setField('Name', 'dataset');
      await setField('Dataset Preset', 'Multiprotocol');
      await waitForSmbNameCheck();
      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.smb.create', [{
        name: 'dataset',
        path: '/mnt/parent/dataset',
        purpose: SmbSharePurpose.MultiProtocolShare,
      }, { force_path_conflicts: false }]);
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('sharing.nfs.create', [{
        path: '/mnt/parent/dataset',
      }, { force_path_conflicts: false }]);
      expect(spectator.inject(Store).dispatch).toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }),
      );
      expect(spectator.inject(Store).dispatch).toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }),
      );
    });

    it('skips creation new SMB and NFS when checkboxes are set to false', async () => {
      await setField('Name', 'dataset');
      await setField('Dataset Preset', 'Multiprotocol');
      await (await checkbox('Create SMB Share')).uncheck();
      await (await checkbox('Create NFS Share')).uncheck();
      await waitForSmbNameCheck();

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'SMB Name' }))).toBeNull();

      await save();

      expect(createPayload()).toMatchObject({ share_type: DatasetPreset.Multiprotocol });
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.smb.create', expect.anything());
      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('sharing.nfs.create', expect.anything());
      expect(spectator.inject(Store).dispatch).not.toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Cifs }),
      );
      expect(spectator.inject(Store).dispatch).not.toHaveBeenCalledWith(
        checkIfServiceIsEnabled({ serviceName: ServiceName.Nfs }),
      );
    });

    it('rolls the dataset back when its share cannot be created', async () => {
      const api = spectator.inject(ApiService);
      const realCall = jest.mocked(api.call).getMockImplementation()!;
      jest.mocked(api.call).mockImplementation((method, ...args) => {
        if (method === 'sharing.smb.create') {
          return throwError(() => new Error('share failed'));
        }
        return realCall(method, ...args);
      });

      await setField('Name', 'dataset');
      await setField('Dataset Preset', 'SMB');
      await waitForSmbNameCheck();
      await save();

      expect(spectator.inject(DatasetApiService).deleteDataset).toHaveBeenCalledWith('parent/dataset');
      expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalled();
    });

    it('maps a failed save onto the fields through the form fields map', async () => {
      const error = new Error('dataset already exists');
      const serverErrors = spectator.inject(SignalFormErrors, true);
      jest.spyOn(serverErrors, 'handleValidationErrors').mockReturnValue(true);
      jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(throwError(() => error));

      await setField('Name', 'dataset');
      await save();

      // Middleware names a field by its leaf; each lives in a section's group of the one model.
      expect(serverErrors.handleValidationErrors).toHaveBeenCalledWith(error, datasetFormFieldsMap);
      expect(datasetFormFieldsMap).toMatchObject({
        name: 'nameAndOptions.name',
        refquota: 'quotas.refquota',
        dedup: 'otherOptions.deduplication',
        'freenas:description': 'otherOptions.comments',
      });
    });

    it('checks if parent has ACL and goes to the ACL editor once the panel has closed', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await setField('Name', 'dataset');
      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('filesystem.stat', ['/mnt/parent']);
      expect(spectator.inject(DialogService).confirm).toHaveBeenCalledWith(
        expect.objectContaining({
          title: helptextDatasetForm.afterSubmitDialog.title,
          message: helptextDatasetForm.afterSubmitDialog.message,
        }),
      );
      // Record handed back first, so the opener still sees it before navigation tears the panel down.
      expect(closed).toHaveBeenCalledWith(expect.objectContaining({ id: 'parent/dataset' }));
      expect(spectator.inject(Router).navigate).toHaveBeenCalledWith(
        ['/', 'datasets', 'acl', 'edit'],
        { queryParams: { path: '/mnt/parent/dataset' } },
      );
      // Deliberately silent on this branch — we're navigating away, so a snackbar would be noise.
      expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalled();
    });
  });

  describe('success messages', () => {
    // Declining the ACL prompt keeps us off the navigate-away branch, which is deliberately silent.
    const declineAclPrompt = [mockProvider(DialogService, { confirm: jest.fn(() => of(false)) })];

    it('announces the created dataset', async () => {
      create({ datasetId: 'parent', isNew: true }, declineAclPrompt);

      await setField('Name', 'dataset');
      await save();

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Dataset «dataset» created.');
    });

    it('announces the updated dataset', async () => {
      create({ datasetId: 'parent/child', isNew: false }, declineAclPrompt);

      await save();

      expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Dataset «child» updated.');
    });
  });

  describe('editing a child dataset', () => {
    beforeEach(() => {
      create({ datasetId: 'parent/child', isNew: false });
      jest.spyOn(spectator.inject(DatasetApiService), 'updateDataset');
    });

    it('opens in advanced mode and offers no toggle back — basic edit mode has nothing but the disabled Name field', async () => {
      expect(spectator.query(OtherOptionsSectionComponent)!.advancedMode()).toBe(true);
      expect(spectator.component.footerActions).toEqual([]);
      expect(await (await field('Name')).getValue()).toBe('parent/child');
      expect(await (await field('Name')).isDisabled()).toBe(true);
    });

    it('hands the saved dataset back to the opener', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await save();

      expect(closed).toHaveBeenCalledWith(expect.objectContaining({ id: 'parent/child' }));
    });

    it('updates an existing child dataset when edit form is submitted', async () => {
      await save();

      // Case Sensitivity is fixed on edit, so it is left out.
      const { casesensitivity, ...otherOptions } = inheritedOtherOptions;
      expect(spectator.inject(DatasetApiService).updateDataset).toHaveBeenCalledWith('parent/child', {
        ...otherOptions,
        comments: 'Child comment',
        acltype: DatasetAclType.Nfsv4,
        aclmode: AclMode.Passthrough,
      });
      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('zfs.resource.set', [expect.objectContaining({
        path: 'parent/child',
      })]);
    });
  });

  describe('editing a root dataset', () => {
    it('sends its own values, with the ACL settings and case sensitivity locked', async () => {
      create({ datasetId: 'parent', isNew: false });
      jest.spyOn(spectator.inject(DatasetApiService), 'updateDataset');

      await save();

      expect(spectator.inject(DatasetApiService).updateDataset).toHaveBeenCalledWith('parent', {
        comments: '',
        sync: DatasetSync.Standard,
        compression: 'LZ4',
        atime: OnOff.Off,
        deduplication: DeduplicationSetting.Off,
        checksum: 'ON',
        readonly: OnOff.Off,
        exec: OnOff.On,
        snapdir: DatasetSnapdir.Hidden,
        snapdev: DatasetSnapdev.Hidden,
        copies: 1,
        recordsize: '128K',
        special_small_block_size: inherit,
      });
    });
  });

  describe('edit mode while the dataset is still loading', () => {
    it('never mounts the create-only sections', () => {
      const load$ = new Subject<Dataset>();
      create({ datasetId: 'parent/child', isNew: false }, [
        mockDatasetFormService(undefined, { loadDataset: jest.fn(() => load$) }),
      ]);

      expect(spectator.query(EncryptionSectionComponent)).toBeNull();
      expect(spectator.query(QuotasSectionComponent)).toBeNull();

      load$.next(mockChildDataset);
      load$.next(mockParentDataset);
      load$.complete();
      spectator.detectChanges();

      expect(spectator.query(EncryptionSectionComponent)).toBeNull();
      expect(spectator.query(QuotasSectionComponent)).toBeNull();
    });

    it('keeps Save disabled when the edit load fails, so an edit cannot fall through to a create', async () => {
      create({ datasetId: 'parent/child', isNew: false }, [
        mockDatasetFormService(undefined, { loadDataset: jest.fn(() => throwError(() => new Error('Failed to load dataset'))) }),
        mockProvider(ErrorHandlerService),
      ]);

      // The Name field stays enabled while `existing` is unset, so without this gate the user could
      // fill the form in and submit a create payload rooted at the pool from an edit panel.
      await setField('Name', 'dataset');
      expect(spectator.component.canSubmit()).toBe(false);

      await save();

      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('zfs.resource.create', expect.anything());
    });
  });

  describe('create mode when the parent fails to load', () => {
    it('keeps Save disabled, so nothing is filed under an unknown parent', async () => {
      create({ datasetId: 'parent', isNew: true }, [
        mockDatasetFormService(undefined, { loadDataset: jest.fn(() => throwError(() => new Error('Failed to load dataset'))) }),
        mockProvider(ErrorHandlerService),
      ]);

      // A create is filed as `${parent.name}/${name}`, so without the parent the payload would ask
      // the backend for `undefined/my-dataset`.
      await setField('Name', 'dataset');
      expect(spectator.component.canSubmit()).toBe(false);

      await save();

      expect(spectator.inject(ApiService).call).not.toHaveBeenCalledWith('zfs.resource.create', expect.anything());
    });
  });

  describe('a passphrase-encrypted parent', () => {
    it('makes the child use a passphrase too', async () => {
      const encryptedParent = {
        ...mockParentDataset,
        encrypted: true,
        key_format: { value: 'PASSPHRASE' },
      } as Dataset;
      create({ datasetId: 'parent', isNew: true }, [mockDatasetFormService([encryptedParent])]);
      toggleAdvanced();
      await (await checkbox('Inherit (encrypted)')).uncheck();

      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Encryption Type' }))).toBeNull();
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Passphrase' }))).not.toBeNull();
    });
  });

  describe('unsaved changes', () => {
    it('counts the share checkboxes the presets add', async () => {
      create({ datasetId: 'parent', isNew: true });
      await setField('Dataset Preset', 'SMB');
      spectator.component.form().reset();

      expect(spectator.component.hasUnsavedChanges()).toBe(false);

      await (await checkbox('Create SMB Share')).uncheck();

      expect(spectator.component.hasUnsavedChanges()).toBe(true);
    });
  });
});

/**
 * The specs above drive the form directly. This one portals it into the real
 * `FormSidePanelContainerComponent` instead, so the form's own `footerActions` and `requiredRoles`
 * are proven to reach an actual panel footer.
 */
describe('DatasetFormComponent hosted in the side panel', () => {
  let fixture: ComponentFixture<FormSidePanelContainerComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FormSidePanelContainerComponent, TranslateModule.forRoot()],
      providers: [
        ...datasetFormProviders,
        mockProvider(DialogService, { confirm: jest.fn(() => of(false)) }),
        { provide: UnsavedChangesService, useValue: { showConfirmDialog: jest.fn(() => of(true)) } },
        ...TnIconTesting.jest.providers(),
      ],
    });

    fixture = TestBed.createComponent(FormSidePanelContainerComponent);
    fixture.componentRef.setInput('portal', new ComponentPortal(DatasetFormComponent));
    fixture.componentRef.setInput('formInputs', { params: { datasetId: 'parent', isNew: true } });
    // A panel without a title has no accessible name, which the library warns about in
    // dev mode; production callers always pass one.
    fixture.componentRef.setInput('title', 'Add Dataset');
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it("renders the form's own Advanced Options footer action alongside the host Save", async () => {
    const loader = TnMenuTesting.rootLoader(fixture);

    expect(await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Advanced Options' }))).not.toBeNull();
    expect(await loader.getHarnessOrNull(TnButtonHarness.with({ label: 'Save' }))).not.toBeNull();
  });

  it("gates the host Save on the form's requiredRoles", () => {
    // DatasetWrite is held here (mockAuth grants everything), so Save renders unwrapped.
    expect(document.querySelector('ix-missing-access-wrapper')).toBeNull();
  });
});
