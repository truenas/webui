import {
  ChangeDetectionStrategy, Component, input, inject, signal,
} from '@angular/core';
import { form, required } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnChipInputComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
} from '@truenas/ui-components';
import { Role } from 'app/enums/role.enum';
import { helptextKerberosRealms } from 'app/helptext/directory-service/kerberos-realms-form-list';
import { KerberosRealm, KerberosRealmUpdate } from 'app/interfaces/kerberos-realm.interface';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { ApiService } from 'app/modules/websocket/api.service';

interface KerberosRealmFormModel {
  realm: string;
  kdc: string[];
  primary_kdc: string | null;
  admin_server: string[];
  kpasswd_server: string[];
}

@Component({
  selector: 'ix-kerberos-realms-form',
  templateUrl: './kerberos-realms-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnChipInputComponent,
    TranslateModule,
  ],
  providers: [SignalFormErrors],
})
export class KerberosRealmsFormComponent extends IxFormHostForm<boolean, KerberosRealmFormModel> {
  private api = inject(ApiService);
  private translate = inject(TranslateService);
  private serverErrors = inject(SignalFormErrors);

  /** Realm being edited; absent when adding. Supplied by the `<tn-side-panel>` host. */
  readonly editingRow = input<KerberosRealm | undefined>(undefined);

  readonly requiredRoles = [Role.DirectoryServiceWrite];

  private readonly model = signal<KerberosRealmFormModel>({
    realm: '',
    kdc: [],
    primary_kdc: null,
    admin_server: [],
    kpasswd_server: [],
  });

  protected readonly form = form(this.model, (path) => {
    required(path.realm);
    this.serverErrors.apply(path);
  });

  readonly tooltips = {
    realm: helptextKerberosRealms.realmTooltip,
    kdc: `${helptextKerberosRealms.kdcTooltip} ${helptextKerberosRealms.multipleValues}`,
    admin_server: `${helptextKerberosRealms.adminServersTooltip} ${helptextKerberosRealms.multipleValues}`,
    kpasswd_server: `${helptextKerberosRealms.passwordServersTooltip} ${helptextKerberosRealms.multipleValues}`,
    primary_kdc: helptextKerberosRealms.primaryKdcTooltip,
  };

  // The inner `<ix-form>` patches the record into the model through `[editData]`.
  protected handleSubmit = (event: FormSubmitEvent<KerberosRealmFormModel>): SubmitResult => {
    const values: KerberosRealmUpdate = this.model();
    const editingRealm = this.editingRow();

    return {
      request$: editingRealm
        ? this.api.call('kerberos.realm.update', [editingRealm.id, values])
        : this.api.call('kerberos.realm.create', [values]),
      successMessage: event.isEdit
        ? this.translate.instant('Kerberos realm updated.')
        : this.translate.instant('Kerberos realm created.'),
    };
  };
}
