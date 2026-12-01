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
import { of } from 'rxjs';
import { mockApi, mockCall, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { EntitlementFeature } from 'app/enums/entitlement-feature.enum';
import {
  S3Access, S3AuditOverflow, S3GrantAction, S3LogLevel, S3PrincipalType,
} from 'app/enums/s3.enum';
import { Certificate } from 'app/interfaces/certificate.interface';
import { S3Config } from 'app/interfaces/s3.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { ServiceS3Component } from 'app/pages/services/components/service-s3/service-s3.component';
import { DatasetService } from 'app/services/dataset/dataset.service';
import { EntitlementsService } from 'app/services/entitlements.service';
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
    await (await getField('Servers')).setValue('4');
    await (await getField('Region')).setValue('eu-west-1');
    await (await getField('Log Level')).setValue('Info');
    await (await getField('Managed Root Dataset')).setValue('tank/buckets');

    const listeners = await loader.getHarness(TnFormListHarness.with({ label: 'Listen Addresses' }));
    await listeners.add();
    const [, newAddress] = await getAllFields('Address');
    await newAddress.setValue('0.0.0.0');
    const [, newPort] = await getAllFields('Port');
    await newPort.setValue('9001');

    const closed = jest.fn();
    spectator.component.closed.subscribe(closed);
    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('s3.update', [{
      listeners: [
        { address: '192.168.1.10', port: 9000, tls: true },
        { address: '0.0.0.0', port: 9001, tls: false },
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
