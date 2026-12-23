import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { byText } from '@ngneat/spectator';
import { createHostFactory, SpectatorHost } from '@ngneat/spectator/jest';
import { TnButtonHarness } from '@truenas/ui-components';
import { mockWindow } from 'app/core/testing/utils/mock-window.utils';
import { WINDOW } from 'app/helpers/window.helper';
import { OauthMessage } from 'app/interfaces/oauth-message.interface';
import { OauthButtonComponent } from 'app/modules/buttons/oauth-button/oauth-button.component';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import {
  OauthProviderComponent, OauthProviderData,
} from 'app/pages/credentials/backup-credentials/cloud-credentials-form/oauth-provider/oauth-provider.component';

/** The provider form that owns the client id and secret fields. */
@Component({
  selector: 'ix-test-provider-form',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OauthProviderComponent],
})
class ProviderFormHostComponent {
  readonly model = signal({ client_id: '', client_secret: '' });
  readonly form = form(this.model);
}

describe('OauthProviderComponent', () => {
  let spectator: SpectatorHost<OauthProviderComponent, ProviderFormHostComponent>;
  let loader: HarnessLoader;

  const labels: Record<string, string> = {
    client_id: 'OAuth Client ID',
    client_secret: 'OAuth Client Secret',
  };
  const getInputOrNull = (name: string): Promise<TnFormControlHarness | null> => loader.getHarnessOrNull(
    TnFormControlHarness.with({ label: labels[name] }),
  );
  const createHost = createHostFactory({
    component: OauthProviderComponent,
    host: ProviderFormHostComponent,
    imports: [
      OauthButtonComponent,
    ],
    providers: [
      mockWindow({
        location: {
          toString: () => 'http://localhost',
        },
        open: jest.fn() as Window['open'],
        addEventListener: jest.fn((_, oAuthCallback: (message: OauthMessage<OauthProviderData>) => void) => {
          oAuthCallback({
            origin: 'https://www.truenas.com',
            data: {
              oauth_portal: true,
              result: {
                client_id: 'id1234',
                client_secret: 'secret1234',
                token: 'token1234',
              },
            },
          } as OauthMessage<OauthProviderData>);
        }) as Window['addEventListener'],
        removeEventListener: jest.fn() as Window['removeEventListener'],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createHost(`
      <ix-oauth-provider-authentication
        oauthUrl="https://oauth.example.com"
        [clientId]="form.client_id"
        [clientSecret]="form.client_secret"
      ></ix-oauth-provider-authentication>
    `);

    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('opens a modal with authentication flow when Log In To Provider is pressed', async () => {
    const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Provider' }));
    await loginButton.click();

    expect(spectator.inject<Window>(WINDOW).open).toHaveBeenCalledWith(
      'https://oauth.example.com?origin=http%3A%2F%2Flocalhost',
      '_blank',
      'width=640,height=480',
    );
    expect(spectator.inject<Window>(WINDOW).addEventListener).toHaveBeenCalledWith(
      'message',
      expect.any(Function),
      false,
    );
  });

  it('updates form with client_id and client_secret when oAuth callback is called', async () => {
    const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Provider' }));
    await loginButton.click();

    spectator.click(spectator.query(byText('Configure manually')));

    expect(await (await getInputOrNull('client_id'))?.getValue()).toBe('id1234');
    expect(await (await getInputOrNull('client_secret'))?.getValue()).toBe('secret1234');
    expect(spectator.hostComponent.model()).toEqual({ client_id: 'id1234', client_secret: 'secret1234' });
  });

  it('emits (authenticated) output with response data when oAuth callback is called', async () => {
    const authenticatedOutput = jest.fn();
    spectator.component.authenticated.subscribe(authenticatedOutput);

    const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Provider' }));
    await loginButton.click();

    expect(authenticatedOutput).toHaveBeenCalledWith({
      client_id: 'id1234',
      client_secret: 'secret1234',
      token: 'token1234',
    });
  });

  it('calls removeEventListener when oAuth callback is called', async () => {
    const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Provider' }));
    await loginButton.click();

    expect(spectator.inject<Window>(WINDOW).removeEventListener)
      .toHaveBeenCalledWith('message', expect.any(Function), false);
  });

  describe('manual configuration', () => {
    it('shows "Configure manually" link by default and hides oAuth input fields', async () => {
      const configureLink = spectator.query(byText('Configure manually'));
      expect(configureLink).toExist();
      expect(configureLink).toHaveText('Configure manually');

      const clientIdInput = await getInputOrNull('client_id');
      const clientSecretInput = await getInputOrNull('client_secret');

      expect(clientIdInput).toBeNull();
      expect(clientSecretInput).toBeNull();
    });

    it('shows OAuth input fields when "Configure manually" is clicked', async () => {
      const configureLink = spectator.query(byText('Configure manually'));
      spectator.click(configureLink);

      const clientIdInput = await getInputOrNull('client_id');
      const clientSecretInput = await getInputOrNull('client_secret');

      expect(clientIdInput).toExist();
      expect(clientSecretInput).toExist();
    });

    it('hides manual configuration fields when OAuth login is successful', async () => {
      const configureLink = spectator.query(byText('Configure manually'));
      spectator.click(configureLink);

      const loginButton = await loader.getHarness(TnButtonHarness.with({ label: 'Log In To Provider' }));
      await loginButton.click();

      const clientIdInput = await getInputOrNull('client_id');
      const clientSecretInput = await getInputOrNull('client_secret');

      expect(clientIdInput).toBeNull();
      expect(clientSecretInput).toBeNull();
    });
  });
});
