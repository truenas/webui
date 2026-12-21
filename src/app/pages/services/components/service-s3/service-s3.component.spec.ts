import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { computed, signal } from '@angular/core';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import {
  TnAutocompleteHarness,
  TnCheckboxHarness,
  TnDialog,
  TnFormListHarness,
  TnFilePickerComponent,
} from '@truenas/ui-components';
import { of, throwError } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { ApiErrorName, JsonRpcErrorCode } from 'app/enums/api.enum';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import {
  S3Access, S3AuditOverflow, S3GrantAction, S3LogLevel, S3PrincipalType, S3TlsVersion,
} from 'app/enums/s3.enum';
import { ApiErrorDetails } from 'app/interfaces/api-error.interface';
import { Certificate } from 'app/interfaces/certificate.interface';
import { S3Config } from 'app/interfaces/s3.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceS3Component } from 'app/pages/services/components/service-s3/service-s3.component';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
import { ApiCallError } from 'app/services/errors/error.classes';
import { SystemGeneralService } from 'app/services/system-general.service';

describe('ServiceS3Component', () => {
  /**
   * Features the entitlement mock denies. A signal, as the real service returns
   * one, so a test can revoke a key on a live component the way middleware
   * would and let change detection carry it to the template.
   */
  const deniedFeatures = signal<EntitlementFeature[]>([]);

  let spectator: Spectator<ServiceS3Component>;
  let loader: HarnessLoader;
  let api: ApiService;

  const config = {
    id: 1,
    require_tls: false,
    tls_min_version: S3TlsVersion.Tls13,
    listeners: [{ address: '192.168.1.10', port: 9000, tls: true }],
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

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );
  const getAllFields = (label: string): Promise<TnFormControlHarness[]> => loader.getAllHarnesses(
    TnFormControlHarness.with({ label }),
  );
  const getCheckbox = (label: string): Promise<TnCheckboxHarness> => loader.getHarness(
    TnCheckboxHarness.with({ label }),
  );
  const getListenerTlsCheckboxes = (): Promise<TnCheckboxHarness[]> => loader.getAllHarnesses(
    TnCheckboxHarness.with({ label: 'TLS' }),
  );
  const addListener = async (address: string, port: string): Promise<void> => {
    const listeners = await loader.getHarness(TnFormListHarness.with({ label: 'Listen Addresses' }));
    await listeners.add();
    await (await getAllFields('Address')).at(-1)!.setValue(address);
    await (await getAllFields('Port')).at(-1)!.setValue(port);
  };
  const submit = async (): Promise<void> => {
    spectator.component.submit();
    await spectator.fixture.whenStable();
  };

  const createComponent = createRoutingFactory({
    component: ServiceS3Component,
    providers: [
      mockAuth(),
      mockProvider(EntitlementsService, {
        entitled: (feature: EntitlementFeature) => computed(() => !deniedFeatures().includes(feature)),
        entitledStrictly: (feature: EntitlementFeature) => computed(() => !deniedFeatures().includes(feature)),
      }),
      mockApi([
        mockCall('s3.config', config),
        mockCall('s3.update', config),
        mockCall('s3.bindip_choices', { '0.0.0.0': '0.0.0.0', '192.168.1.10': '192.168.1.10' }),
        mockCall('sharing.s3.audit_choices', { GetObject: 'GetObject' }),
        mockQuery('user.query', [{ username: 'alice', uid: 1000 }] as WebUiQueryEntity<'user.query'>[]),
        mockQuery('group.query', []),
      ]),
      mockProvider(SystemGeneralService, {
        getCertificates: () => of([{ id: 5, name: 's3-cert' }] as Certificate[]),
      }),
      mockProvider(DatasetService, {
        getDatasetNodeProvider: () => () => of([]),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({ closed: of(true) })),
      }),
      ...ixFormTestingProviders(),
    ],
  });

  beforeEach(async () => {
    deniedFeatures.set([]);
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    await spectator.fixture.whenStable();
  });

  it('loads current config into the form', async () => {
    expect(api.call).toHaveBeenCalledWith('s3.config');

    expect(await (await getCheckbox('Require TLS')).isChecked()).toBe(false);
    expect(await (await getField('Minimum TLS Version')).getValue()).toBe('TLS 1.3');
    expect(await (await getField('Address')).getValue()).toBe('192.168.1.10');
    expect(await (await getField('Port')).getValue()).toBe('9000');
    expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'TLS' }))).isChecked()).toBe(true);
    expect(await (await getField('Certificate')).getValue()).toBe('s3-cert');
    expect(await (await getField('Servers')).getValue()).toBe('2');
    expect(await (await getField('Region')).getValue()).toBe('us-east-1');
    expect(await (await getField('Log Level')).getValue()).toBe('Notice');
    expect(await (await getField('Managed Root Dataset')).getValue()).toBe('tank/s3');

    expect(await (await getField('Principal')).getValue()).toBe('User');
    const principal = await loader.getHarness(TnAutocompleteHarness);
    expect(await principal.getInputValue()).toBe('alice');
    expect(await (await getField('Access')).getValue()).toBe('Deny');
  });

  it('saves updated config', async () => {
    await (await getCheckbox('Require TLS')).check();
    await (await getField('Minimum TLS Version')).setValue('TLS 1.2');
    await (await getField('Servers')).setValue('4');
    await (await getField('Region')).setValue('eu-west-1');
    await (await getField('Log Level')).setValue('Info');
    await (await getField('Managed Root Dataset')).setValue('tank/buckets');
    await addListener('0.0.0.0', '9001');

    const closed = jest.fn();
    spectator.component.closed.subscribe(closed);
    await submit();

    expect(api.call).toHaveBeenCalledWith('s3.update', [{
      require_tls: true,
      tls_min_version: S3TlsVersion.Tls12,
      listeners: [
        { address: '192.168.1.10', port: 9000, tls: true },
        { address: '0.0.0.0', port: 9001, tls: true },
      ],
      certificate: 5,
      servers: 4,
      region: 'eu-west-1',
      log_level: S3LogLevel.Info,
      managed_root_dataset: 'tank/buckets',
      global_grants: [{ principal_type: S3PrincipalType.User, xid: 1000, access: S3Access.Deny }],
      default_audit: [],
      default_audit_overflow: S3AuditOverflow.Drop,
    }]);
    expect(closed).toHaveBeenCalledWith(true);
  });

  describe('listener TLS', () => {
    it('adds a listener with TLS on, as middleware defaults it', async () => {
      await addListener('0.0.0.0', '9001');

      const [, added] = await getListenerTlsCheckboxes();
      expect(await added.isChecked()).toBe(true);
      expect(await added.isDisabled()).toBe(false);
    });

    it('saves plaintext and TLS listeners side by side while TLS is not required', async () => {
      await addListener('0.0.0.0', '9001');
      const [, added] = await getListenerTlsCheckboxes();
      await added.uncheck();

      await submit();

      expect(api.call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
        require_tls: false,
        listeners: [
          { address: '192.168.1.10', port: 9000, tls: true },
          { address: '0.0.0.0', port: 9001, tls: false },
        ],
      })]);
    });

    it('turns TLS on for every listener and locks it while TLS is required', async () => {
      const [stored] = await getListenerTlsCheckboxes();
      await stored.uncheck();
      await addListener('0.0.0.0', '9001');
      const [, added] = await getListenerTlsCheckboxes();
      await added.uncheck();

      await (await getCheckbox('Require TLS')).check();

      for (const checkbox of await getListenerTlsCheckboxes()) {
        expect(await checkbox.isChecked()).toBe(true);
        expect(await checkbox.isDisabled()).toBe(true);
      }

      await submit();

      expect(api.call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
        require_tls: true,
        listeners: [
          { address: '192.168.1.10', port: 9000, tls: true },
          { address: '0.0.0.0', port: 9001, tls: true },
        ],
      })]);
    });

    it('unlocks the listeners\' TLS when the requirement is lifted, leaving it on', async () => {
      const requireTls = await getCheckbox('Require TLS');
      await requireTls.check();
      await requireTls.uncheck();

      const [stored] = await getListenerTlsCheckboxes();
      expect(await stored.isChecked()).toBe(true);
      expect(await stored.isDisabled()).toBe(false);
    });

    it('shows middleware\'s certificate error under the Certificate field', async () => {
      jest.spyOn(api, 'call').mockReturnValue(throwError(() => new ApiCallError({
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

      await submit();

      expect(await (await getField('Certificate')).getErrorMessage())
        .toBe('A listener served over TLS needs a certificate.');
    });
  });

  it('saves a global grant that lists its own actions', async () => {
    await (await getField('Access')).setValue('Custom');
    const actions = await getField('Actions');
    await actions.setValue('GetObject');
    await actions.setValue('PutObjectRetention');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
      global_grants: [{
        principal_type: S3PrincipalType.User,
        xid: 1000,
        access: [S3GrantAction.GetObject, S3GrantAction.PutObjectRetention],
      }],
    })]);
  });

  it('drops the principal when a global grant is switched to Everyone', async () => {
    await (await getField('Principal')).setValue('Everyone');

    expect(await loader.getHarnessOrNull(TnAutocompleteHarness)).toBeNull();

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('s3.update', [expect.objectContaining({
      global_grants: [{ principal_type: S3PrincipalType.Everyone, xid: null, access: S3Access.Deny }],
    })]);
  });

  it('does not save a global grant whose principal was cleared by a type change', async () => {
    const principalType = await getField('Principal');
    await principalType.setValue('Group');
    expect(spectator.component.canSubmit()).toBe(false);

    // Everyone needs no principal, so the same edited form can be saved again.
    await principalType.setValue('Everyone');
    expect(spectator.component.canSubmit()).toBe(true);
  });

  describe('premium features', () => {
    // By the section's own <legend> rather than by a data-test id — see the bucket form's spec.
    const auditBadge = (): HTMLElement | null => {
      const wrapper = spectator.queryAll('ix-premium-feature-wrapper').find((element) => {
        return element.querySelector('legend')?.textContent?.includes('Auditing');
      });
      return wrapper?.querySelector('ix-premium-badge') ?? null;
    };

    function getAuditModeSelect(): Promise<TnFormControlHarness | null> {
      return loader.getHarnessOrNull(TnFormControlHarness.with({ label: 'Default Audit' }));
    }

    it('leaves auditing untagged when the system is entitled', async () => {
      expect(auditBadge()).toBeNull();
      expect(await getAuditModeSelect()).not.toBeNull();
    });

    it('tags auditing without the S3_AUDIT key, and still shows it', async () => {
      // Revoked on the live component rather than rebuilt: the outer
      // `beforeEach` has already instantiated the TestBed, and overriding a
      // provider after that throws.
      deniedFeatures.set([EntitlementFeature.S3Audit]);
      spectator.detectChanges();

      expect(auditBadge()).not.toBeNull();
      expect(await getAuditModeSelect()).not.toBeNull();
    });

    it('sends no audit settings without the key, rather than the form\'s defaults', async () => {
      deniedFeatures.set([EntitlementFeature.S3Audit]);
      spectator.detectChanges();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      // Read off the actual call: middleware rejects audit settings it is not entitled to, and the
      // controls the user saw were inert, so nothing on screen was theirs to send.
      const updateCall = jest.mocked(spectator.inject(ApiService).call).mock.calls
        .find(([method]) => method === 's3.update');
      const payload = (updateCall?.[1] as [Record<string, unknown>])[0];

      expect(payload).not.toHaveProperty('default_audit');
      expect(payload).not.toHaveProperty('default_audit_overflow');
      expect(payload).toMatchObject({ region: 'us-east-1' });
    });
  });

  it('offers to create the managed root dataset from a dataset-name picker', () => {
    const picker = spectator.query(TnFilePickerComponent)!;
    expect(picker.createActions().map((action) => action.id)).toEqual(['create-dataset']);
    // The empty root keeps the picker in dataset-name space, so the path a created dataset comes
    // back with is stripped of /mnt before it lands in the control (see TreeNodeSource).
    expect(picker.source()).toMatchObject({ valueRoot: '/', usesRelativePaths: true });
  });
});
