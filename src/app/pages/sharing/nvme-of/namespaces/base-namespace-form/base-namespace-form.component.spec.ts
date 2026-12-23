import { HarnessLoader, parallel } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { createHostFactory, SpectatorHost, mockProvider } from '@ngneat/spectator/jest';
import { TnFormFieldHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MiB } from 'app/constants/bytes.constant';
import { NvmeOfNamespaceType } from 'app/enums/nvme-of.enum';
import { NvmeOfNamespace } from 'app/interfaces/nvme-of.interface';
import { AuthService } from 'app/modules/auth/auth.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  BaseNamespaceFormComponent,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/base-namespace-form.component';
import {
  emptyNamespaceModel, NamespaceFormModel, namespaceSchema, namespaceToModel,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-form.utils';
import {
  getNamespacePathPicker, getNamespaceTypeToggle, mockCreateZvolAction, selectNamespaceType,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/testing/namespace-form.testing';
import { FilesystemService } from 'app/services/filesystem.service';

/** Owns the form, as both real wrappers do, and hands it to the component under test. */
@Component({
  selector: 'ix-namespace-test-host',
  template: '',
  imports: [BaseNamespaceFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class NamespaceTestHost {
  readonly model = signal<NamespaceFormModel>(emptyNamespaceModel());
  readonly form = form(this.model, namespaceSchema);
}

describe('BaseNamespaceFormComponent', () => {
  let spectator: SpectatorHost<BaseNamespaceFormComponent, NamespaceTestHost>;
  let loader: HarnessLoader;

  const getInput = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const model = (): NamespaceFormModel => spectator.hostComponent.model();
  const isInvalid = (): boolean => spectator.hostComponent.form().invalid();

  const createHost = createHostFactory({
    component: BaseNamespaceFormComponent,
    host: NamespaceTestHost,
    overrideComponents: [mockCreateZvolAction()],
    providers: [
      mockProvider(AuthService, {
        hasRole: jest.fn(() => of(true)),
      }),
      mockProvider(FilesystemService),
    ],
  });

  const setupHost = (namespace?: NvmeOfNamespace): void => {
    spectator = createHost('<ix-base-namespace-form [field]="form"></ix-base-namespace-form>', {
      detectChanges: false,
    });
    if (namespace) {
      spectator.hostComponent.model.set(namespaceToModel(namespace));
    }
    spectator.detectChanges();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  };

  describe('creation', () => {
    beforeEach(() => setupHost());

    it('writes a zvol path into the host model', async () => {
      await selectNamespaceType(loader, 'Zvol');
      await (await getNamespacePathPicker(loader)).setValue('/dev/zvol/tank/test-zvol');

      expect(model()).toMatchObject({
        device_path: '/dev/zvol/tank/test-zvol',
      });
    });

    it('shows filename and file size only for a new file', async () => {
      await selectNamespaceType(loader, 'Existing File');
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Filename' }))).toBeNull();

      await selectNamespaceType(loader, 'New File');
      await (await getNamespacePathPicker(loader)).setValue('/mnt/tank');
      await (await getInput('Filename')).setValue('new-file.img');

      expect(model()).toMatchObject({
        device_path: '/mnt/tank',
        filename: 'new-file.img',
      });
    });

    // Regression: visiting New File used to leave the form permanently invalid — Save stayed disabled
    // on every other device type. Hiding the New File fields off that branch is what prevents it.
    it('stays valid on another device type after New File has been visited', async () => {
      await selectNamespaceType(loader, 'New File');
      expect(isInvalid()).toBe(true);

      await selectNamespaceType(loader, 'Existing File');
      await (await getNamespacePathPicker(loader)).setValue('/mnt/tank/test-file');

      expect(isInvalid()).toBe(false);
      expect(spectator.hostComponent.form.filename().hidden()).toBe(true);
      expect(spectator.hostComponent.form.filesize().hidden()).toBe(true);
    });

    it('still requires filename and file size while New File is selected', async () => {
      await selectNamespaceType(loader, 'New File');
      await (await getNamespacePathPicker(loader)).setValue('/mnt/tank');
      expect(isInvalid()).toBe(true);

      await (await getInput('Filename')).setValue('new-file.img');
      await (await getInput('File Size')).setValue('1024 MiB');

      expect(isInvalid()).toBe(false);
    });

    // The rendered required indicator is where the schema's `required` has to land for users. Every
    // field here sits in its own `tn-form-field`, so the count of required fields is the count of
    // required ones in the model.
    it.each([
      ['Zvol', 1],
      ['Existing File', 1],
      ['New File', 3],
    ])('marks every required field as required on %s', async (type, expectedCount) => {
      await selectNamespaceType(loader, type);

      const fields = await loader.getAllHarnesses(TnFormFieldHarness);
      const required = await parallel(() => fields.map((field) => field.isRequired()));
      expect(required.filter(Boolean)).toHaveLength(expectedCount);
    });

    it('clears a previously chosen path when the device type changes', async () => {
      await selectNamespaceType(loader, 'Existing File');
      await (await getNamespacePathPicker(loader)).setValue('/mnt/tank/test-file');
      expect(model().device_path).toBe('/mnt/tank/test-file');

      await selectNamespaceType(loader, 'Zvol');

      expect(model().device_path).toBe('');
    });

    it('clears filename and file size when leaving the New File branch', async () => {
      await selectNamespaceType(loader, 'New File');
      await (await getInput('Filename')).setValue('new-file.img');
      await (await getInput('File Size')).setValue('1024 MiB');

      await selectNamespaceType(loader, 'Zvol');
      await selectNamespaceType(loader, 'New File');

      expect(model()).toMatchObject({ filename: '', filesize: null });
      expect(await (await getInput('Filename')).getValue()).toBe('');
    });
  });

  describe('edits', () => {
    beforeEach(() => setupHost({
      device_type: NvmeOfNamespaceType.Zvol,
      device_path: 'zvol/tank/test-zvol',
      filesize: 512 * MiB,
    } as NvmeOfNamespace));

    it('shows an existing namespace from the host model', async () => {
      const checkedToggle = await getNamespaceTypeToggle(loader, 'Zvol');
      expect(await checkedToggle.isChecked()).toBe(true);

      expect(await (await getNamespacePathPicker(loader)).getValue()).toBe('zvol/tank/test-zvol');
    });

    // The model for an existing namespace must not seed New File's fields: switching branches would
    // otherwise show the old namespace's size beside a blank filename.
    it('does not carry the existing filesize into the New File branch', async () => {
      await selectNamespaceType(loader, 'New File');

      expect(model().filesize).toBeNull();
      expect(model().filename).toBe('');
    });
  });
});
