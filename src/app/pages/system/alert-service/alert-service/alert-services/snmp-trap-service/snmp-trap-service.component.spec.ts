import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  SnmpTrapServiceComponent,
} from 'app/pages/system/alert-service/alert-service/alert-services/snmp-trap-service/snmp-trap-service.component';

describe('SnmpTrapServiceComponent', () => {
  let spectator: Spectator<SnmpTrapServiceComponent>;
  let loader: HarnessLoader;
  const createComponent = createComponentFactory({
    component: SnmpTrapServiceComponent,
  });

  const labels: Record<string, string> = {
    host: 'Hostname',
    port: 'Port',
    v3: 'SNMPv3 Security Model',
    v3_username: 'Username',
    v3_authkey: 'Secret Authentication Key',
    v3_privkey: 'Secret Encryption Key',
    v3_authprotocol: 'Authentication Protocol',
    v3_privprotocol: 'Encryption Protocol',
    community: 'SNMP Community',
  };
  const getInput = (name: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label: labels[name] }),
  );

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  describe('non v3 security model', () => {
    it('renders a form with alert service values', async () => {
      spectator.component.setValues({
        host: 'hostname.com',
        port: 162,
        v3: false,
        community: 'public',
      });

      expect(await (await getInput('host')).getValue()).toBe('hostname.com');
      expect(await (await getInput('port')).getValue()).toBe('162');
      expect(await (await getInput('community')).getValue()).toBe('public');
      expect(await (await getInput('v3')).getValue()).toBe(false);
    });

    it('returns alert service form values when getSubmitAttributes is called', async () => {
      await (await getInput('host')).setValue('newname.com');
      await (await getInput('port')).setValue('163');
      await (await getInput('community')).setValue('my-community');
      await (await getInput('v3')).setValue(false);

      const submittedValues = spectator.component.getSubmitAttributes();
      expect(submittedValues).toEqual({
        host: 'newname.com',
        port: 163,
        community: 'my-community',
        v3: false,
      });
    });
  });

  describe('v3 username validation', () => {
    it('requires a username while the SNMPv3 security model is on', async () => {
      await (await getInput('host')).setValue('truenas.com');
      await (await getInput('v3')).setValue(true);

      expect(spectator.component.isValid()).toBe(false);
    });

    it('stops requiring a username when the SNMPv3 security model is turned back off', async () => {
      await (await getInput('host')).setValue('truenas.com');
      await (await getInput('v3')).setValue(true);
      await (await getInput('v3')).setValue(false);

      expect(spectator.component.isValid()).toBe(true);
    });
  });

  describe('v3 security model', () => {
    it('renders a form with alert service values', async () => {
      spectator.component.setValues({
        host: 'hostname.com',
        port: 162,
        v3: true,
        community: 'public',
        v3_username: 'john',
        v3_authkey: 'authkey1',
        v3_privkey: 'encryptionkey1',
        v3_authprotocol: 'MD5',
        v3_privprotocol: 'AESCFB128',
      });
      spectator.detectChanges();

      expect(await (await getInput('host')).getValue()).toBe('hostname.com');
      expect(await (await getInput('port')).getValue()).toBe('162');
      expect(await (await getInput('community')).getValue()).toBe('public');
      expect(await (await getInput('v3')).getValue()).toBe(true);
      expect(await (await getInput('v3_username')).getValue()).toBe('john');
      expect(await (await getInput('v3_authkey')).getValue()).toBe('authkey1');
      expect(await (await getInput('v3_privkey')).getValue()).toBe('encryptionkey1');
      expect(await (await getInput('v3_authprotocol')).getValue()).toBe('MD5');
      expect(await (await getInput('v3_privprotocol')).getValue()).toBe('CFB128-AES-128');
    });

    it('returns alert service form values when getSubmitAttributes is called', async () => {
      await (await getInput('host')).setValue('truenas.com');
      await (await getInput('port')).setValue('163');
      await (await getInput('community')).setValue('my-community');
      await (await getInput('v3')).setValue(true);

      await (await getInput('v3_username')).setValue('eve');
      await (await getInput('v3_authkey')).setValue('authkey2');
      await (await getInput('v3_privkey')).setValue('encryptionkey2');
      await (await getInput('v3_authprotocol')).setValue('SHA');
      await (await getInput('v3_privprotocol')).setValue('DES');

      const submittedValues = spectator.component.getSubmitAttributes();
      expect(submittedValues).toEqual({
        community: 'my-community',
        host: 'truenas.com',
        port: 163,
        v3: true,
        v3_authkey: 'authkey2',
        v3_authprotocol: 'SHA',
        v3_privkey: 'encryptionkey2',
        v3_privprotocol: 'DES',
        v3_username: 'eve',
      });
    });
  });
});
