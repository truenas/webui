import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import {
  TnCheckboxHarness, TnDateInputHarness, TnDialog, TnFormFieldHarness, TnInputHarness,
} from '@truenas/ui-components';
import { addDays, parseISO, startOfToday } from 'date-fns';
import { of } from 'rxjs';
import { mockApi, mockQuery, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { S3AccessKeyStatus } from 'app/enums/s3.enum';
import { S3AccessKey } from 'app/interfaces/s3.interface';
import {
  IxUserComboboxComponent,
} from 'app/modules/forms/ix-forms/components/user-group-pickers/ix-user-combobox.component';
import { ixFormTestingProviders } from 'app/modules/forms/ix-forms/testing/ix-form-testing.helpers';
import { IxUserComboboxHarness } from 'app/modules/forms/ix-forms/testing/user-group-picker.harnesses';
import { LocaleService } from 'app/modules/language/locale.service';
import { LoaderService } from 'app/modules/loader/loader.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  S3AccessKeyCredentialsDialogComponent,
} from 'app/pages/credentials/s3-access-keys/s3-access-key-credentials-dialog/s3-access-key-credentials-dialog.component';
import { S3AccessKeyFormComponent } from 'app/pages/credentials/s3-access-keys/s3-access-key-form/s3-access-key-form.component';
import { s3UserFormPreset } from 'app/pages/sharing/s3/utils/s3-user-picker.utils';

