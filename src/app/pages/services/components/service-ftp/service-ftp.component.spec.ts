import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { TnCheckboxHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxPermissionsComponent } from 'app/modules/forms/controls/ix-permissions/ix-permissions.component';
import {
  WithManageCertificatesLinkComponent,
} from 'app/modules/forms/controls/with-manage-certificates-link/with-manage-certificates-link.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceFtpComponent } from 'app/pages/services/components/service-ftp/service-ftp.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { SystemGeneralService } from 'app/services/system-general.service';

type FtpConfig = CallResponse<WebUiApiDirectory, 'ftp.config'>;

describe('ServiceFtpComponent', () => {
  let spectator: Spectator<ServiceFtpComponent>;
  let loader: HarnessLoader;
  const existingFtpConfig = {
    anonpath: '/mnt/x',
    anonuserbw: 3145728,
    anonuserdlbw: 5120,
    banner: 'Welcome',
    clients: 5,
    defaultroot: true,
    dirmask: '755',
    filemask: '700',
    fxp: true,
    ident: true,
    ipconnections: 2,
    localuserbw: 1048576,
    localuserdlbw: 2097152,
    loginattempt: 1,
    masqaddress: '192.168.1.110',
    onlyanonymous: true,
    onlylocal: true,
    options: '--test=value',
    passiveportsmax: 12000,
    passiveportsmin: 10000,
    port: 21,
    resume: true,
    reversedns: true,
    ssltls_certificate: 1,
    timeout: 600,
    timeout_notransfer: 300,
    tls: true,
    tls_opt_allow_client_renegotiations: true,
    tls_opt_allow_dot_login: false,
    tls_opt_allow_per_user: true,
    tls_opt_common_name_required: true,
    tls_opt_dns_name_required: true,
    tls_opt_enable_diags: false,
    tls_opt_export_cert_data: true,
    tls_opt_ip_address_required: false,
    tls_opt_no_empty_fragments: false,
    tls_opt_no_session_reuse_required: false,
    tls_opt_stdenvvars: true,
    tls_policy: '!data',
  } as FtpConfig;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const hasField = async (label: string): Promise<boolean> => (await loader.getAllHarnesses(
    TnFormControlHarness.with({ label }),
  )).length > 0;
  const hasCheckbox = async (label: string): Promise<boolean> => (await loader.getAllHarnesses(
    TnCheckboxHarness.with({ label }),
  )).length > 0;
  // The Advanced/Basic toggle is rendered by the side-panel host from `footerActions`.
  const toggleAdvancedOptions = (): void => {
    const [toggleAdvanced] = spectator.component.footerActions;
    toggleAdvanced.onClick();
    spectator.detectChanges();
  };

  const createComponent = createRoutingFactory({
    component: ServiceFtpComponent,
    imports: [
      IxPermissionsComponent,
      WithManageCertificatesLinkComponent,
    ],
    providers: [
      mockApi([
        mockCall('ftp.config', {
          ...existingFtpConfig,
          id: 1,
        }),
        mockCall('ftp.update', {} as FtpConfig),
      ]),
      mockProvider(SystemGeneralService, {
        getCertificates: () => of([
          { id: 1, name: 'Secure certificate' },
        ]),
      }),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(() => {
          return () => of([]);
        }),
      }),
      mockProvider(DialogService, {
        confirm: jest.fn(() => of(true)),
      }),
      ...ixFormTestingProviders(),
      mockAuth(),
    ],
  });

  beforeEach(() => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('blocks Save when the initial config load fails', async () => {
    expect(spectator.component.canSubmit()).toBe(true);

    const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal')
      .mockReturnValue(of(true));
    spectator.inject(MockApiService).mockCallError('ftp.config');

    // A fresh instance rather than a second `ngOnInit()` on the one from `beforeEach`:
    // re-initialising an already-initialised form re-runs the config load,
    // so the assertion would hinge on double-init being harmless.
    const failed = TestBed.createComponent(ServiceFtpComponent);
    failed.detectChanges();
    await failed.whenStable();

    expect(showErrorModal).toHaveBeenCalled();
    // `hasLoadFailed` is what the panel reads (for its banner) and what `<ix-form>`'s
    // extraDisabled is bound to; that binding blocking Save is covered in the ix-form spec.
    expect(failed.componentInstance.hasLoadFailed()).toBe(true);
    expect(failed.componentInstance.canSubmit()).toBe(false);
  });

  it('loads and shows current settings for FTP service', async () => {
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('ftp.config');

    expect(await (await getField('Port')).getValue()).toBe('21');
    expect(await (await getField('Clients')).getValue()).toBe('5');
    expect(await (await getField('Connections')).getValue()).toBe('2');
    expect(await (await getField('Login Attempts')).getValue()).toBe('1');
    expect(await (await getField('Notransfer Timeout')).getValue()).toBe('300');
    expect(await (await getField('Timeout')).getValue()).toBe('600');
  });

  it('exposes a single footer action that flips between Advanced and Basic Options', () => {
    expect(spectator.component.footerActions).toHaveLength(1);

    const [toggleAdvanced] = spectator.component.footerActions;
    expect(toggleAdvanced.label).toBe('Advanced Options');
    expect(toggleAdvanced.testId).toBe('toggle-advanced-options');

    toggleAdvancedOptions();

    expect(spectator.component.footerActions[0].label).toBe('Basic Options');
  });

  it('shows advanced options when advanced mode is toggled', async () => {
    toggleAdvancedOptions();

    expect(await (await getField('Certificate')).getValue()).toBe('Secure certificate');

    expect(await (await getCheckbox('Always Chroot')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Allow Anonymous Login')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Allow Local User Login')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Require IDENT Authentication')).isChecked()).toBe(true);

    expect(await (await getCheckbox('Enable TLS')).isChecked()).toBe(true);
    expect(await (await getField('TLS Policy')).getValue()).toBe('!Data');
    expect(await (await getCheckbox('TLS Allow Client Renegotiations')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS Allow Dot Login')).isChecked()).toBe(false);
    expect(await (await getCheckbox('TLS Allow Per User')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS Common Name Required')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS Enable Diagnostics')).isChecked()).toBe(false);
    expect(await (await getCheckbox('TLS Export Certificate Data')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS No Empty Fragments')).isChecked()).toBe(false);
    expect(await (await getCheckbox('TLS No Session Reuse Required')).isChecked()).toBe(false);
    expect(await (await getCheckbox('TLS Export Standard Vars')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS DNS Name Required')).isChecked()).toBe(true);
    expect(await (await getCheckbox('TLS IP Address Required')).isChecked()).toBe(false);

    expect(await (await getField('Minimum Passive Port')).getValue()).toBe('10000');
    expect(await (await getField('Maximum Passive Port')).getValue()).toBe('12000');
    expect(await (await getCheckbox('Enable FXP')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Allow Transfer Resumption')).isChecked()).toBe(true);
    expect(await (await getCheckbox('Perform Reverse DNS Lookups')).isChecked()).toBe(true);
    expect(await (await getField('Masquerade Address')).getValue()).toBe('192.168.1.110');
    expect(await (await getField('Display Login')).getValue()).toBe('Welcome');
    expect(await (await getField('Auxiliary Parameters')).getValue()).toBe('--test=value');

    expect(await (await getField('Local User Upload Bandwidth')).getValue()).toBe('1 GiB');
    expect(await (await getField('Local User Download Bandwidth')).getValue()).toBe('2 GiB');
    expect(await (await getField('Anonymous User Upload Bandwidth')).getValue()).toBe('3 GiB');
    expect(await (await getField('Anonymous User Download Bandwidth')).getValue()).toBe('5 MiB');
  });

  it('updates config for FTP service when form is submitted', async () => {
    toggleAdvancedOptions();

    await (await getCheckbox('TLS IP Address Required')).check();
    await (await getField('Anonymous User Download Bandwidth')).setValue('5');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('ftp.update', [{
      ...existingFtpConfig,
      tls_opt_ip_address_required: true,
      anonuserdlbw: 5,
    }]);
  });

  it('blocks Save while TLS is on without a certificate, and sends TLS on once one is picked', async () => {
    toggleAdvancedOptions();

    await (await getCheckbox('Enable TLS')).uncheck();
    expect(spectator.component.canSubmit()).toBe(true);

    await (await getCheckbox('Enable TLS')).check();
    // An empty value is what the select shows as its 'Select an option' placeholder.
    expect(await (await getField('Certificate')).getValue()).toBe('');
    expect(spectator.component.canSubmit()).toBe(false);

    await (await getField('Certificate')).setValue('Secure certificate');
    expect(spectator.component.canSubmit()).toBe(true);

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('ftp.update', [{
      ...existingFtpConfig,
      tls: true,
      ssltls_certificate: 1,
    }]);
  });

  it('does not show TLS fields when TLS is off', async () => {
    toggleAdvancedOptions();

    await (await getCheckbox('Enable TLS')).uncheck();

    expect(await hasField('TLS Policy')).toBe(false);
    expect(await hasCheckbox('TLS Allow Client Renegotiations')).toBe(false);
    expect(await hasCheckbox('TLS Allow Dot Login')).toBe(false);
    expect(await hasCheckbox('TLS Allow Per User')).toBe(false);
    expect(await hasCheckbox('TLS Common Name Required')).toBe(false);
    expect(await hasCheckbox('TLS Enable Diagnostics')).toBe(false);
    expect(await hasCheckbox('TLS Export Certificate Data')).toBe(false);
    expect(await hasCheckbox('TLS No Empty Fragments')).toBe(false);
    expect(await hasCheckbox('TLS No Session Reuse Required')).toBe(false);
    expect(await hasCheckbox('TLS Export Standard Vars')).toBe(false);
    expect(await hasCheckbox('TLS DNS Name Required')).toBe(false);
    expect(await hasCheckbox('TLS IP Address Required')).toBe(false);
  });
});
