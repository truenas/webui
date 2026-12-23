import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnButtonHarness, TnCheckboxHarness, TnChipInputHarness } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { of } from 'rxjs';
import { mockApi, mockCall, mockJob } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { CertificateDigestAlgorithm } from 'app/enums/certificate-digest-algorithm.enum';
import { CertificateKeyType } from 'app/enums/certificate-key-type.enum';
import { JobState } from 'app/enums/job-state.enum';
import { CertificateProfile } from 'app/interfaces/certificate.interface';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { SummaryComponent } from 'app/modules/summary/summary.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  CsrConstraintsComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-constraints/csr-constraints.component';
import {
  CsrIdentifierAndTypeComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-identifier-and-type/csr-identifier-and-type.component';
import {
  CsrImportComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-import/csr-import.component';
import {
  CsrOptionsComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-options/csr-options.component';
import {
  CsrSubjectComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-subject/csr-subject.component';
import { SystemGeneralService } from 'app/services/system-general.service';
import { CsrAddComponent } from './csr-add.component';

describe('CsrAddComponent', () => {
  let spectator: Spectator<CsrAddComponent>;
  let loader: HarnessLoader;
  let nextButton: TnButtonHarness;

  const profile = {
    lifetime: 3650,
    key_type: CertificateKeyType.Rsa,
    cert_extensions: {
      BasicConstraints: {
        enabled: true,
      },
      ExtendedKeyUsage: {},
      KeyUsage: {},
    },
  } as CertificateProfile;
  const createComponent = createComponentFactory({
    component: CsrAddComponent,
    declarations: [
      CsrIdentifierAndTypeComponent,
      CsrOptionsComponent,
      CsrSubjectComponent,
      CsrConstraintsComponent,
      CsrImportComponent,
      MockComponent(SummaryComponent),
    ],
    providers: [
      mockApi([
        mockCall('webui.crypto.csr_profiles', {
          'HTTPS RSA Certificate': profile,
        } as unknown as CallResponse<WebUiApiDirectory, 'webui.crypto.csr_profiles'>),
        mockCall('certificate.ec_curve_choices', {
          BrainpoolP512R1: 'BrainpoolP512R1',
        }),
        mockCall('certificate.extended_key_usage_choices', {
          CLIENT_AUTH: 'CLIENT_AUTH',
        }),
        mockJob('certificate.create', { state: JobState.Success }),
      ]),
      mockProvider(SystemGeneralService, {
        getCertificateCountryChoices: () => of({
          US: 'United States',
        }),
      }),
      mockAuth(),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await updateStepHarnesses();
  });

  async function updateStepHarnesses(): Promise<void> {
    // tn-stepper renders only the active step's content, so the single visible
    // form, controls and Next button resolve straight from the document-root loader.
    nextButton = await loader.getHarness(TnButtonHarness.with({ label: 'Next' }));
  }

  const labels: Record<string, string> = {
    name: 'Name',
    create_type: 'Type',
    profile: 'Profile',
    CSR: 'Signing Request',
    privatekey: 'Private Key',
    passphrase: 'Passphrase',
    passphrase2: 'Confirm Passphrase',
    country: 'Country',
    state: 'State',
    city: 'Locality',
    organization: 'Organization',
    organizational_unit: 'Organizational Unit',
    email: 'Email',
    path_length: 'Path Length',
    BasicConstraints: 'Basic Constraints Config',
    usages: 'Usages',
  };

  const getField = (name: string): Promise<TnFormControlHarness> => {
    return loader.getHarness(TnFormControlHarness.with({ label: labels[name] }));
  };

  async function setInput(name: string, value: string): Promise<void> {
    await (await getField(name)).setValue(value);
  }

  async function setCheckbox(label: string, value: boolean): Promise<void> {
    const checkbox = await loader.getHarness(TnCheckboxHarness.with({ label }));
    if (value) {
      await checkbox.check();
    } else {
      await checkbox.uncheck();
    }
  }

  async function selectValue(name: string, ...options: string[]): Promise<void> {
    const select = await getField(name);
    for (const option of options) {
      await select.setValue(option);
    }
  }

  it('creates a new certificate when Type = Certificate Signing Request and form is submitted', async () => {
    const closedSpy = jest.fn();
    spectator.component.closed.subscribe(closedSpy);

    await setInput('name', 'new');
    await selectValue('create_type', 'Certificate Signing Request');

    await nextButton.click();
    await updateStepHarnesses();

    await nextButton.click();
    await updateStepHarnesses();

    await selectValue('country', 'United States');
    const sanChips = await loader.getHarness(TnChipInputHarness);
    await sanChips.addChip('jobs.umbrella.com');
    await setInput('state', 'Pennsylvania');
    await setInput('city', 'Racoon City');
    await setInput('organization', 'Umbrella Corp');
    await setInput('organizational_unit', 'Virus Research Dept');
    await setInput('email', 'no-reply@umbrella.com');

    await nextButton.click();
    await updateStepHarnesses();

    await setCheckbox('Basic Constraints', true);
    await setCheckbox('Extended Key Usage', true);
    await setInput('path_length', '128');
    await selectValue('BasicConstraints', 'CA', 'Critical Extension');
    await selectValue('usages', 'CLIENT_AUTH');
    await setCheckbox('Critical Extension', true);

    await nextButton.click();

    await (await loader.getHarness(TnButtonHarness.with({ label: 'Save' }))).click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [
      {
        name: 'new',
        create_type: CertificateCreateType.CreateCsr,
        key_type: CertificateKeyType.Rsa,
        key_length: 2048,
        digest_algorithm: CertificateDigestAlgorithm.Sha256,
        country: 'US',
        state: 'Pennsylvania',
        city: 'Racoon City',
        organization: 'Umbrella Corp',
        organizational_unit: 'Virus Research Dept',
        email: 'no-reply@umbrella.com',
        san: ['jobs.umbrella.com'],
        cert_extensions: {
          BasicConstraints: {
            enabled: true,
            path_length: 128,
            ca: true,
            extension_critical: true,
          },
          ExtendedKeyUsage: {
            enabled: true,
            extension_critical: true,
            usages: ['CLIENT_AUTH'],
          },
          KeyUsage: {
            enabled: false,
          },
        },
      },
    ]);
    expect(closedSpy).toHaveBeenCalledWith(true);
  });

  it('imports a certificate when Type = Import CSR and form is submitted', async () => {
    await setInput('name', 'import');
    await selectValue('create_type', 'Import Certificate Signing Request');

    await nextButton.click();
    await updateStepHarnesses();

    await setInput('CSR', '-----BEGIN CERTIFICATE REQUEST-----');
    await setInput('privatekey', '-----BEGIN PRIVATE REQUEST-----');
    await setInput('passphrase', '1234567890');
    await setInput('passphrase2', '1234567890');

    await nextButton.click();

    await (await loader.getHarness(TnButtonHarness.with({ label: 'Save' }))).click();

    expect(spectator.inject(ApiService).job).toHaveBeenCalledWith('certificate.create', [{
      name: 'import',
      create_type: CertificateCreateType.ImportCsr,
      CSR: '-----BEGIN CERTIFICATE REQUEST-----',
      passphrase: '1234567890',
      privatekey: '-----BEGIN PRIVATE REQUEST-----',
    }]);
  });

  it('shows summary on the last step of the wizard', async () => {
    await setInput('name', 'import');
    await selectValue('create_type', 'Import Certificate Signing Request');

    await nextButton.click();
    await updateStepHarnesses();

    await setInput(
      'CSR',
      '-----BEGIN CERTIFICATE REQUEST-----\n'
      + 'ABCDEFGHAwIBAgIJAKZQZ2Z0Z0ZmMA0GCSqGSIb3DQEBCwUA0987654321\n'
      + '-----END CERTIFICATE REQUEST-----',
    );
    await setInput('privatekey', '-----BEGIN PRIVATE-----');
    await setInput('passphrase', '1234567890');
    await setInput('passphrase2', '1234567890');

    await nextButton.click();

    const summary = spectator.query(SummaryComponent)!;
    expect(summary.summary).toEqual([
      [
        { label: 'Name', value: 'import' },
        { label: 'Type', value: 'Import Certificate Signing Request' },
      ],
      [
        { label: 'Signing Request', value: 'ABCDEF......654321' },
        { label: 'Passphrase', value: 'With passphrase' },
      ],
    ]);
  });

  it('shows the fields of the constraints enabled by a profile selected on an earlier step', async () => {
    await setInput('name', 'profile');
    await selectValue('profile', 'HTTPS RSA Certificate');

    await nextButton.click();
    await updateStepHarnesses();

    await nextButton.click();
    await updateStepHarnesses();

    await selectValue('country', 'United States');
    const sanChips = await loader.getHarness(TnChipInputHarness);
    await sanChips.addChip('jobs.umbrella.com');
    await setInput('state', 'Pennsylvania');
    await setInput('city', 'Racoon City');
    await setInput('organization', 'Umbrella Corp');
    await setInput('email', 'no-reply@umbrella.com');

    await nextButton.click();
    await updateStepHarnesses();

    const basicConstraints = await loader.getHarness(TnCheckboxHarness.with({ label: 'Basic Constraints' }));
    expect(await basicConstraints.isChecked()).toBe(true);

    // The checkbox is checked by the profile, so the fields it controls must be shown right away.
    const pathLength = await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Path Length' }));
    expect(pathLength).not.toBeNull();
  });

  it('updates form fields and sets constrains when Profile is emitted by CertificateIdentifierAndTypeComponent', async () => {
    // tn-stepper only renders the active step's content, so inactive step
    // components are resolved via the parent's viewChild signals rather than a DOM query.
    const optionsForm = spectator.component.options()!;
    jest.spyOn(optionsForm, 'patchFromProfile');

    const constraintsForm = spectator.component.constraints()!;
    jest.spyOn(constraintsForm, 'setFromProfile');

    await setInput('name', 'profile');
    await selectValue('profile', 'HTTPS RSA Certificate');

    const { cert_extensions: extensions, ...nonExtensionFields } = profile;
    expect(optionsForm.patchFromProfile).toHaveBeenCalledWith(nonExtensionFields);
    expect(constraintsForm.setFromProfile).toHaveBeenCalledWith(extensions);
  });
});
