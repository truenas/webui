import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { MatDialog } from '@angular/material/dialog';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { mockEntitlements } from 'app/core/testing/utils/mock-entitlements.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import {
  S3Access, S3AuditOverflow, S3GrantAction, S3LogLevel, S3PrincipalType, S3TlsVersion,
} from 'app/enums/s3.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { Certificate } from 'app/interfaces/certificate.interface';
import { S3Config } from 'app/interfaces/s3.interface';
import { User } from 'app/interfaces/user.interface';
import { IxCheckboxHarness } from 'app/modules/forms/ix-forms/components/ix-checkbox/ix-checkbox.harness';
import { IxListHarness } from 'app/modules/forms/ix-forms/components/ix-list/ix-list.harness';
import { IxSelectHarness } from 'app/modules/forms/ix-forms/components/ix-select/ix-select.harness';
import { FormErrorHandlerService } from 'app/modules/forms/ix-forms/services/form-error-handler.service';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceS3Component } from 'app/pages/services/components/service-s3/service-s3.component';
import { ApiCallError } from 'app/services/errors/error.classes';
import { FilesystemService } from 'app/services/filesystem.service';
import { SystemGeneralService } from 'app/services/system-general.service';
import { selectLicense } from 'app/store/system-info/system-info.selectors';

