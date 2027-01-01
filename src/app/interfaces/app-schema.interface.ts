import { ChartFormValue, ChartSchemaNode, ChartSchemaNodeConf } from 'app/interfaces/app.interface';
import { DynamicFormSchemaNode } from 'app/interfaces/dynamic-form-schema.interface';
import { HierarchicalObjectMap } from 'app/interfaces/hierarhical-object-map.interface';

export interface CommonSchemaTransform {
  schema: ChartSchemaNodeConf;
  chartSchemaNode: ChartSchemaNode;
  isNew: boolean;
  isParentImmutable: boolean;
  newSchema: DynamicFormSchemaNode[];
}

export interface CommonSchemaBase {
  controlName: string;
  title: string;
  required: boolean;
  editable: boolean;
  tooltip: string;
}

export type SerializeFormValue = HierarchicalObjectMap<ChartFormValue>
  | HierarchicalObjectMap<ChartFormValue>[]
  | ChartFormValue;

export type TransformNodeFunction = (
  chartSchemaNode: ChartSchemaNode,
  isNew: boolean,
  isParentImmutable: boolean,
) => DynamicFormSchemaNode[];
