import {
  ChangeDetectionStrategy, Component, computed, OnInit, signal, inject, input,
} from '@angular/core';
import {
  applyEach, form, hidden, required,
} from '@angular/forms/signals';
import { TranslateService, TranslateModule } from '@ngx-translate/core';
import {
  TnCheckboxComponent,
  TnFormFieldComponent,
  TnFormSectionComponent,
  TnInputComponent,
  TnSelectComponent,
} from '@truenas/ui-components';
import { omitBy } from 'lodash-es';
import { map, Observable } from 'rxjs';
import { getDynamicFormSchemaNode } from 'app/helpers/get-dynamic-form-schema-node';
import { helptextReportingExporters } from 'app/helptext/reporting/reporting-exporters';
import { DynamicFormSchema } from 'app/interfaces/dynamic-form-schema.interface';
import { Option } from 'app/interfaces/option.interface';
import {
  ReportingExporterKey as ReportingExporterType,
  ReportingExporterSchema,
  ReportingExporter,
  ReportingExporterCreate,
} from 'app/interfaces/reporting-exporters.interface';
import { Schema } from 'app/interfaces/schema.interface';
import {
  IxDynamicFormComponent,
} from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form.component';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import {
  IxFormHostForm,
} from 'app/modules/forms/ix-forms/components/ix-form/ix-form-host-form.directive';
import { IxFormComponent, SubmitResult } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { SignalFormErrors } from 'app/modules/forms/signal-forms/signal-form-errors.service';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { isBlank, requiredAnswer } from 'app/modules/forms/signal-forms/signal-validators';
import { ignoreTranslation } from 'app/modules/translate/translate.helper';
import { ApiService } from 'app/modules/websocket/api.service';

interface ReportingExporterFormModel {
  name: string | null;
  enabled: boolean;
  type: ReportingExporterType | null;
  /** The attributes of every exporter type, keyed by the schema's field names. */
  attributes: DynamicFormValue;
}

@Component({
  selector: 'ix-reporting-exporters-form',
  templateUrl: './reporting-exporters-form.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IxFormComponent,
    signalFormImports,
    TnFormFieldComponent,
    TnInputComponent,
    TnSelectComponent,
    TnCheckboxComponent,
    TranslateModule,
    IxDynamicFormComponent,
    TnFormSectionComponent,
  ],
  providers: [SignalFormErrors],
})
export class ReportingExportersFormComponent
  extends IxFormHostForm<boolean, ReportingExporterFormModel> implements OnInit {
  private translate = inject(TranslateService);
  private api = inject(ApiService);
  private serverErrors = inject(SignalFormErrors);

  /**
   * the record being edited.
   * supplied by the `<tn-side-panel>` host (null = create).
   **/
  readonly exporter = input<ReportingExporter | undefined>(undefined);

  protected readonly isNew = computed(() => !this.exporter());

  private readonly schemas = signal<ReportingExporterSchema[]>([]);

  private readonly model = signal<ReportingExporterFormModel>({
    name: null,
    enabled: true,
    type: null,
    attributes: {},
  });

  // On its own, so that typing in an attribute does not rebuild the fields that depend on the type.
  private readonly type = computed(() => this.model().type);

  /** The attributes the selected exporter type takes. None until a type is picked. */
  private readonly activeAttributes = computed(() => {
    return this.schemas().find((schema) => schema.key === this.type())?.schema ?? [];
  });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    required(path.type);
    applyEach(path.attributes, (attribute) => {
      hidden(attribute, { when: ({ key }) => !this.findActiveAttribute(key()) });
      requiredAnswer(attribute, { when: ({ key }) => Boolean(this.findActiveAttribute(key())?._required_) });
    });
    this.serverErrors.apply(path);
  });

  /**
   * Whether the exporter schemas have been loaded. Gates the dynamic section: while it is false there are no
   * `attributes` fields for `ix-dynamic-form` to bind to, and it stays false when the load fails so the section
   * is never rendered empty.
   */
  protected readonly schemasLoaded = computed(() => this.schemas().length > 0);

  protected readonly dynamicSection = computed<DynamicFormSchema[]>(() => [{
    name: '',
    description: '',
    schema: this.activeAttributes()
      .filter((field) => !field.const)
      .map((field) => ({
        ...getDynamicFormSchemaNode(field),
        // The legacy schema carries no field descriptions, so the help text lives in the UI.
        tooltip: helptextReportingExporters.attributes[field._name_],
      })),
  }]);

  protected readonly exporterTypeOptions = computed<Option[]>(() => {
    return this.schemas().map((schema) => ({ label: ignoreTranslation(schema.key), value: schema.key }));
  });

  protected readonly helptext = helptextReportingExporters;

  /**
   * Loads the exporter schemas through {@link IxFormHostForm.loadFormConfig}, so the panel shows its
   * progress bar while they arrive and — on failure — keeps Save disabled behind a retry banner
   * rather than letting the user submit a form whose attribute fields were never built.
   */
  ngOnInit(): void {
    this.loadFormConfig(this.getExportersSchemas(), (schemas) => {
      const editing = this.exporter();
      this.schemas.set(schemas);
      this.model.update((model) => patchModelValue({ ...model, attributes: this.getBlankAttributes(schemas) }, {
        ...editing && {
          name: editing.name,
          enabled: editing.enabled,
          type: editing.attributes.exporter_type,
          attributes: toFormModel(editing.attributes),
        },
      }));
    });
  }

  protected handleSubmit = (): SubmitResult => {
    const {
      name, enabled, type, attributes,
    } = activeValue(this.form);

    // The attribute fields are built at runtime from `exporter_schemas`, so the compiler cannot
    // see that they add up to the exporter's attributes; middleware validates them on save.
    const payload = {
      name,
      enabled,
      attributes: { ...omitBy(attributes, isBlank), exporter_type: type },
    } as unknown as ReportingExporterCreate;
    const editing = this.exporter();

    return {
      request$: editing
        ? this.api.call('reporting.exporters.update', [editing.id, payload])
        : this.api.call('reporting.exporters.create', [payload]),
      successMessage: editing
        ? this.translate.instant('Exporter updated')
        : this.translate.instant('Exporter created'),
    };
  };

  /**
   * Uses reporting.exporters.exporter_schemas API which returns the legacy schema format.
   * Can be refactored when the API is updated to use the new schema format.
   */
  private getExportersSchemas(): Observable<ReportingExporterSchema[]> {
    // Middleware leaves `key` and the schema's field types open; the UI reads them through
    // `ReportingExporterKey` and `SchemaType`.
    return this.api.call('reporting.exporters.exporter_schemas').pipe(
      map((schemas) => schemas as unknown as ReportingExporterSchema[]),
    );
  }

  private getBlankAttributes(schemas: ReportingExporterSchema[]): DynamicFormValue {
    return Object.fromEntries(
      schemas.flatMap((schema) => schema.schema).map((field) => [field._name_, field.const || '']),
    );
  }

  private findActiveAttribute(name: string): Schema | undefined {
    return this.activeAttributes().find((field) => field._name_ === name);
  }
}
