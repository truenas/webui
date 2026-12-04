import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnStepperComponent } from '@truenas/ui-components';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  CsrImportComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-import/csr-import.component';

describe('CsrImportComponent', () => {
  let spectator: Spectator<CsrImportComponent>;
  let loader: HarnessLoader;

  const csr = '-----BEGIN CERTIFICATE REQUEST-----\n'
    + 'ABCDEFGHAwIBAgIJAKZQZ2Z0Z0ZmMA0GCSqGSIb3DQEBCwUA0987654321\n'
    + '-----END CERTIFICATE REQUEST-----';

  const labels: Record<string, string> = {
    CSR: 'Signing Request',
    privatekey: 'Private Key',
    passphrase: 'Passphrase',
    passphrase2: 'Confirm Passphrase',
  };

  async function setInputs(values: Record<string, string>): Promise<void> {
    for (const [name, value] of Object.entries(values)) {
      await (await loader.getHarness(TnFormControlHarness.with({ label: labels[name] }))).setValue(value);
    }
  }

  const createComponent = createComponentFactory({
    component: CsrImportComponent,
    providers: [
      mockProvider(TnStepperComponent),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    await setInputs({
      CSR: csr,
      privatekey: 'ABHDDJJKEY',
      passphrase: '123456',
      passphrase2: '123456',
    });
  });

  it('returns fields to import certificate when getPayload() is called', () => {
    expect(spectator.component.getPayload()).toEqual({
      CSR: csr,
      passphrase: '123456',
      privatekey: 'ABHDDJJKEY',
    });
  });

  it('returns summary when getSummary() is called', () => {
    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'Signing Request',
        value: 'ABCDEF......654321',
      },
      {
        label: 'Passphrase',
        value: 'With passphrase',
      },
    ]);
  });

  it('converts empty strings to null in getPayload()', async () => {
    await setInputs({
      CSR: csr,
      privatekey: '',
      passphrase: '',
      passphrase2: '',
    });

    expect(spectator.component.getPayload()).toEqual({
      CSR: csr,
      passphrase: null,
      privatekey: null,
    });
  });

  it('returns summary without passphrase when passphrase is empty', async () => {
    await setInputs({
      CSR: csr,
      privatekey: 'ABHDDJJKEY',
      passphrase: '',
      passphrase2: '',
    });

    expect(spectator.component.getSummary()).toEqual([
      {
        label: 'Signing Request',
        value: 'ABCDEF......654321',
      },
    ]);
  });

  it('handles whitespace-only strings by converting to null', async () => {
    await setInputs({
      CSR: csr,
      privatekey: '   ',
      passphrase: ' \t ',
      passphrase2: ' \t ',
    });

    const payload = spectator.component.getPayload();
    expect(payload.passphrase).toBeNull();
    expect(payload.privatekey).toBeNull();
  });

  it('preserves non-empty values correctly', async () => {
    const privateKey = '-----BEGIN PRIVATE KEY-----\ntest\n-----END PRIVATE KEY-----';
    const passphrase = 'my-secure-passphrase';

    await setInputs({
      CSR: csr,
      privatekey: privateKey,
      passphrase,
      passphrase2: passphrase,
    });

    expect(spectator.component.getPayload()).toEqual({
      CSR: csr,
      passphrase,
      privatekey: privateKey,
    });
  });

  it('is incomplete while the passphrases differ', async () => {
    expect(spectator.component.completed()).toBe(true);

    await setInputs({ passphrase2: 'different' });

    expect(spectator.component.completed()).toBe(false);
  });
});
