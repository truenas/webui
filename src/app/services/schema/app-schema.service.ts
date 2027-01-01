import { Injectable, inject } from '@angular/core';
import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { DynamicFormSchemaType } from 'app/enums/dynamic-form-schema-type.enum';
import { CommonSchemaTransform, SerializeFormValue } from 'app/interfaces/app-schema.interface';
import { ChartFormValue, ChartSchema, ChartSchemaNode } from 'app/interfaces/app.interface';
import {
  AddListItemEvent, DeleteListItemEvent, DynamicFormSchemaDict, DynamicFormSchemaNode, DynamicWizardSchema,
} from 'app/interfaces/dynamic-form-schema.interface';
import { HierarchicalObjectMap } from 'app/interfaces/hierarhical-object-map.interface';
import { Option } from 'app/interfaces/option.interface';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { crontabToSchedule } from 'app/modules/scheduler/utils/crontab-to-schedule.utils';
import { isValidCrontab } from 'app/modules/scheduler/utils/is-valid-crontab.utils';
import { FilesystemService } from 'app/services/filesystem.service';
import { findAppSchemaNode } from 'app/services/schema/app-schema.helpers';
import {
  isCommonSchemaType,
  transformBooleanSchemaType,
  transformCronSchemaType,
  transformDictSchemaType,
  transformHostPathSchemaType,
  transformIntSchemaType,
  transformIpaddrSchemaType,
  transformListSchemaType,
  transformPathSchemaType,
  transformStringSchemaType,
  transformTextSchemaType,
  transformUriSchemaType,
} from 'app/services/schema/app-schema.transformer';
import { buildAddedListRow, buildSchemaValues } from 'app/services/schema/app-schema.values';

@Injectable({
  providedIn: 'root',
})
export class AppSchemaService {
  protected filesystemService = inject(FilesystemService);

  transformNode(chartSchemaNode: ChartSchemaNode, isNew: boolean, isParentImmutable: boolean): DynamicFormSchemaNode[] {
    const schema = chartSchemaNode.schema;

    const newSchema: DynamicFormSchemaNode[] = [];
    const transformPayload: CommonSchemaTransform = {
      schema, chartSchemaNode, isNew, isParentImmutable, newSchema,
    };

    if (schema.hidden) {
      return newSchema;
    }

    if (isCommonSchemaType(schema.type)) {
      switch (schema.type) {
        case ChartSchemaType.Int:
          newSchema.push(transformIntSchemaType(transformPayload));
          break;
        case ChartSchemaType.Uri:
          newSchema.push(transformUriSchemaType(transformPayload));
          break;
        case ChartSchemaType.String:
          newSchema.push(transformStringSchemaType(transformPayload));
          break;
        case ChartSchemaType.Path:
          newSchema.push(transformPathSchemaType(transformPayload));
          break;
        case ChartSchemaType.Hostpath:
          newSchema.push(transformHostPathSchemaType(transformPayload, this.filesystemService));
          break;
        case ChartSchemaType.Ipaddr:
          newSchema.push(transformIpaddrSchemaType(transformPayload));
          break;
        case ChartSchemaType.Boolean:
          newSchema.push(transformBooleanSchemaType(transformPayload));
          break;
        case ChartSchemaType.Text:
          newSchema.push(transformTextSchemaType(transformPayload));
          break;
      }
    } else if (schema.type === ChartSchemaType.Dict) {
      if (transformPayload.chartSchemaNode.schema.attrs?.length) {
        newSchema.push(transformDictSchemaType(transformPayload, this.transformNode.bind(this)));
      }
    } else if (schema.type === ChartSchemaType.List) {
      newSchema.push(transformListSchemaType(transformPayload, this.transformNode.bind(this)));
    } else if (schema.type === ChartSchemaType.Cron) {
      newSchema.push(transformCronSchemaType(transformPayload));
    } else {
      console.error('Unsupported type = ', schema.type);
    }

    return newSchema;
  }

  checkIsValidCrontab(crontab: string | undefined): boolean {
    return !!crontab && isValidCrontab(crontab);
  }

  serializeFormValue(
    data: SerializeFormValue,
    appSchema: ChartSchema['schema'],
    schemaNode: ChartSchemaNode | null = null,
    schemaPathToNode: string = Object.keys(data || {})?.[0],
  ): SerializeFormValue {
    if (data == null) {
      return data;
    }
    if (schemaNode?.schema?.type === ChartSchemaType.Cron && this.checkIsValidCrontab(data.toString())) {
      return crontabToSchedule(data.toString()) as SerializeFormValue;
    }
    if (Array.isArray(data)) {
      return this.serializeFormList(data, appSchema, schemaNode || undefined, schemaPathToNode);
    }
    if (typeof data === 'object') {
      return this.serializeFormGroup(data as HierarchicalObjectMap<ChartFormValue>, appSchema, schemaPathToNode);
    }

    return data;
  }

