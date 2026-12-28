import { DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness, TnDialog, TnStepperComponent } from '@truenas/ui-components';
import { of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  InstallationMediaStepComponent,
} from 'app/pages/vm/vm-wizard/steps/5-installation-media-step/installation-media-step.component';
import { UploadIsoDialogComponent } from 'app/pages/vm/vm-wizard/upload-iso-dialog/upload-iso-dialog.component';
import { newVmWizardModel, VmWizardMediaModel } from 'app/pages/vm/vm-wizard/vm-wizard.model';
import { FilesystemService } from 'app/services/filesystem.service';

describe('InstallationMediaStepComponent', () => {
  let spectator: Spectator<InstallationMediaStepComponent>;
  let loader: HarnessLoader;
  let model: WritableSignal<VmWizardMediaModel>;
  let explorer: TnFormControlHarness;

  const createComponent = createComponentFactory({
    component: InstallationMediaStepComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({
          closed: of('/mnt/iso/new-windows.iso'),
          close: jest.fn(),
        } as unknown as DialogRef)),
      }),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(),
      }),
      mockAuth(),
    ],
  });

  beforeEach(async () => {
    model = signal({ ...newVmWizardModel().media });
    const mediaForm = TestBed.runInInjectionContext(() => form(model));
    spectator = createComponent({ props: { form: mediaForm } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    explorer = await loader.getHarness(
      TnFormControlHarness.with({ label: 'Optional: Choose installation media image' }),
    );
  });

  it('shows form with form field to select ISO path', async () => {
    await explorer.setValue('/mnt/iso/windows.iso');

    expect(model()).toEqual({
      iso_path: '/mnt/iso/windows.iso',
    });
  });

  it('returns summary when getSummary() is called', async () => {
    await explorer.setValue('/mnt/iso/windows.iso');

    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'Installation Media',
        value: '/mnt/iso/windows.iso',
      },
    ]);
  });

  it('returns an empty summary when no ISO is picked', () => {
    expect(spectator.component.getSummary()).toEqual([]);
  });

  it('shows button to upload new ISO', async () => {
    const uploadButton = await loader.getHarness(TnButtonHarness.with({ label: 'Upload New Image File' }));
    await uploadButton.click();

    expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(UploadIsoDialogComponent);

    expect(model()).toEqual({
      iso_path: '/mnt/iso/new-windows.iso',
    });
  });
});
