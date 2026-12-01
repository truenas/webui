import {
  ChangeDetectionStrategy, Component, OnInit, computed, inject, signal,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import {
  emailError, form, minLength, pattern, required, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import { CallParams } from '@truenas/api-client';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormSectionComponent,
  TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { helptextServiceSnmp } from 'app/helptext/services/components/service-snmp';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { emailValidator } from 'app/modules/forms/ix-forms/validators/email-validation/email-validation';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { patchModelValue } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import {
  serviceConfigSavedMessage,
} from 'app/pages/services/components/service-config-forms.constants';

/**
 * The form's own value shape, which is NOT the `snmp.update` payload: the v3 fields are blanked (and
 * `v3_privproto` nulled) for the API in {@link ServiceSnmpComponent.handleSubmit}.
 */
interface SnmpFormModel {
  location: string;
  contact: string;
  community: string;
  v3: boolean;
  v3_username: string;
  v3_authtype: string | null;
  v3_password: string;
  v3_privproto: string | null;
  v3_privpassphrase: string;
  options: string;
  zilstat: boolean;
}

const defaultModel: SnmpFormModel = {
  location: '',
  contact: '',
  community: '',
  v3: false,
  v3_username: '',
  v3_authtype: '',
  v3_password: '',
  v3_privproto: '',
  v3_privpassphrase: '',
  options: '',
  zilstat: false,
};

/** `emailValidator`'s check, so the contact accepts the same addresses as everywhere else. */
const isValidEmail = (value: string): boolean => !emailValidator()({ value } as FormControl<string>);

type SnmpConfigUpdate = CallParams<WebUiApiDirectory, 'snmp.update'>[0];

@Component({
  selector: 'ix-service-snmp',
  templateUrl: './service-snmp.component.html',
  styleUrls: ['./service-snmp.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    signalFormImports,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class ServiceSnmpComponent extends IxFormHostForm<boolean, SnmpFormModel> implements OnInit {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  readonly requiredRoles = [Role.SystemGeneralWrite];
  protected readonly InputType = InputType;

  private readonly model = signal<SnmpFormModel>({ ...defaultModel });

  /** Drives the `@if` around the v3 credential fields and the password's required rule. */
  protected readonly isV3SupportEnabled = computed(() => this.model().v3);

  protected readonly form = form(this.model, (path) => {
    validate(path.contact, ({ value }) => (isValidEmail(value()) ? null : emailError()));
    pattern(path.community, /^[\w_\-.\s]*$/);

    required(path.v3_password, { when: ({ valueOf }) => valueOf(path.v3) });
    minLength(path.v3_password, 8);
    minLength(path.v3_privpassphrase, 8);

    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    location: helptextServiceSnmp.locationTooltip,
    contact: helptextServiceSnmp.contactTooltip,
    community: helptextServiceSnmp.communityTooltip,
    v3: helptextServiceSnmp.v3.tooltip,
    v3_username: helptextServiceSnmp.v3.usernameTooltip,
    v3_authtype: helptextServiceSnmp.v3.authTypeTooltip,
    v3_password: helptextServiceSnmp.v3.passwordTooltip,
    v3_privproto: helptextServiceSnmp.v3.privprotoTooltip,
    v3_privpassphrase: helptextServiceSnmp.v3.privpassphraseTooltip,
    options: helptextServiceSnmp.optionsTooltip,
  };

  readonly authtypeOptions = helptextServiceSnmp.v3.authTypeOptions;
  readonly privprotoOptions = helptextServiceSnmp.v3.privprotoOptions;

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('snmp.config'), (config) => {
      this.model.set(patchModelValue({ ...defaultModel }, config));
    });
  }

  // `allValues` is copied because it is blanked below.
  protected handleSubmit = ({ allValues }: FormSubmitEvent<SnmpFormModel>): SubmitResult => {
    const values = { ...allValues };
    // Clearing the tn-select empty option writes null; the API expects ''.
    values.v3_authtype = values.v3_authtype ?? '';
    if (!values.v3) {
      values.v3_username = '';
      values.v3_password = '';
      values.v3_authtype = '';
      values.v3_privproto = null;
      values.v3_privpassphrase = '';
    }

    return {
      request$: this.api.call('snmp.update', [{
        ...values,
        // The auth and privacy selects offer only the values middleware accepts.
        v3_authtype: values.v3_authtype as SnmpConfigUpdate['v3_authtype'],
        v3_privproto: values.v3_privproto as SnmpConfigUpdate['v3_privproto'],
      }]),
      successMessage: this.translate.instant(serviceConfigSavedMessage),
    };
  };
}