  serializeFormGroup(
    groupValue: HierarchicalObjectMap<ChartFormValue>,
    appSchema: ChartSchema['schema'],
    schemaPathToNode?: string,
  ): HierarchicalObjectMap<ChartFormValue> {
    const result = {} as HierarchicalObjectMap<ChartFormValue>;
    Object.keys(groupValue).forEach((key) => {
      const schemaPathToFind = `${schemaPathToNode}.${key}`;
      const schemaNode = findAppSchemaNode(appSchema?.questions, schemaPathToFind);

      result[key] = this.serializeFormValue(groupValue[key], appSchema, schemaNode, schemaPathToFind);

      if (result[key] === null) {
        if (schemaNode?.schema?.null) {
          return;
        }

        delete result[key];
      }
    });
    return result;
  }

  serializeFormList(
    list: HierarchicalObjectMap<ChartFormValue>[] | ChartFormValue[],
    appSchema: ChartSchema['schema'],
    schemaNode?: ChartSchemaNode,
    schemaPathToNode?: string,
  ): HierarchicalObjectMap<ChartFormValue>[] {
    return list.map((listItem: HierarchicalObjectMap<ChartFormValue>) => {
      if (schemaNode?.schema?.items?.[0]?.schema?.type === ChartSchemaType.Dict) {
        return this.serializeFormGroup(listItem, appSchema, schemaPathToNode);
      }

      const keys = Object.keys(listItem);
      // Workaround: when schemaNode is null due to findAppSchemaNode DFS matching
      // a nested variable name instead of the intended node, multi-key items
      // indicate dict-type entries that should be serialized as form groups.
      if (keys.length > 1) {
        return this.serializeFormGroup(listItem, appSchema, schemaPathToNode);
      }

      return this.serializeFormValue(listItem[keys[0]], appSchema, schemaNode, schemaPathToNode);
    }) as HierarchicalObjectMap<ChartFormValue>[];
  }

  /** The form value for an app's questions: its saved answers when `config` is given, else the schema's defaults. */
  buildFormValue(
    questions: ChartSchemaNode[],
    options: { config?: HierarchicalObjectMap<ChartFormValue>; isNew: boolean },
  ): DynamicFormValue {
    return buildSchemaValues(questions, options.config, options.isNew);
  }

  /** Adds an empty row to a list. */
  addFormListItem(event: AddListItemEvent): void {
    event.list().value.update((rows) => [...rows, buildAddedListRow(event.schema)]);
    event.list().markAsDirty();
  }

  deleteFormListItem(event: DeleteListItemEvent): void {
    event.list().value.update((rows) => rows.filter((_, index) => index !== event.index));
    event.list().markAsDirty();
  }

  getSearchOptions(dynamicSchema: DynamicWizardSchema[], formValue: HierarchicalObjectMap<ChartFormValue>): Option[] {
    let options: Option[] = [];
    dynamicSchema.forEach((section) => {
      section.schema.forEach((item) => {
        if (item.type !== DynamicFormSchemaType.Dict) {
          if (item.title && formValue?.[item.controlName] !== undefined) {
            options.push({ label: item.title, value: item.controlName });
          }
        } else if (formValue?.[item.controlName] !== undefined) {
          options = options.concat(
            this.getSearchOptionsFromDict(
              item,
              formValue?.[item.controlName] as HierarchicalObjectMap<ChartFormValue>,
              item.controlName,
            ),
          );
        }
      });
    });
    return options;
  }

  private getSearchOptionsFromDict(
    dict: DynamicFormSchemaDict,
    formValue: HierarchicalObjectMap<ChartFormValue>,
    valuePrefix: string,
  ): Option[] {
    let options: Option[] = [];
    dict.attrs.forEach((item) => {
      if (item.type !== DynamicFormSchemaType.Dict) {
        if (item.title && formValue?.[item.controlName] !== undefined) {
          options.push({ label: item.title, value: `${valuePrefix}.${item.controlName}` });
        }
      } else {
        options = options.concat(
          this.getSearchOptionsFromDict(
            item,
            formValue?.[item.controlName] as HierarchicalObjectMap<ChartFormValue>,
            `${valuePrefix}.${item.controlName}`,
          ),
        );
      }
    });
    return options;
  }
}
