import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnStepperComponent } from '@truenas/ui-components';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { CertificateCreateType } from 'app/enums/certificate-create-type.enum';
import { CertificateProfile } from 'app/interfaces/certificate.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  CsrIdentifierAndTypeComponent,
} from 'app/pages/credentials/certificates-dash/csr-add/steps/csr-identifier-and-type/csr-identifier-and-type.component';

describe('CsrIdentifierAndTypeComponent', () => {
  let spectator: Spectator<CsrIdentifierAndTypeComponent>;
  let loader: HarnessLoader;

  const setField = async (label: string, value: string): Promise<void> => {
    await (await loader.getHarness(TnFormControlHarness.with({ label }))).setValue(value);
  };

  const httpsProfile = {} as CertificateProfile;
  const openvpnProfile = {} as CertificateProfile;

  const createComponent = createComponentFactory({
    component: CsrIdentifierAndTypeComponent,
    providers: [
      mockProvider(TnStepperComponent),
      mockApi([
        mockCall('webui.crypto.csr_profiles', {
          'HTTPS ECC Certificate': httpsProfile,
          'Openvpn Client Certificate': openvpnProfile,
        } as unknown as CallResponse<WebUiApiDirectory, 'webui.crypto.csr_profiles'>),
      ]),
      mockProvider(DialogService),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    jest.spyOn(spectator.component.profileSelected, 'emit');
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  describe('creating new CSR', () => {
    beforeEach(async () => {
      await setField('Name', 'New');
      await setField('Type', 'Certificate Signing Request');
      await setField('Profile', 'Openvpn Client Certificate');
    });

    it('returns name and type when getPayload is called', () => {
      expect(spectator.component.getPayload()).toEqual({
        name: 'New',
        create_type: CertificateCreateType.CreateCsr,
      });
    });

    it('emits (profileSelected) when Profile is selected', () => {
      expect(spectator.component.profileSelected.emit).toHaveBeenCalledWith(openvpnProfile);
    });

    it('returns summary with Profile when getSummary is called', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Name',
          value: 'New',
        },
        {
          label: 'Type',
          value: 'Certificate Signing Request',
        },
        {
          label: 'Profile',
          value: 'Openvpn Client Certificate',
        },
      ]);
    });
  });

  it('blocks Next until the name is valid', async () => {
    expect(spectator.component.completed()).toBe(false);

    await setField('Name', 'has spaces');
    expect(spectator.component.completed()).toBe(false);

    await setField('Name', 'valid_name-1');
    expect(spectator.component.completed()).toBe(true);
  });

  describe('importing a certificate', () => {
    beforeEach(async () => {
      await setField('Name', 'Import');
      await setField('Type', 'Import Certificate Signing Request');
    });

    it('does not show a Profile field when Type is changed to Import', async () => {
      const profileSelect = await loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Profile' }));
      expect(profileSelect).toBeNull();
    });

    it('returns summary with Name and Type when getSummary is called', () => {
      expect(spectator.component.getSummary()).toEqual([
        {
          label: 'Name',
          value: 'Import',
        },
        {
          label: 'Type',
          value: 'Import Certificate Signing Request',
        },
      ]);
    });
  });
});
