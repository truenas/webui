import {
  ChangeDetectionStrategy, Component, computed, input, output, signal,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent, TnTestIdDirective,
} from '@truenas/ui-components';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { OauthButtonType } from 'app/modules/buttons/oauth-button/interfaces/oauth-button.interface';
import { OauthButtonComponent } from 'app/modules/buttons/oauth-button/oauth-button.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';

export interface OauthProviderData {
  client_id: string;
  client_secret: string;
  token?: string;
  [key: string]: unknown;
}

/**
 * The OAuth login and the client id / secret fields of a provider form. The fields belong to the provider's own
 * form, which passes them in, so its payload and its dirty state include them.
 */
@Component({
  selector: 'ix-oauth-provider-authentication',
  templateUrl: './oauth-provider.component.html',
  styleUrls: ['./oauth-provider.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    signalFormImports,
    OauthButtonComponent,
    TranslateModule,
    TnTestIdDirective,
  ],
})
export class OauthProviderComponent {
  protected readonly InputType = InputType;

  readonly oauthUrl = input<string>();
  readonly clientId = input.required<FieldTree<string>>();
  readonly clientSecret = input.required<FieldTree<string>>();
  readonly authenticated = output<Record<string, unknown>>();

  readonly helptext = helptext;
  readonly oauthType = OauthButtonType;
  readonly showManualConfig = signal(false);

  protected readonly hasOauthAuthorization = computed(() => {
    return Boolean(this.clientId()().value() && this.clientSecret()().value());
  });

  onLoggedIn(result: unknown): void {
    const data = result as OauthProviderData;
    this.clientId()().value.set(data.client_id ?? '');
    this.clientSecret()().value.set(data.client_secret ?? '');
    this.showManualConfig.set(false);
    this.authenticated.emit(data);
  }

  protected onShowManualConfig(): void {
    this.showManualConfig.set(true);
  }
}
