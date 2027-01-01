import { isPlainObject } from 'lodash-es';
import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { ChartSchemaNode } from 'app/interfaces/app.interface';
import { Schedule } from 'app/interfaces/schedule.interface';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { scheduleToCrontab } from 'app/modules/scheduler/utils/schedule-to-crontab.utils';
import { getListItemNodes } from 'app/services/schema/app-schema.helpers';

const dailySchedule: Schedule = {
  dom: '*', dow: '*', hour: '0', minute: '0', month: '*',
};

/**
 * Marks a row the user added with Add. Its answers stay editable when an installed app is edited, while the
 * saved rows next to it may be immutable. A symbol, because signal forms copy a row on every edit: it survives
 * the spread, and neither `Object.keys` nor the JSON sent to the API sees it.
 */
const addedRowMarker = Symbol('addedRow');

/**
 * The form value for an app's questions. An answer in `config` wins. Without one, a new app gets the schema's
 * default, and so does a hidden question of an installed app, which the user has no other way to fill.
 *
 * Every key is given a value, since a signal form makes no field for `undefined`.
 */
export function buildSchemaValues(nodes: ChartSchemaNode[], config: unknown, isNew: boolean): DynamicFormValue {
  const answers = isPlainObject(config) ? config as DynamicFormValue : {};
  return Object.fromEntries(nodes.map((node) => [
    node.variable,
    buildNodeValue(node, answers[node.variable], isNew),
  ]));
}

/**
 * A list row. Rows are always objects keyed by variable, so an entry of a list of plain values (`['10.0.0.1']`)
 * becomes `{ host_ip: '10.0.0.1' }`; `AppSchemaService.serializeFormValue` turns it back.
 */
export function buildListRow(itemNodes: ChartSchemaNode[], entry: unknown, isNew: boolean): DynamicFormValue {
  const isPlainEntry = itemNodes.length === 1 && entry !== undefined && !isPlainObject(entry);
  return buildSchemaValues(itemNodes, isPlainEntry ? { [itemNodes[0].variable]: entry } : entry, isNew);
}

/** An empty row for the Add button of a list. */
export function buildAddedListRow(itemNodes: ChartSchemaNode[]): DynamicFormValue {
  return { ...buildListRow(itemNodes, undefined, true), [addedRowMarker]: true };
}

export function isAddedRow(row: unknown): boolean {
  return Boolean((row as Record<symbol, unknown> | null)?.[addedRowMarker]);
}

function buildNodeValue(node: ChartSchemaNode, answer: unknown, isNew: boolean): unknown {
  const schema = node.schema;

  switch (schema.type) {
    case ChartSchemaType.Dict:
      return buildSchemaValues(schema.attrs ?? [], answer, isNew);
    case ChartSchemaType.List: {
      const entries = answer === undefined ? schema.default : answer;
      const itemNodes = getListItemNodes(schema.items);
      return Array.isArray(entries) ? entries.map((entry: unknown) => buildListRow(itemNodes, entry, isNew)) : [];
    }
    case ChartSchemaType.Cron: {
      const schedule = answer ?? schema.default ?? dailySchedule;
      return isPlainObject(schedule) ? scheduleToCrontab(schedule as Schedule) : schedule;
    }
    default: {
      const value = answer === undefined && (isNew || schema.hidden) ? schema.default : answer;
      return value === undefined ? getBlankValue(schema.type) : toFormModel(value);
    }
  }
}

function getBlankValue(type: ChartSchemaType): unknown {
  switch (type) {
    case ChartSchemaType.Int:
      return null;
    case ChartSchemaType.Boolean:
      return false;
    default:
      return '';
  }
}
