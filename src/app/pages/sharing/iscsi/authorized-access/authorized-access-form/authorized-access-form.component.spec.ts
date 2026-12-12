import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ReactiveFormsModule } from '@angular/forms';
import { MatButtonHarness } from '@angular/material/button/testing';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { mockCall, mockApi } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { IscsiAuthAccess } from 'app/interfaces/iscsi.interface';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { IxInputHarness } from 'app/modules/forms/ix-forms/components/ix-input/ix-input.harness';
import { IxLabelHarness } from 'app/modules/forms/ix-forms/components/ix-label/ix-label.harness';
import { IxFormHarness } from 'app/modules/forms/ix-forms/testing/ix-form.harness';
import { SlideIn } from 'app/modules/slide-ins/slide-in';
import { SlideInRef } from 'app/modules/slide-ins/slide-in-ref';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  AuthorizedAccessFormComponent,
} from 'app/pages/sharing/iscsi/authorized-access/authorized-access-form/authorized-access-form.component';

describe('AuthorizedAccessFormComponent', () => {
  let spectator: Spectator<AuthorizedAccessFormComponent>;
  let loader: HarnessLoader;
  let form: IxFormHarness;

  const existingAuthorizedAccess = {
    id: 123,
    tag: 23,
    user: 'user',
    peeruser: 'peer',
    secret: '123456789012',
    peersecret: 'peer123456789012',
    discovery_auth: 'CHAP_MUTUAL',
  } as IscsiAuthAccess;

  const slideInRef: SlideInRef<IscsiAuthAccess | undefined, unknown> = {
    close: jest.fn(),
    requireConfirmationWhen: jest.fn(),
    getData: jest.fn((): undefined => undefined),
  };

  const createComponent = createComponentFactory({
    component: AuthorizedAccessFormComponent,
    imports: [
      ReactiveFormsModule,
    ],
    providers: [
      mockAuth(),
      mockProvider(SlideIn),
      mockProvider(DialogService),
      mockApi([
        mockCall('iscsi.auth.create'),
        mockCall('iscsi.auth.update'),
      ]),
      mockProvider(SlideInRef, slideInRef),
    ],
  });

  const userValues = {
    'Group ID': '113',
    User: 'test-user',
    Secret: '123456789012',
    'Secret (Confirm)': '123456789012',
  };

  const peerValues = {
    'Peer User': 'peer-user',
    'Peer Secret': 'peer123456789012',
    'Peer Secret (Confirm)': 'peer123456789012',
  };

  const isFieldRequired = async (label: string): Promise<boolean> => {
    return (await loader.getHarness(IxLabelHarness.with({ label }))).isRequired();
  };

  const isSaveDisabled = async (): Promise<boolean> => {
    return (await loader.getHarness(MatButtonHarness.with({ text: 'Save' }))).isDisabled();
  };

  const save = async (): Promise<void> => {
    await (await loader.getHarness(MatButtonHarness.with({ text: 'Save' }))).click();
  };

  beforeEach(() => jest.clearAllMocks());

  describe('create authorized access', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('add new authorized access when form is submitted', async () => {
      await form.fillForm({
        'Group ID': '113',
        User: 'new-user',
        Secret: '123456789012',
        'Secret (Confirm)': '123456789012',
      });

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('iscsi.auth.create', [{
        tag: 113,
        user: 'new-user',
        secret: '123456789012',
        peeruser: '',
        peersecret: '',
        discovery_auth: 'NONE',
      }]);
      expect(spectator.inject(SlideInRef).close).toHaveBeenCalled();
    });

    it('add new authorized access with mutual CHAP when form is submitted', async () => {
      await form.fillForm({
        'Group ID': '113',
        'Discovery Authentication': 'Mutual CHAP',
        User: 'new-user',
        Secret: '123456789012',
        'Secret (Confirm)': '123456789012',
        'Peer User': 'new-peer',
        'Peer Secret': 'peer123456789012',
        'Peer Secret (Confirm)': 'peer123456789012',
      });

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('iscsi.auth.create', [{
        tag: 113,
        user: 'new-user',
        secret: '123456789012',
        peeruser: 'new-peer',
        peersecret: 'peer123456789012',
        discovery_auth: 'CHAP_MUTUAL',
      }]);
      expect(spectator.inject(SlideInRef).close).toHaveBeenCalled();
    });
  });

  describe('edit existing authorized access', () => {
    beforeEach(async () => {
      spectator = createComponent({
        providers: [
          mockProvider(SlideInRef, { ...slideInRef, getData: () => existingAuthorizedAccess }),
        ],
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    it('shows values for an existing authorized access when form is opened for edit', async () => {
      const values = await form.getValues();
      expect(values).toEqual({
        'Group ID': '23',
        'Discovery Authentication': 'Mutual CHAP',
        User: 'user',
        Secret: '123456789012',
        'Secret (Confirm)': '123456789012',
        'Peer User': 'peer',
        'Peer Secret': 'peer123456789012',
        'Peer Secret (Confirm)': 'peer123456789012',
      });
    });

    it('edits existing authorized access when form opened for edit is submitted', async () => {
      await form.fillForm({
        'Group ID': '120',
        User: 'updated-user',
        'Peer User': 'updated-peer',
      });

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'iscsi.auth.update',
        [
          123,
          {
            tag: 120,
            user: 'updated-user',
            secret: '123456789012',
            peeruser: 'updated-peer',
            peersecret: 'peer123456789012',
            discovery_auth: 'CHAP_MUTUAL',
          },
        ],
      );
      expect(spectator.inject(SlideInRef).close).toHaveBeenCalled();
    });

    it('keeps the peer credentials when switching from Mutual CHAP to NONE', async () => {
      await form.fillForm({
        'Discovery Authentication': 'NONE',
      });

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'iscsi.auth.update',
        [
          123,
          {
            tag: 23,
            user: 'user',
            secret: '123456789012',
            peeruser: 'peer',
            peersecret: 'peer123456789012',
            discovery_auth: 'NONE',
          },
        ],
      );
    });

    it('clears the peer credentials when switching to NONE and emptying the peer fields', async () => {
      await form.fillForm({
        'Discovery Authentication': 'NONE',
        'Peer User': '',
        'Peer Secret': '',
        'Peer Secret (Confirm)': '',
      });

      await save();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith(
        'iscsi.auth.update',
        [123, expect.objectContaining({ peeruser: '', peersecret: '', discovery_auth: 'NONE' })],
      );
    });
  });

  describe('peer credentials', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      form = await loader.getHarness(IxFormHarness);
    });

    describe.each(['NONE', 'CHAP'])('with Discovery Authentication %s', (authLabel) => {
      beforeEach(async () => {
        await form.fillForm({ 'Discovery Authentication': authLabel });
      });

      it('shows the peer fields as optional', async () => {
        expect(await isFieldRequired('Peer User')).toBe(false);
        expect(await isFieldRequired('Peer Secret')).toBe(false);
        expect(await isFieldRequired('Peer Secret (Confirm)')).toBe(false);
      });

      it('enables Save without peer credentials', async () => {
        await form.fillForm(userValues);

        expect(await isSaveDisabled()).toBe(false);
      });

      it('saves with peer credentials', async () => {
        await form.fillForm({ ...userValues, ...peerValues });
        await save();

        expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('iscsi.auth.create', [
          expect.objectContaining({ peeruser: 'peer-user', peersecret: 'peer123456789012' }),
        ]);
      });

      it('still checks the peer secret confirmation and length', async () => {
        // Confirmation first: editing it after the secret makes `matchOthersFgValidator` drop the secret's
        // `minlength` error, which this form shares with the user Secret.
        await form.fillForm({
          ...userValues,
          'Peer User': 'peer-user',
          'Peer Secret (Confirm)': 'short',
          'Peer Secret': 'short',
        });

        expect(await isSaveDisabled()).toBe(true);

        await form.fillForm({
          'Peer Secret': 'peer123456789012',
          'Peer Secret (Confirm)': 'peer876543210987',
        });

        expect(await isSaveDisabled()).toBe(true);
      });

      it('requires a peer secret once a peer user is entered, as middleware does', async () => {
        await form.fillForm({ ...userValues, 'Peer User': 'peer-user' });

        expect(await isFieldRequired('Peer Secret')).toBe(true);
        expect(await isSaveDisabled()).toBe(true);
      });
    });

    describe('with Discovery Authentication Mutual CHAP', () => {
      beforeEach(async () => {
        await form.fillForm({ 'Discovery Authentication': 'Mutual CHAP' });
      });

      it('shows the peer fields as required', async () => {
        expect(await isFieldRequired('Peer User')).toBe(true);
        expect(await isFieldRequired('Peer Secret')).toBe(true);
        expect(await isFieldRequired('Peer Secret (Confirm)')).toBe(true);
      });

      it('blocks Save until the peer credentials are entered', async () => {
        await form.fillForm(userValues);

        const peerUserControl = await form.getControl('Peer User') as IxInputHarness;
        await peerUserControl.setValue('');
        expect(await peerUserControl.getErrorText()).toBe('Peer User is required');
        expect(await isSaveDisabled()).toBe(true);

        await form.fillForm(peerValues);

        expect(await isSaveDisabled()).toBe(false);
      });

      it('makes the peer fields optional again when switched back to NONE', async () => {
        await form.fillForm(userValues);
        await form.fillForm({ 'Discovery Authentication': 'NONE' });

        expect(await isFieldRequired('Peer User')).toBe(false);
        expect(await isSaveDisabled()).toBe(false);
      });
    });
  });
});