describe('ServiceS3Component', () => {
  let spectator: Spectator<ServiceS3Component>;
  let loader: HarnessLoader;
  let form: IxFormHarness;

  const config = {
    id: 1,
    require_tls: false,
    tls_min_version: S3TlsVersion.Tls13,
    listeners: [{ address: '192.168.1.10', port: 9000, tls: false }],
    servers: 2,
    certificate: 5,
    region: 'us-east-1',
    log_level: S3LogLevel.Notice,
    default_audit: [],
    default_audit_overflow: S3AuditOverflow.Drop,
    managed_root_dataset: 'tank/s3',
    global_grants: [
      {
        principal_type: S3PrincipalType.User, xid: 1000, name: 'alice', access: S3Access.Deny,
      },
    ],
  } as S3Config;

  const getListenerTlsCheckboxes = (): Promise<IxCheckboxHarness[]> => loader.getAllHarnesses(
    IxCheckboxHarness.with({ label: 'TLS' }),
  );
  const addListener = async (values: Record<string, unknown>): Promise<void> => {
    const listeners = await loader.getHarness(IxListHarness.with({ label: 'Listen Addresses' }));
    await listeners.pressAddButton();
    await (await listeners.getLastListItem()).fillForm(values);
  };
  const save = async (): Promise<void> => {
    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
    await saveButton.click();
  };

  const createComponent = createComponentFactory({
    component: ServiceS3Component,
    imports: [ReactiveFormsModule],
    providers: [
      mockAuth(),
      mockApi([
        mockCall('s3.config', config),
        mockCall('s3.update', config),
        mockCall('s3.bindip_choices', { '0.0.0.0': '0.0.0.0', '192.168.1.10': '192.168.1.10' }),
        mockCall('sharing.s3.audit_choices', { GetObject: 'GetObject' }),
        mockCall('user.query', [{ username: 'alice', uid: 1000 }] as User[]),
        mockCall('group.query', []),
      ]),
      mockProvider(SystemGeneralService, {
        getCertificates: () => of([{ id: 5, name: 's3-cert' }] as Certificate[]),
      }),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: () => () => of([]),
      }),
      // The real one: the global test setup mocks it, and the certificate error is shown through it.
      FormErrorHandlerService,
      mockProvider(MatDialog),
      mockProvider(SlideInRef, {
        close: jest.fn(),
        requireConfirmationWhen: jest.fn(),
      }),
      mockProvider(SnackbarService),
      mockEntitlements(),
      provideMockStore({
        selectors: [{ selector: selectLicense, value: null }],
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    form = await loader.getHarness(IxFormHarness);
  });

  it('loads current config into the form', async () => {
    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.config');

    const values = await form.getValues();
    expect(values).toMatchObject({
      'Require TLS': false,
      'Minimum TLS Version': 'TLS 1.3',
      Address: '192.168.1.10',
      Port: '9000',
      TLS: false,
      Certificate: 's3-cert',
      Servers: '2',
      Region: 'us-east-1',
      'Log Level': 'Notice',
      'Managed Root Dataset': '/mnt/tank/s3',
    });

    const grants = await loader.getHarness(IxListHarness.with({ label: 'Global Grants' }));
    expect(await grants.getFormValues()).toEqual([{
      Principal: 'User',
      User: 'alice',
      Access: 'Deny',
    }]);
  });

  it('saves updated config', async () => {
    await form.fillForm({
      'Require TLS': true,
      'Minimum TLS Version': 'TLS 1.2',
      Servers: 4,
      Region: '',
      'Log Level': 'Info',
      'Managed Root Dataset': '/mnt/tank/buckets',
    });

    await addListener({ Address: '0.0.0.0', Port: 9001 });
    await save();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.update', [{
      require_tls: true,
      tls_min_version: S3TlsVersion.Tls12,
      listeners: [
        { address: '192.168.1.10', port: 9000, tls: true },
        { address: '0.0.0.0', port: 9001, tls: true },
      ],
      certificate: 5,
      servers: 4,
      region: '',
      log_level: S3LogLevel.Info,
      managed_root_dataset: 'tank/buckets',
      global_grants: [{ principal_type: S3PrincipalType.User, xid: 1000, access: S3Access.Deny }],
      default_audit: [],
      default_audit_overflow: S3AuditOverflow.Drop,
    }]);
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Service configuration saved');
    expect(spectator.inject(SlideInRef).close).toHaveBeenCalledWith({ response: true });
  });

  describe('listener TLS', () => {
    it('adds a listener with TLS on, as middleware defaults it', async () => {
      await addListener({ Address: '0.0.0.0', Port: 9001 });

      const [, added] = await getListenerTlsCheckboxes();
      expect(await added.getValue()).toBe(true);
      expect(await added.isDisabled()).toBe(false);
    });

    it('saves plaintext and TLS listeners side by side while TLS is not required', async () => {
      await addListener({ Address: '0.0.0.0', Port: 9001 });
      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
        require_tls: false,
        listeners: [
          { address: '192.168.1.10', port: 9000, tls: false },
          { address: '0.0.0.0', port: 9001, tls: true },
        ],
      })]);
    });

    it('turns TLS on for every listener and locks it while TLS is required', async () => {
      await addListener({ Address: '0.0.0.0', Port: 9001, TLS: false });

      await form.fillForm({ 'Require TLS': true });
      await addListener({ Address: '0.0.0.0', Port: 9002 });

      const checkboxes = await getListenerTlsCheckboxes();
      expect(checkboxes).toHaveLength(3);
      for (const checkbox of checkboxes) {
        expect(await checkbox.getValue()).toBe(true);
        expect(await checkbox.isDisabled()).toBe(true);
      }

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
        require_tls: true,
        listeners: [
          { address: '192.168.1.10', port: 9000, tls: true },
          { address: '0.0.0.0', port: 9001, tls: true },
          { address: '0.0.0.0', port: 9002, tls: true },
        ],
      })]);
    });

    it('unlocks the listeners\' TLS when the requirement is lifted, leaving it on', async () => {
      await form.fillForm({ 'Require TLS': true });
      await form.fillForm({ 'Require TLS': false });

      const [stored] = await getListenerTlsCheckboxes();
      expect(await stored.getValue()).toBe(true);
      expect(await stored.isDisabled()).toBe(false);
    });

    it('shows middleware\'s certificate error under the Certificate field', async () => {
      jest.spyOn(spectator.inject(ApiService), 'call').mockReturnValue(throwError(() => new ApiCallError({
        code: JsonRpcErrorCode.CallError,
        message: 'Validation error',
        data: {
          error: 22,
          errname: ApiErrorName.Validation,
          reason: '',
          trace: null,
          extra: [['s3_update.certificate', 'A listener served over TLS needs a certificate.', 22]],
        } as unknown as ApiErrorDetails,
      })));

      await save();

      const certificate = await loader.getHarness(IxSelectHarness.with({ label: 'Certificate' }));
      expect(await certificate.getErrorText()).toBe('A listener served over TLS needs a certificate.');
    });
  });

  it('saves a global grant that lists its own actions', async () => {
    const grants = await loader.getHarness(IxListHarness.with({ label: 'Global Grants' }));
    const grant = await grants.getLastListItem();
    await grant.fillForm({ Access: 'Custom' });
    await grant.fillForm({ Actions: ['GetObject', 'PutObjectRetention'] });

    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
      global_grants: [{
        principal_type: S3PrincipalType.User,
        xid: 1000,
        access: [S3GrantAction.GetObject, S3GrantAction.PutObjectRetention],
      }],
    })]);
  });

  it('sends an empty managed root dataset when the field is cleared', async () => {
    await form.fillForm({ 'Managed Root Dataset': '' });

    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
    await saveButton.click();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
      managed_root_dataset: '',
    })]);
  });

  it('rejects the /mnt root as the managed root dataset', async () => {
    await form.fillForm({ 'Managed Root Dataset': '/mnt' });

    expect(spectator.component.form.controls.managed_root_dataset.errors).toMatchObject({
      customValidator: { message: 'Select a pool or dataset. The /mnt directory itself is not a dataset.' },
    });
    const saveButton = await loader.getHarness(MatButtonHarness.with({ text: 'Save' }));
    expect(await saveButton.isDisabled()).toBe(true);
  });
});