describe('S3AccessKeyFormComponent', () => {
  let spectator: Spectator<S3AccessKeyFormComponent>;
  let loader: HarnessLoader;

  const createdKey = {
    id: 3,
    name: 'backup-key',
    username: 'alice',
    access_key: 'AKIAEXAMPLE12345',
    secret: 'supersecretvalue',
    enabled: true,
    expires_at: null,
    status: S3AccessKeyStatus.Enabled,
  } as S3AccessKey;

  const existingKey = {
    id: 3,
    name: 'backup-key',
    username: 'alice',
    enabled: false,
    manage_buckets: true,
    expires_at: { $date: parseISO('2030-01-15T00:00:00Z').getTime() },
  } as S3AccessKey;

  const createComponent = createComponentFactory({
    component: S3AccessKeyFormComponent,
    providers: [
      ...ixFormTestingProviders(),
      mockApi([
        mockQuery('user.query', [{ username: 'alice', uid: 1000 }] as WebUiQueryEntity<'user.query'>[]),
        mockCall('s3.accesskey.create', createdKey as unknown as CallResponse<WebUiApiDirectory, 's3.accesskey.create'>),
        mockCall('s3.accesskey.update', createdKey as unknown as CallResponse<WebUiApiDirectory, 's3.accesskey.update'>),
      ]),
      mockAuth(),
      mockProvider(SnackbarService),
      mockProvider(LoaderService, {
        withLoader: jest.fn(() => (source$: unknown) => source$),
      }),
      mockProvider(TnDialog, {
        open: jest.fn(() => ({ closed: of(true) })),
      }),
      mockProvider(LocaleService, {
        timezone: 'UTC',
        getDateFromString: (date: string) => parseISO(date),
      }),
    ],
  });

  const getInput = (name: string): Promise<TnInputHarness> => loader.getHarness(
    TnInputHarness.with({ name }),
  );

  // `ix-user-combobox` is its own CVA, so `IxFormHarness` — which indexes ix-* controls and
  // `tn-form-field`s — does not reach it. Drive it through its own harness.
  const setUser = async (username: string): Promise<void> => {
    const user = await loader.getHarness(IxUserComboboxHarness);
    await user.focus();
    await user.selectOption(username);
  };

  describe('creating an access key', () => {
    beforeEach(async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
    });

    it('opens "Add New" on a user-form preset for an S3 account', () => {
      // An account created from here owns a bucket or signs a key; it is not an
      // SMB account and never signs in. See `s3UserFormPreset`.
      expect(spectator.query(IxUserComboboxComponent).createPreset()).toEqual(s3UserFormPreset);
    });

    it('creates a key and shows its credentials', async () => {
      const closed = jest.fn();
      spectator.component.closed.subscribe(closed);

      await (await getInput('name')).setValue('backup-key');
      await setUser('alice');
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }))).check();
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Manage Buckets' }))).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.accesskey.create', [{
        name: 'backup-key',
        username: 'alice',
        enabled: true,
        expires_at: null,
        manage_buckets: true,
      }]);
      expect(closed).toHaveBeenCalledWith(true);
      expect(spectator.inject(TnDialog).open).toHaveBeenCalledWith(
        S3AccessKeyCredentialsDialogComponent,
        { data: createdKey },
      );
    });
  });

  describe('expiry', () => {
    it('creates an expiring key with the chosen date by default', async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      await (await getInput('name')).setValue('backup-key');
      await setUser('alice');
      // The picker stores the chosen day at local midnight, so it is set and asserted in local time.
      await (await loader.getHarness(TnDateInputHarness)).setValue(new Date(2030, 0, 15));

      spectator.component.submit();
      await spectator.fixture.whenStable();

      const api = spectator.inject(ApiService) as unknown as { call: jest.Mock };
      const [, [payload]] = api.call.mock.calls.find(([method]) => method === 's3.accesskey.create');
      const expiresAt = new Date((payload as { expires_at: { $date: number } }).expires_at.$date);
      expect([expiresAt.getFullYear(), expiresAt.getMonth() + 1, expiresAt.getDate()]).toEqual([2030, 1, 15]);
    });

    it('refuses a past expiry date on the field', async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      await (await getInput('name')).setValue('backup-key');
      await setUser('alice');
      await (await loader.getHarness(TnDateInputHarness)).setValue(addDays(startOfToday(), -5));

      const field = await loader.getHarness(TnFormFieldHarness.with({ label: 'Expires On' }));
      expect(await field.getErrorMessage()).toBe('Pick a date after today.');
      expect(spectator.component.canSubmit()).toBe(false);
    });

    it('asks for an expiry date by default and requires it until Non-expiring is checked', async () => {
      spectator = createComponent();
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();

      await (await getInput('name')).setValue('backup-key');
      await setUser('alice');
      await spectator.fixture.whenStable();

      const nonExpiring = await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }));
      expect(await nonExpiring.isChecked()).toBe(false);
      expect(await loader.getHarnessOrNull(TnDateInputHarness)).not.toBeNull();
      expect(spectator.component.canSubmit()).toBe(false);

      await nonExpiring.check();
      await spectator.fixture.whenStable();
      expect(await loader.getHarnessOrNull(TnDateInputHarness)).toBeNull();
      expect(spectator.component.canSubmit()).toBe(true);
    });
  });

  describe('editing an access key', () => {
    beforeEach(async () => {
      spectator = createComponent({ props: { accessKey: existingKey } });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      await spectator.fixture.whenStable();
    });

    it('shows existing values with the user locked', async () => {
      expect(await (await getInput('name')).getValue()).toBe('backup-key');
      const username = await getInput('username');
      expect(await username.getValue()).toBe('alice');
      expect(await username.isDisabled()).toBe(true);
      expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Enabled' }))).isChecked()).toBe(false);
      expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Manage Buckets' }))).isChecked()).toBe(true);
      expect(await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }))).isChecked()).toBe(false);
    });

    it('updates the key without changing the user and does not show credentials', async () => {
      await (await getInput('name')).setValue('renamed-key');
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Enabled' }))).check();
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Manage Buckets' }))).uncheck();
      await (await loader.getHarness(TnCheckboxHarness.with({ label: 'Non-expiring' }))).check();

      spectator.component.submit();
      await spectator.fixture.whenStable();

      expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('s3.accesskey.update', [3, {
        name: 'renamed-key',
        enabled: true,
        expires_at: null,
        manage_buckets: false,
      }]);
      expect(spectator.inject(TnDialog).open).not.toHaveBeenCalled();
    });
  });
});
