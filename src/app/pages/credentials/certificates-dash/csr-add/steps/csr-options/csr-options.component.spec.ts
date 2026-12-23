import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnStepperComponent } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { CertificateDigestAlgorithm } from 'app/enums/certificate-digest-algorithm.enum';
import { CertificateKeyType } from 'app/enums/certificate-key-type.enum';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  CsrOptionsComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-options/csr-options.component';

describe('CsrOptionsComponent', () => {
  let spectator: Spectator<CsrOptionsComponent>;
  let loader: HarnessLoader;

  const setField = async (label: string, value: string): Promise<void> => {
    await (await loader.getHarness(TnFormControlHarness.with({ label }))).setValue(value);
  };

  const createComponent = createComponentFactory({
    component: CsrOptionsComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockCall('certificate.ec_curve_choices', {
          BrainpoolP512R1: 'BrainpoolP512R1',
          SECP256K1: 'SECP256K1',
        }),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  describe('RSA key type', () => {
    beforeEach(async () => {
      await setField('Key Type', 'RSA');
      await setField('Key Length', '4096');
      await setField('Digest Algorithm', 'SHA384');
    });

    it('returns fields when getPayload() is called', () => {
      expect(spectator.component.getPayload()).toEqual({
        digest_algorithm: CertificateDigestAlgorithm.Sha384,
        key_length: 4096,
        key_type: CertificateKeyType.Rsa,
      });
    });

    it('returns a summary when getSummary() is called', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Key Type',
          value: 'RSA',
        },
        {
          label: 'Key Length',
          value: '4096',
        },
        {
          label: 'Digest Algorithm',
          value: 'SHA384',
        },
      ]);
    });
  });

  describe('EC key type', () => {
    beforeEach(async () => {
      await setField('Key Type', 'EC');
      await setField('Digest Algorithm', 'SHA384');
      await setField('EC Curve', 'SECP256K1');
    });

    it('returns fields when getPayload() is called for a key of EC type', () => {
      expect(spectator.component.getPayload()).toEqual({
        ec_curve: 'SECP256K1',
        digest_algorithm: CertificateDigestAlgorithm.Sha384,
        key_type: CertificateKeyType.Ec,
      });
    });

    it('returns a summary when getSummary() is called', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Key Type',
          value: 'EC',
        },
        {
          label: 'EC Curve',
          value: 'SECP256K1',
        },
        {
          label: 'Digest Algorithm',
          value: 'SHA384',
        },
      ]);
    });
  });

  describe('hasLifetime', () => {
    it('shows Lifetime field when hasLifetime is true', async () => {
      spectator.setInput({ hasLifetime: true });

      await setField('Lifetime', '3660');

      expect(spectator.component.getPayload()).toMatchObject({
        lifetime: 3660,
      });

      expect(spectator.component.getSummary()).toContainEqual({
        label: 'Lifetime',
        value: '3660',
      });
    });

    it('leaves Lifetime out and does not block the step when hasLifetime is false', async () => {
      expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Lifetime' }))).toBeNull();
      expect(spectator.component.getPayload()).not.toHaveProperty('lifetime');
      expect(spectator.component.completed()).toBe(true);
    });
  });

  it('applies the key settings of a CSR profile', async () => {
    spectator.component.patchFromProfile({
      key_type: CertificateKeyType.Ec,
      key_length: 4096,
      digest_algorithm: CertificateDigestAlgorithm.Sha512,
      lifetime: 825,
    });
    spectator.detectChanges();

    expect(await (await loader.getHarness(TnFormControlHarness.with({ label: 'Key Type' }))).getValue()).toBe('EC');
    expect(await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Key Length' }))).toBeNull();
    expect(spectator.component.getPayload()).toEqual({
      key_type: CertificateKeyType.Ec,
      ec_curve: 'BrainpoolP384R1',
      digest_algorithm: CertificateDigestAlgorithm.Sha512,
    });
  });
});
