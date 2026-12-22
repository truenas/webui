import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { of } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import {
  mockApi, mockCall, mockJob, mockUndeclaredCall,
} from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { JobState } from 'app/enums/job-state.enum';
import { DirectoryServicesConfig } from 'app/interfaces/directoryservices-config.interface';
import { DirectoryServicesUpdate } from 'app/interfaces/directoryservices-update.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  DirectoryServicesFormComponent,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.component';
import {
  DirectoryServicesFormModel,
} from 'app/pages/directory-service/components/directory-services-form/directory-services-form.model';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

/**
 * The directory services sections render groups of one model the form owns, so their specs mount the whole
 * form: a section on its own has no tree to bind. This is the setup they share.
 */

export const directoryServicesFormFactory = createComponentFactory({
  component: DirectoryServicesFormComponent,
  providers: [
    ...ixFormTestingProviders(),
    mockAuth(),
    mockApi([
      mockJob('directoryservices.update', { state: JobState.Success }),
      mockCall('directoryservices.certificate_choices', { 1: 'truenas_default' }),
      mockUndeclaredCall('kerberos.keytab.kerberos_principal_choices', ['host/test@REALM.COM', 'nfs/test@REALM.COM']),
    ]),
    mockProvider(DialogService, {
      confirm: jest.fn(() => of(true)),
      info: jest.fn(() => of(true)),
      jobDialog: jest.fn(() => ({ afterClosed: () => of(null) })),
    }),
    mockProvider(ErrorHandlerService),
    provideTnFormFieldErrors(),
  ],
});

export interface DirectoryServicesFormTestbed {
  spectator: Spectator<DirectoryServicesFormComponent>;
  loader: HarnessLoader;
  /** The form's field tree, for the field state (errors, validity) a harness cannot read. */
  tree: () => FieldTree<DirectoryServicesFormModel>;
  /** A control by its label, optionally inside the section `ancestor` names (labels repeat across sections). */
  control: (label: string, ancestor?: string) => Promise<TnFormControlHarness>;
  controlOrNull: (label: string, ancestor?: string) => Promise<TnFormControlHarness | null>;
  /** Sets controls by label, in order, letting the form react after each. */
  fill: (values: Record<string, unknown>, ancestor?: string) => Promise<void>;
  /** Presses Save and returns the `directoryservices.update` payload it sent. */
  save: () => Promise<DirectoryServicesUpdate>;
}

export async function setupDirectoryServicesForm(
  existingConfig?: DirectoryServicesConfig,
): Promise<DirectoryServicesFormTestbed> {
  const spectator = directoryServicesFormFactory({ props: { existingConfig } });
  const loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  await spectator.fixture.whenStable();

  const control = (label: string, ancestor?: string): Promise<TnFormControlHarness> => {
    return loader.getHarness(TnFormControlHarness.with({ label, ...(ancestor ? { ancestor } : {}) }));
  };
  const controlOrNull = (label: string, ancestor?: string): Promise<TnFormControlHarness | null> => {
    return loader.getHarnessOrNull(TnFormControlHarness.with({ label, ...(ancestor ? { ancestor } : {}) }));
  };

  return {
    spectator,
    loader,
    tree: () => (spectator.component as unknown as { form: FieldTree<DirectoryServicesFormModel> }).form,
    control,
    controlOrNull,
    fill: async (values, ancestor) => {
      for (const [label, value] of Object.entries(values)) {
        await (await control(label, ancestor)).setValue(value);
        await spectator.fixture.whenStable();
      }
    },
    save: async () => {
      const api = spectator.inject(ApiService);
      jest.mocked(api.job).mockClear();
      spectator.component.submit();
      await spectator.fixture.whenStable();
      const call = jest.mocked(api.job).mock.calls.find(([method]) => method === 'directoryservices.update');
      if (!call) {
        throw new Error('Save sent no directoryservices.update');
      }
      return JSON.parse(JSON.stringify(call[1][0])) as DirectoryServicesUpdate;
    },
  };
}
