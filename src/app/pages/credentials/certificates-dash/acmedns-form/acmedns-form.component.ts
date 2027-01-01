import {
  ChangeDetectionStrategy, Component, computed, OnInit, signal, inject, input,
} from '@angular/core';
import {
  applyEach, form, hidden, required, validate,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnBannerComponent, TnFormFieldComponent, TnFormSectionComponent, TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { omitBy } from 'lodash-es';
import { map, Observable } from 'rxjs';
import { DnsAuthenticatorType } from 'app/enums/dns-authenticator-type.enum';
import { Role } from 'app/enums/role.enum';
import { getDynamicFormSchemaNode } from 'app/helpers/get-dynamic-form-schema-node';
import { helptextSystemAcme as helptext } from 'app/helptext/system/acme';
import {
  AuthenticatorSchema, DnsAuthenticator, toAuthenticatorSchemas, toDnsAuthenticatorCreateArgs,
} from 'app/interfaces/dns-authenticator.interface';
import { DynamicFormSchema } from 'app/interfaces/dynamic-form-schema.interface';
import { Option } from 'app/interfaces/option.interface';
import { Schema, SchemaProperties } from 'app/interfaces/schema.interface';
import {
  IxDynamicFormComponent,
} from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form.component';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { IxFormHostForm } from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import {
  FormSubmitEvent, IxFormComponent, SubmitResult,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { isBlank, requiredAnswer } from 'app/modules/forms/signal-forms/signal-validators';
import { ApiService } from 'app/modules/websocket/api.service';
import {
  CloudflareAuthProblem, findCloudflareAuthProblem, isCloudflareAuthProblem,
} from 'app/pages/credentials/certificates-dash/acmedns-form/cloudflare-auth.validator';

interface AcmednsFormModel {
  name: string | null;
  authenticator: DnsAuthenticatorType;
  /** The attributes of every provider, so what was typed for one is still there after trying another. */
  attributes: DynamicFormValue;
}

@Component({
  selector: 'ix-acmedns-form',
  templateUrl: './acmedns-form.component.html',
  styleUrl: './acmedns-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    IxFormComponent,
    TnFormSectionComponent,
    TnFormFieldComponent,
    TnInputComponent,
    TnBannerComponent,
    TnSelectComponent,
    TranslateModule,
    IxDynamicFormComponent,
  ],
  providers: [SignalFormErrors],
})
export class AcmednsFormComponent extends IxFormHostForm<boolean, AcmednsFormModel> implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);

  protected readonly requiredRoles = [Role.NetworkInterfaceWrite];

  /** Authenticator to edit, supplied by the `<tn-side-panel>` host. Absent for Add. */
  readonly editingAuthenticator = input<DnsAuthenticator | undefined>(undefined);

  private readonly schemas = signal<AuthenticatorSchema[]>([]);

  private readonly model = signal<AcmednsFormModel>({
    name: null,
    authenticator: DnsAuthenticatorType.Cloudflare,
    attributes: {},
  });

  // On its own, so that typing in an attribute does not rebuild the fields that depend on the provider.
  private readonly authenticator = computed(() => this.model().authenticator);

  /** The attributes the selected provider takes. */
  private readonly activeProperties = computed(() => {
    const active = this.schemas().find((schema) => schema.key === this.authenticator());
    return Object.values(active?.schema.properties ?? {});
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    required(path.authenticator);
    applyEach(path.attributes, (attribute) => {
      hidden(attribute, { when: ({ key }) => !this.findActiveProperty(key()) });
      requiredAnswer(attribute, { when: ({ key }) => Boolean(this.findActiveProperty(key())?._required_) });
    });
    validate(path.attributes, ({ value }) => (
      this.isCloudflare() ? findCloudflareAuthProblem(value(), this.translate) : null
    ));
    this.serverErrors.apply(path);
  });

  /**
   * Gates the dynamic sub-form on the schemas that define its fields. Distinct from the base's
   * load flag: that clears on failure too, and rendering the dynamic form against no schemas at
   * all would blank the panel.
   */
  protected readonly schemasLoaded = computed(() => this.schemas().length > 0);

  protected readonly authenticatorOptions = computed<Option[]>(() => {
    return this.schemas().map((schema) => ({ label: schema.key, value: schema.key }));
  });

  protected readonly dynamicSection = computed<DynamicFormSchema[]>(() => [{
    name: '',
    description: '',
    schema: this.activeProperties()
      .filter((property) => !property.const)
      .map((property) => getDynamicFormSchemaNode(property)),
  }]);

  /** A problem with the Cloudflare credentials as a whole, which no single field can show. */
  protected readonly cloudflareProblem = computed(() => {
    return this.form.attributes().errors().find((error) => isCloudflareAuthProblem(error.kind));
  });

  protected readonly helptext = helptext;
  protected readonly CloudflareAuthProblem = CloudflareAuthProblem;

  ngOnInit(): void {
    this.loadFormConfig(this.getAuthenticatorSchemas(), (schemas) => {
      const editing = this.editingAuthenticator();
      this.schemas.set(schemas);
      this.model.update((model) => patchModelValue({ ...model, attributes: this.getBlankAttributes(schemas) }, {
        ...editing && {
          name: editing.name,
          attributes: toFormModel(editing.attributes),
          ...(editing.attributes.authenticator ? { authenticator: editing.attributes.authenticator } : {}),
        },
      }));
    });
  }

  private getAuthenticatorSchemas(): Observable<AuthenticatorSchema[]> {
    return this.api.call('acme.dns.authenticator.authenticator_schemas').pipe(map(toAuthenticatorSchemas));
  }

  private getBlankAttributes(schemas: AuthenticatorSchema[]): DynamicFormValue {
    const properties = schemas.flatMap((schema) => Object.values(schema.schema.properties));
    return Object.fromEntries(properties.map((property) => [property._name_, property.const || '']));
  }

  private findActiveProperty(name: string): Schema | SchemaProperties | undefined {
    return this.activeProperties().find((property) => property._name_ === name);
  }

  private isCloudflare(): boolean {
    return this.authenticator() === DnsAuthenticatorType.Cloudflare;
  }

  protected handleSubmit = (event: FormSubmitEvent<AcmednsFormModel>): SubmitResult => {
    const { name, authenticator, attributes } = activeValue(this.form);
    const payload = toDnsAuthenticatorCreateArgs({
      name,
      attributes: {
        ...omitBy(attributes, isBlank) as Record<string, string>,
        authenticator,
      },
    });
    const editing = this.editingAuthenticator();

    return {
      request$: editing
        ? this.api.call('acme.dns.authenticator.update', [editing.id, payload])
        : this.api.call('acme.dns.authenticator.create', [payload]),
      successMessage: event.isEdit
        ? this.translate.instant('DNS authenticator updated.')
        : this.translate.instant('DNS authenticator created.'),
    };
  };
}
