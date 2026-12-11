import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest'; // cspell:ignore ngneat
import { TranslateService } from '@ngx-translate/core';
import { TnFormFieldHarness, TnInputHarness, TnSelectHarness } from '@truenas/ui-components';
import { of } from 'rxjs';
import { provideTnFormFieldErrors } from 'app/core/providers/tn-form-field-errors.provider';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { IscsiAuthMethod } from 'app/enums/iscsi.enum';
import { IscsiAuthAccess } from 'app/interfaces/iscsi.interface';
import { FormSubmitEvent } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxFormRendererComponent } from 'app/modules/forms/ix-forms/components/ix-form-renderer/ix-form-renderer.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AuthorizedAccessFormValues,
  getAuthorizedAccessFormConfig,
} from 'app/pages/sharing/iscsi/authorized-access/authorized-access-form/authorized-access.form-config';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';

describe('getAuthorizedAccessFormConfig', () => {
  const mutualValues = {
    tag: 113,
    user: 'new-user',
    secret: '123456789012',
    secret_confirm: '123456789012',
    peeruser: 'new-peer',
    peersecret: 'peer123456789012',
    peersecret_confirm: 'peer123456789012',
    discovery_auth: IscsiAuthMethod.ChapMutual,
  } as AuthorizedAccessFormValues;

  const noneValues = {
    ...mutualValues,
    peeruser: 'new-peer',
    peersecret: 'peer123456789012',
    discovery_auth: IscsiAuthMethod.None,
  } as AuthorizedAccessFormValues;

  const api = { call: jest.fn((): undefined => undefined) } as unknown as ApiService;
  const translate = { instant: (key: string) => key } as TranslateService;

  beforeEach(() => jest.clearAllMocks());

  it('builds a create request with peer credentials for Mutual CHAP', () => {
    const definition = getAuthorizedAccessFormConfig(api, translate, undefined);
    definition.submit({
      isEdit: false, allValues: mutualValues, changedValues: mutualValues,
    } as FormSubmitEvent<AuthorizedAccessFormValues>);

    expect(api.call).toHaveBeenCalledWith('iscsi.auth.create', [{
      tag: 113,
      user: 'new-user',
      secret: '123456789012',
      peeruser: 'new-peer',
      peersecret: 'peer123456789012',
      discovery_auth: IscsiAuthMethod.ChapMutual,
    }]);
  });

  it('keeps peer credentials in the create request when discovery auth is not Mutual CHAP', () => {
    const definition = getAuthorizedAccessFormConfig(api, translate, undefined);
    definition.submit({
      isEdit: false, allValues: noneValues, changedValues: noneValues,
    } as FormSubmitEvent<AuthorizedAccessFormValues>);

    expect(api.call).toHaveBeenCalledWith('iscsi.auth.create', [{
      tag: 113,
      user: 'new-user',
      secret: '123456789012',
      peeruser: 'new-peer',
      peersecret: 'peer123456789012',
      discovery_auth: IscsiAuthMethod.None,
    }]);
  });

  it('builds an update request scoped to the edited access id', () => {
    const definition = getAuthorizedAccessFormConfig(api, translate, { id: 123 } as IscsiAuthAccess);
    definition.submit({
      isEdit: true, allValues: mutualValues, changedValues: mutualValues,
    } as FormSubmitEvent<AuthorizedAccessFormValues>);

    expect(api.call).toHaveBeenCalledWith('iscsi.auth.update', [123, {
      tag: 113,
      user: 'new-user',
      secret: '123456789012',
      peeruser: 'new-peer',
      peersecret: 'peer123456789012',
      discovery_auth: IscsiAuthMethod.ChapMutual,
    }]);
  });
});

