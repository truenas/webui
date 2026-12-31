import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { createRoutingFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { provideMockStore } from '@ngrx/store/testing';
import { TnSelectHarness, TnTooltipHarness } from '@truenas/ui-components';
import { catchError, EMPTY, Observable, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { NfsProtocol } from 'app/enums/nfs-protocol.enum';
import { RdmaProtocolName } from 'app/enums/service-name.enum';
import { NfsConfig } from 'app/interfaces/nfs-config.interface';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { ApiService } from 'app/modules/websocket/api.service';
import { ServiceNfsComponent } from 'app/pages/services/components/service-nfs/service-nfs.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

describe('ServiceNfsComponent', () => {
  let spectator: Spectator<ServiceNfsComponent>;
  let loader: HarnessLoader;
  let api: ApiService;

  const getField = (label: string): Promise<TnFormControlHarness> => loader.getHarness(
    TnFormControlHarness.with({ label }),
  );

  // Varied per scenario by a nested `beforeAll`, which runs before the outer `beforeEach`
  // that builds the component. `createRoutingFactory` cannot re-create inside a test.
  let rdmaCapableProtocols: RdmaProtocolName[] = [RdmaProtocolName.Nfs];

  const nfsConfig = {
    allow_nonroot: false,
    servers: 3,
    bindip: ['192.168.1.117', '192.168.1.118'],
    protocols: [NfsProtocol.V3, NfsProtocol.V4],
    v4_krb: true,
    v4_domain: 'nfs-domain.com',
    mountd_port: 123,
    rpcstatd_port: 124,
    rpclockd_port: 124,
    userd_manage_gids: false,
    rdma: false,
  } as NfsConfig;

  const createComponent = createRoutingFactory({
    component: ServiceNfsComponent,
    providers: [
      mockAuth(),
      mockApi([
        mockCall('nfs.config', nfsConfig),
        mockCall('nfs.bindip_choices', {
          '192.168.1.117': '192.168.1.117',
          '192.168.1.118': '192.168.1.118',
          '192.168.1.119': '192.168.1.119',
        }),
        mockCall('nfs.update', {} as NfsConfig),
        mockCall('rdma.capable_protocols', () => rdmaCapableProtocols),
      ]),
      provideMockStore(),
      ...ixFormTestingProviders(),
      mockAuth(),
      // `mockAuth()` stubs `withErrorHandler` as a pass-through, which would let an erroring
      // enrichment call leak as an unhandled RxJS error. Restore the real shape: report, swallow.
      mockProvider(ErrorHandlerService, {
        showErrorModal: jest.fn(() => of(true)),
        withErrorHandler: <T>() => (source$: Observable<T>) => source$.pipe(catchError(() => EMPTY)),
      }),
    ],
  });

  beforeEach(async () => {
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
    api = spectator.inject(ApiService);
    await spectator.fixture.whenStable();
  });

  it('blocks Save when the initial config load fails', async () => {
    expect(spectator.component.canSubmit()).toBe(true);

    const showErrorModal = jest.spyOn(spectator.inject(ErrorHandlerService), 'showErrorModal')
      .mockReturnValue(of(true));
    // Only `nfs.config` gates the form; the RDMA / directory-services enrichments fail soft (see
    // the test below).
    spectator.inject(MockApiService).mockCallError('nfs.config');

    // A fresh instance rather than a second `ngOnInit()` on the one from `beforeEach`:
    // re-initialising an already-initialised form re-runs the config load,
    // so the assertion would hinge on double-init being harmless.
    const failed = TestBed.createComponent(ServiceNfsComponent);
    failed.detectChanges();
    await failed.whenStable();

    expect(showErrorModal).toHaveBeenCalled();
    // `hasLoadFailed` is what the panel reads (for its banner) and what `<ix-form>`'s
    // extraDisabled is bound to; that binding blocking Save is covered in the ix-form spec.
    expect(failed.componentInstance.hasLoadFailed()).toBe(true);
    expect(failed.componentInstance.canSubmit()).toBe(false);
  });

  it('keeps the form usable when only an enrichment call fails', async () => {
    // `rdma.capable_protocols` only decides whether RDMA can be turned on. Failing it must not
    // block Save over a form that holds the real configuration `nfs.config` returned.
    spectator.inject(MockApiService).mockCallError('rdma.capable_protocols');

    const loaded = TestBed.createComponent(ServiceNfsComponent);
    loaded.detectChanges();
    await loaded.whenStable();

    expect(api.call).toHaveBeenCalledWith('rdma.capable_protocols');
    expect(loaded.componentInstance.hasLoadFailed()).toBe(false);
    expect(loaded.componentInstance.canSubmit()).toBe(true);
  });

  it('keeps rendering when the bind IP choices fail to load', async () => {
    // The choices reach the template through a `toSignal`, which latches an error and re-throws it
    // on every read — so a failure that isn't caught takes down the whole form render rather than
    // emptying one select. The addresses the config binds to still come from `nfs.config`.
    spectator.inject(MockApiService).mockCallError('nfs.bindip_choices');

    const loaded = TestBed.createComponent(ServiceNfsComponent);
    loaded.detectChanges();
    await loaded.whenStable();

    expect(loaded.componentInstance.hasLoadFailed()).toBe(false);
    expect(loaded.componentInstance.canSubmit()).toBe(true);

    const bindIp = await TestbedHarnessEnvironment.loader(loaded)
      .getHarness(TnFormControlHarness.with({ label: 'Bind IP Addresses' }));
    expect(await bindIp.getValue()).toBe('192.168.1.117, 192.168.1.118');
  });

  // The Bind IP option list needs the addresses the config already selects; it takes them from this
  // load rather than issuing a second `nfs.config` of its own.
  it('reads nfs.config once', () => {
    const calls = (api.call as unknown as jest.Mock).mock.calls as [string][];

    expect(calls.filter(([method]) => method === 'nfs.config')).toHaveLength(1);
  });

  it('shows current settings for NFS service when form is opened', async () => {
    expect(api.call).toHaveBeenCalledWith('nfs.config');

    expect(await (await getField('Bind IP Addresses')).getValue()).toBe('192.168.1.117, 192.168.1.118');
    expect(await (await getField('Calculate number of threads dynamically')).getValue()).toBe(false);
    expect(await (await getField('Specify number of threads manually')).getValue()).toBe('3');
    expect(await (await getField('Enabled Protocols')).getValue()).toBe('NFSv3, NFSv4');
    expect(await (await getField('NFSv4 DNS Domain')).getValue()).toBe('nfs-domain.com');
    expect(await (await getField('Require Kerberos for NFSv4')).getValue()).toBe(true);
    expect(await (await getField('mountd(8) bind port')).getValue()).toBe('123');
    expect(await (await getField('rpc.statd(8) bind port')).getValue()).toBe('124');
    expect(await (await getField('rpc.lockd(8) bind port')).getValue()).toBe('124');
    expect(await (await getField('Allow non-root mount')).getValue()).toBe(false);
    expect(await (await getField('Manage Groups Server-side')).getValue()).toBe(false);
  });

  it('sends an update payload to websocket when form is saved', async () => {
    await (await getField('Bind IP Addresses')).setValue('192.168.1.117');
    await (await getField('Bind IP Addresses')).setValue('192.168.1.118');
    await (await getField('Bind IP Addresses')).setValue('192.168.1.119');
    await (await getField('Calculate number of threads dynamically')).setValue(true);
    await (await getField('Enabled Protocols')).setValue('NFSv3');
    await (await getField('NFSv4 DNS Domain')).setValue('new-nfs-domain.com');
    await (await getField('Allow non-root mount')).setValue(true);
    await (await getField('Manage Groups Server-side')).setValue(true);
    await (await getField('mountd(8) bind port')).setValue('554');
    await (await getField('rpc.statd(8) bind port')).setValue('562');
    await (await getField('rpc.lockd(8) bind port')).setValue('510');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('nfs.update', [{
      allow_nonroot: true,
      bindip: ['192.168.1.119'],
      protocols: [NfsProtocol.V4],
      v4_domain: 'new-nfs-domain.com',
      v4_krb: true,
      mountd_port: 554,
      rpclockd_port: 510,
      rpcstatd_port: 562,
      servers: null,
      userd_manage_gids: true,
      rdma: false,
    }]);
  });

  // Keyed on the protocol, not the `NFSv3` label, which the library would kebab-case to `nf-sv3`.
  it('gives the protocol options test ids built from the protocol', async () => {
    // Found by what it shows: the loaded config enables both protocols.
    await (await loader.getHarness(TnSelectHarness.with({ displayText: 'NFSv3, NFSv4' }))).open();

    const options = Array.from(document.querySelectorAll('[role="option"]'));
    const nfsv3 = options.find((option) => option.textContent?.trim() === 'NFSv3');
    const nfsv4 = options.find((option) => option.textContent?.trim() === 'NFSv4');

    expect(nfsv3).toHaveAttribute('data-test', 'option-protocols-nfsv3');
    expect(nfsv4).toHaveAttribute('data-test', 'option-protocols-nfsv4');
  });

  it('disables NFSv4 specific fields when NFSv4 is not enabled', async () => {
    await (await getField('Enabled Protocols')).setValue('NFSv4');

    expect(await (await getField('NFSv4 DNS Domain')).isDisabled()).toBe(true);
    expect(await (await getField('Require Kerberos for NFSv4')).isDisabled()).toBe(true);
  });

  it('blanks the NFSv4 domain when NFSv4 is turned off', async () => {
    await (await getField('Enabled Protocols')).setValue('NFSv4');

    spectator.component.submit();
    await spectator.fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('nfs.update', [expect.objectContaining({
      protocols: [NfsProtocol.V3],
      v4_domain: '',
      v4_krb: true,
    })]);
  });

  it('keeps the NFSv4 domain of a config that was loaded with NFSv4 off', async () => {
    spectator.inject(MockApiService).mockCall('nfs.config', { ...nfsConfig, protocols: [NfsProtocol.V3] });

    // A fresh instance, so the form loads this config instead of the one from `beforeEach`.
    const fixture = TestBed.createComponent(ServiceNfsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    const freshLoader = TestbedHarnessEnvironment.loader(fixture);
    await (await freshLoader.getHarness(TnFormControlHarness.with({ label: 'Allow non-root mount' }))).setValue(true);

    fixture.componentInstance.submit();
    await fixture.whenStable();

    expect(api.call).toHaveBeenCalledWith('nfs.update', [expect.objectContaining({
      allow_nonroot: true,
      protocols: [NfsProtocol.V3],
      v4_domain: 'nfs-domain.com',
    })]);
  });

  it('enables the RDMA field when NFS is an RDMA capable protocol', async () => {
    expect(await (await getField('Enable NFS over RDMA')).isDisabled()).toBe(false);
  });

  describe('when NFS is not an RDMA capable protocol', () => {
    // An empty list is how both "no capable NIC" and "not entitled" reach the UI:
    // `rdma.capable_protocols` already accounts for the RDMA entitlement.
    beforeAll(() => {
      rdmaCapableProtocols = [];
    });

    afterAll(() => {
      rdmaCapableProtocols = [RdmaProtocolName.Nfs];
    });

    it('disables the RDMA field', async () => {
      expect(await (await getField('Enable NFS over RDMA')).isDisabled()).toBe(true);
    });

    it('explains on hover that the RDMA field needs a license with RDMA and RDMA hardware', async () => {
      const gate = spectator.query('ix-licensed-feature')!;
      expect(gate.querySelector('tn-icon[name="key-variant"]')).toExist();
      // tn-tooltip opens on a setTimeout (showDelay, 0 by default), which whenStable() does not wait for.
      jest.useFakeTimers();
      spectator.dispatchMouseEvent(gate.querySelector('.control')!, 'mouseenter');
      jest.runOnlyPendingTimers();
      jest.useRealTimers();

      const tooltip = await TestbedHarnessEnvironment.documentRootLoader(spectator.fixture)
        .getHarness(TnTooltipHarness);
      expect(await tooltip.getText()).toContain('Requires a license that includes RDMA');
    });
  });
});
