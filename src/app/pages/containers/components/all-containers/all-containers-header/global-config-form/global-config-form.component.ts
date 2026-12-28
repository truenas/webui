import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, computed, OnInit, inject, signal,
} from '@angular/core';
import { form, hidden, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnFormFieldComponent, TnFormSectionComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { choicesToOptions } from 'app/helpers/operators/options.operators';
import { IxIpInputWithNetmaskComponent } from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { validateIpAddress } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';

/** What the Bridge select calls the bridge middleware manages, which it stores as an empty value. */
const autoBridge = '[AUTO]';

interface GlobalConfigFormModel {
  bridge: string;
  v4_network: string;
  v6_network: string;
  preferred_pool: string | null;
}

@Component({
  selector: 'ix-global-config-form',
  templateUrl: './global-config-form.component.html',
  styleUrl: './global-config-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnSelectComponent,
    signalFormImports,
    TranslateModule,
    AsyncPipe,
    IxIpInputWithNetmaskComponent,
  ],
  providers: [SignalFormErrors],
})
export class GlobalConfigFormComponent extends IxFormHostForm<boolean, GlobalConfigFormModel> implements OnInit {
  private serverErrors = inject(SignalFormErrors);
  private api = inject(ApiService);
  private translate = inject(TranslateService);

  /**
   * LXC role is required for global container configuration (lxc.update, lxc.config).
   * Public because the `<tn-side-panel>` host reads it to gate its footer Save.
   */
  readonly requiredRoles = [Role.LxcConfigWrite];

  private readonly model = signal<GlobalConfigFormModel>({
    bridge: autoBridge,
    v4_network: '',
    v6_network: '',
    preferred_pool: null,
  });

  protected readonly isAutoBridge = computed(() => this.model().bridge === autoBridge);

  /**
   * The automatic bridge is built from both networks. `lxc.update` takes each as a CIDR string and
   * refuses `null`, so neither can be cleared. Another bridge does not use them, and they are sent
   * back as they stand.
   */
  protected readonly form = form(this.model, (path) => {
    [path.v4_network, path.v6_network].forEach((network) => {
      hidden(network, { when: () => !this.isAutoBridge() });
      required(network);
      validateIpAddress(network, { cidr: true });
    });
    this.serverErrors.apply(path);
  });

  protected bridgeOptions$ = this.api.call('lxc.bridge_choices').pipe(
    choicesToOptions(),
  );

  protected poolOptions$ = this.api.call('container.pool_choices').pipe(
    choicesToOptions(),
  );

  ngOnInit(): void {
    // Fetch fresh config from API to ensure we have the latest values.
    this.loadFormConfig(this.api.call('lxc.config'), (config) => {
      this.model.set({
        // Transform empty string from API to [AUTO] for the form
        bridge: config.bridge || autoBridge,
        v4_network: config.v4_network,
        v6_network: config.v6_network,
        preferred_pool: config.preferred_pool,
      });
    });
  }

  protected handleSubmit = (): SubmitResult => {
    // The whole model on purpose, not `activeValue()`: the networks are sent even while they are hidden.
    const config = this.model();
    const values = {
      // Transform [AUTO] back to empty string for the API
      bridge: this.isAutoBridge() ? '' : config.bridge,
      v4_network: config.v4_network.trim(),
      v6_network: config.v6_network.trim(),
      preferred_pool: config.preferred_pool,
    };

    return {
      request$: this.api.call('lxc.update', [values]),
      successMessage: this.translate.instant('Container settings updated'),
    };
  };
}
