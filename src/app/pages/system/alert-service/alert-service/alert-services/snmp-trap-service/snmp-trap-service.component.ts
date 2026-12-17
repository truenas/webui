import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy, Component, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnInputComponent, TnSelectComponent,
} from '@truenas/ui-components';
import { of } from 'rxjs';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { Option } from 'app/interfaces/option.interface';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { BaseAlertServiceForm } from 'app/pages/system/alert-service/alert-service/alert-services/base-alert-service-form';

const disabledValue = 'disabled';

interface SnmpTrapServiceModel {
  host: string;
  port: number | null;
  v3: boolean;
  v3_username: string;
  v3_authkey: string;
  v3_privkey: string;
  v3_authprotocol: string;
  v3_privprotocol: string;
  community: string;
}

@Component({
  selector: 'ix-snmp-trap-service',
  templateUrl: './snmp-trap-service.component.html',
  styleUrls: ['../alert-service-form.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AsyncPipe,
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnCheckboxComponent,
    TnSelectComponent,
    TranslateModule,
  ],
})
export class SnmpTrapServiceComponent extends BaseAlertServiceForm<SnmpTrapServiceModel> {
  private translate = inject(TranslateService);

  protected readonly InputType = InputType;

  protected readonly model = signal<SnmpTrapServiceModel>({
    host: '',
    port: 162,
    v3: false,
    v3_username: '',
    v3_authkey: '',
    v3_privkey: '',
    v3_authprotocol: '',
    v3_privprotocol: '',
    community: 'public',
  });

  protected readonly form = form(this.model, (path) => {
    required(path.host);
    // The SNMPv3 fields are only on screen, and only sent, while the security model is on.
    required(path.v3_username, { when: ({ valueOf }) => valueOf(path.v3) });
  });

  readonly authProtocols$ = of([
    {
      label: this.translate.instant('Disabled'),
      value: disabledValue,
    },
    {
      label: 'MD5',
      value: 'MD5',
    },
    {
      label: 'SHA',
      value: 'SHA',
    },
    {
      label: 'HMAC128SHA224',
      value: '128SHA224',
    },
    {
      label: 'HMAC192SHA256',
      value: '192SHA256',
    },
    {
      label: 'HMAC256SHA384',
      value: '256SHA384',
    },
    {
      label: 'HMAC384SHA512',
      value: '384SHA512',
    },
  ] as Option[]);

  readonly privProtocols$ = of([
    {
      label: this.translate.instant('Disabled'),
      value: disabledValue,
    },
    {
      label: 'DES',
      value: 'DES',
    },
    {
      label: '3DES-EDE',
      value: '3DESEDE',
    },
    {
      label: 'CFB128-AES-128',
      value: 'AESCFB128',
    },
    {
      label: 'CFB128-AES-192',
      value: 'AESCFB192',
    },
    {
      label: 'CFB128-AES-256',
      value: 'AESCFB256',
    },
    {
      label: 'CFB128-AES-192 Blumenthal',
      value: 'AESBLUMENTHALCFB192',
    },
    {
      label: 'CFB128-AES-256 Blumenthal',
      value: 'AESBLUMENTHALCFB256',
    },
  ] as Option[]);

  override setValues(values: AlertServiceEdit['attributes']): void {
    super.setValues({
      ...values,
      v3_authprotocol: values?.v3_authprotocol || disabledValue,
      v3_privprotocol: values?.v3_privprotocol || disabledValue,
    });
  }

  override getSubmitAttributes(): AlertServiceEdit['attributes'] {
    const values = this.model();
    let attributes: AlertServiceEdit['attributes'] = {
      host: values.host,
      port: values.port,
      v3: values.v3,
      community: values.community,
    } as AlertServiceEdit['attributes'];

    if (values.v3) {
      attributes = {
        ...attributes,
        v3_username: values.v3_username,
        v3_authkey: values.v3_authkey,
        v3_privkey: values.v3_privkey,
        v3_authprotocol: values.v3_authprotocol === disabledValue ? null : values.v3_authprotocol,
        v3_privprotocol: values.v3_privprotocol === disabledValue ? null : values.v3_privprotocol,
      };
    }

    return attributes;
  }
}