describe('Authorized Access form — peer credentials', () => {
  let spectator: Spectator<IxFormRendererComponent<AuthorizedAccessFormValues>>;
  let loader: HarnessLoader;
  const api = { call: jest.fn(() => of({})) } as unknown as ApiService;
  const translate = { instant: (key: string) => key } as TranslateService;

  const createComponent = createComponentFactory({
    component: IxFormRendererComponent<AuthorizedAccessFormValues>,
    imports: [ReactiveFormsModule],
    providers: [
      ...ixFormTestingProviders(),
      provideTnFormFieldErrors(),
      mockProvider(ErrorHandlerService),
      mockAuth(),
    ],
  });

  const setUp = (editingAccess?: IscsiAuthAccess, editData?: Partial<AuthorizedAccessFormValues>): void => {
    const definition = getAuthorizedAccessFormConfig(api, translate, editingAccess);
    spectator = createComponent({ props: { definition, editData } });
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  };

  const setInput = async (name: string, value: string): Promise<void> => {
    await (await loader.getHarness(TnInputHarness.with({ name }))).setValue(value);
  };

  const fillUser = async (): Promise<void> => {
    await setInput('tag', '1');
    await setInput('user', 'user');
    await setInput('secret', '123456789012');
    await setInput('secret_confirm', '123456789012');
  };

  const fillPeer = async (): Promise<void> => {
    await setInput('peeruser', 'peer');
    await setInput('peersecret', 'peer12345678');
    await setInput('peersecret_confirm', 'peer12345678');
  };

  const selectDiscoveryAuth = async (label: string): Promise<void> => {
    await (await loader.getHarness(TnSelectHarness)).selectOption(label);
  };

  const isFieldRequired = async (label: string): Promise<boolean> => {
    return (await loader.getHarness(TnFormFieldHarness.with({ label }))).isRequired();
  };

  beforeEach(() => jest.clearAllMocks());

  describe.each(['NONE', 'CHAP'])('with Discovery Authentication %s', (authLabel) => {
    beforeEach(async () => {
      setUp();
      await selectDiscoveryAuth(authLabel);
    });

    it('shows the peer fields as optional', async () => {
      expect(await isFieldRequired('Peer User')).toBe(false);
      expect(await isFieldRequired('Peer Secret')).toBe(false);
      expect(await isFieldRequired('Peer Secret (Confirm)')).toBe(false);
    });

    it('saves without peer credentials', async () => {
      await fillUser();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('saves with peer credentials', async () => {
      await fillUser();
      await fillPeer();
      spectator.component.submit();

      expect(api.call).toHaveBeenCalledWith('iscsi.auth.create', [
        expect.objectContaining({ peeruser: 'peer', peersecret: 'peer12345678' }),
      ]);
    });

    it('still checks the peer secret confirmation and length', async () => {
      await fillUser();
      await setInput('peeruser', 'peer');
      await setInput('peersecret', 'short');
      await setInput('peersecret_confirm', 'short');

      expect(spectator.component.canSubmit()).toBe(false);

      await setInput('peersecret', 'peer12345678');
      await setInput('peersecret_confirm', 'peer87654321');

      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('requires a peer secret once a peer user is entered, as middleware does', async () => {
      await fillUser();
      await setInput('peeruser', 'peer');

      expect(await isFieldRequired('Peer Secret')).toBe(true);
      expect(spectator.component.canSubmit()).toBe(false);
    });
  });

  describe('with Discovery Authentication Mutual CHAP', () => {
    beforeEach(async () => {
      setUp();
      await selectDiscoveryAuth('Mutual CHAP');
    });

    it('shows the peer fields as required', async () => {
      expect(await isFieldRequired('Peer User')).toBe(true);
      expect(await isFieldRequired('Peer Secret')).toBe(true);
      expect(await isFieldRequired('Peer Secret (Confirm)')).toBe(true);
    });

    it('blocks Save until the peer credentials are entered', async () => {
      await fillUser();

      expect(spectator.component.canSubmit()).toBe(false);

      await fillPeer();

      expect(spectator.component.canSubmit()).toBe(true);
    });

    it('makes the peer fields optional again when switched back to NONE', async () => {
      await fillUser();
      await selectDiscoveryAuth('NONE');

      expect(await isFieldRequired('Peer User')).toBe(false);
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  it('shows and keeps an existing peer user when Discovery Authentication is not Mutual CHAP', async () => {
    const access = {
      id: 5,
      tag: 1,
      user: 'user',
      secret: '123456789012',
      peeruser: 'peer',
      peersecret: 'peer12345678',
      discovery_auth: IscsiAuthMethod.Chap,
    } as IscsiAuthAccess;
    setUp(access, { ...access, secret_confirm: access.secret, peersecret_confirm: access.peersecret });

    expect(await (await loader.getHarness(TnInputHarness.with({ name: 'peeruser' }))).getValue()).toBe('peer');

    spectator.component.submit();

    expect(api.call).toHaveBeenCalledWith('iscsi.auth.update', [5, {
      tag: 1,
      user: 'user',
      secret: '123456789012',
      peeruser: 'peer',
      peersecret: 'peer12345678',
      discovery_auth: IscsiAuthMethod.Chap,
    }]);
  });
});
