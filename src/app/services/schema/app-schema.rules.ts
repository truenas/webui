import { inject } from '@angular/core';
import {
  applyEach, createMetadataKey, disabled, FieldTree, hidden, maxError, maxLengthError, metadata, minError,
  minLengthError, patternError, REQUIRED, requiredError, schema as createSchema, SchemaPath, validate, ValidationError,
} from '@angular/forms/signals';
import { isEqual } from 'lodash-es';
import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { ChartSchemaNode, ChartSchemaNodeConf } from 'app/interfaces/app.interface';
import { DynamicFormTree, DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { UrlValidationService } from 'app/modules/forms/ix-forms/validators/url-validation.service';
import { fieldAt } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { isBlank } from 'app/modules/forms/signal-forms/signal-validators';
import { isValidCrontab } from 'app/modules/scheduler/utils/is-valid-crontab.utils';
import { getListItemNodes, isAnswerRequired } from 'app/services/schema/app-schema.helpers';
import { isAddedRow } from 'app/services/schema/app-schema.values';

/** What the rules read. Plain functions, read inside the rules, so the questions may change under a live form. */
export interface AppSchemaContext {
  questions: () => ChartSchemaNode[];
  /** Whether the app is being installed. Immutable answers are locked only for an installed app. */
  isNew: () => boolean;
  /** The form the rules are applied to. */
  form: () => DynamicFormTree;
}

/** A field's question and its place in the schema. */
interface SchemaLocation {
  node: ChartSchemaNode;
  /** The questions asked in the same group, which are what `show_if` can refer to. */
  siblings: ChartSchemaNode[];
  /** Whether the question, or a dict or list around it, is immutable. */
  isImmutable: boolean;
  /** Path of every list row the field is in, outermost first. */
  rowPaths: string[][];
}

/**
 * The rules of an app's questions, for a form that holds them at `path`.
 *
 * The questions are only known once the app is loaded, and change with its version, while a signal form's schema
 * runs once, when the form is built. So this does not walk the questions. It applies one set of rules to every
 * field at any depth, and each rule looks its own question up by the field's path. A field with no question,
 * such as the app's name, is left alone.
 */
export function applyAppSchema(path: SchemaPath<DynamicFormValue>, context: AppSchemaContext): void {
  const urlRegex = inject(UrlValidationService).urlRegex;

  const nodeSchema = createSchema<unknown>((field) => {
    const location = metadata(
      field,
      createMetadataKey<SchemaLocation | null>(),
      ({ pathKeys }) => locate(context.questions(), pathKeys()),
    );

    hidden(field, {
      when: ({ state, pathKeys }) => {
        const found = state.metadata(location)();
        return Boolean(found) && isHiddenByRelation(found.node, found.siblings, (name) => {
          return fieldAt(context.form() as FieldTree<unknown>, [...pathKeys().slice(0, -1), name])?.().value();
        });
      },
    });
    disabled(field, {
      when: ({ state }) => {
        const found = state.metadata(location)();
        return Boolean(found) && isLocked(found, context);
      },
    });
    metadata(field, REQUIRED, ({ state }) => {
      const found = state.metadata(location)();
      return Boolean(found) && isAnswerRequired(found.node.schema);
    });
    validate(field, ({ state, value }) => {
      const found = state.metadata(location)();
      return found ? findProblems(found.node.schema, value(), urlRegex) : null;
    });

    applyEach(field as SchemaPath<DynamicFormValue>, nodeSchema);
  });

  applyEach(path, nodeSchema);
}

/** Follows a field's path through the questions. `null` for a list row itself, or a field nobody asks for. */
function locate(questions: ChartSchemaNode[], path: readonly string[]): SchemaLocation | null {
  let siblings = questions;
  let node: ChartSchemaNode | undefined;
  let isImmutable = false;
  const rowPaths: string[][] = [];

  for (const [index, key] of path.entries()) {
    if (node?.schema.type === ChartSchemaType.List) {
      siblings = getListItemNodes(node.schema.items);
      node = undefined;
      rowPaths.push(path.slice(0, index + 1));
      continue;
    }
    if (node) {
      siblings = node.schema.attrs ?? [];
    }
    node = siblings.find((sibling) => sibling.variable === key);
    if (!node) {
      return null;
    }
    isImmutable = isImmutable || Boolean(node.schema.immutable);
  }

  return node
    ? {
        node, siblings, isImmutable, rowPaths,
      }
    : null;
}

/**
 * Whether a `show_if` of `node` does not hold. All of them have to. One that refers to a question which is itself
 * hidden by a `show_if` does not hold either, whatever answer that question still has.
 *
 * @param seen Questions already being resolved, so two that refer to each other do not recurse forever.
 */
function isHiddenByRelation(
  node: ChartSchemaNode,
  siblings: ChartSchemaNode[],
  getAnswer: (variable: string) => unknown,
  seen: string[] = [],
): boolean {
  // Never shown, but its answer is always submitted, so it does not count as hidden by a relation.
  if (node.schema.hidden) {
    return false;
  }
  return (node.schema.show_if ?? []).some(([variable, operator, expected]) => {
    const source = siblings.find((sibling) => sibling.variable === variable);
    if (!source || seen.includes(variable)) {
      return false;
    }
    if (isHiddenByRelation(source, siblings, getAnswer, [...seen, node.variable])) {
      return true;
    }
    const isMatch = isEqual(getAnswer(variable), expected);
    return (operator === '=' && !isMatch) || (operator === '!=' && isMatch);
  });
}

/** Whether the answer cannot be changed. It is still submitted. */
function isLocked({ node, isImmutable, rowPaths }: SchemaLocation, context: AppSchemaContext): boolean {
  const { type, hidden: isNeverShown, editable } = node.schema;
  if (isNeverShown || (editable !== undefined && !editable)) {
    return true;
  }
  // Left to the answers inside: a locked list would also lock the rows the user adds to it.
  if (type === ChartSchemaType.Dict || type === ChartSchemaType.List) {
    return false;
  }
  return !context.isNew() && isImmutable && !rowPaths.some((rowPath) => {
    return isAddedRow(fieldAt(context.form() as FieldTree<unknown>, rowPath)?.().value());
  });
}

function findProblems(schema: ChartSchemaNodeConf, value: unknown, urlRegex: RegExp): ValidationError[] {
  const problems: ValidationError[] = [];
  const isList = schema.type === ChartSchemaType.List;

  if (isBlank(value)) {
    if (isAnswerRequired(schema)) {
      problems.push(requiredError());
    }
    // An empty list is too short; any other blank answer has nothing further to check.
    if (!isList) {
      return problems;
    }
  }

  const size = isList ? (value as unknown[]).length : parseFloat(String(value));
  if (schema.max && size > schema.max) {
    problems.push(isList ? maxLengthError(schema.max) : maxError(schema.max));
  }
  if (schema.min && size < schema.min) {
    problems.push(isList ? minLengthError(schema.min) : minError(schema.min));
  }

  if (typeof value === 'string') {
    if (schema.max_length && value.length > schema.max_length) {
      problems.push(maxLengthError(schema.max_length));
    }
    if (schema.min_length && value.length < schema.min_length) {
      problems.push(minLengthError(schema.min_length));
    }
    if (schema.type === ChartSchemaType.Uri && !urlRegex.test(value)) {
      problems.push(patternError(urlRegex));
    }
    if (isCrontabAnswer(schema) && !isValidCrontab(value)) {
      problems.push({ kind: 'cron' });
    }
  }

  return problems;
}

/** App schemas ask for a crontab as a plain string; only the default tells it from any other string. */
function isCrontabAnswer(schema: ChartSchemaNodeConf): boolean {
  return schema.type === ChartSchemaType.String
    && Boolean(schema.default)
    && isValidCrontab(String(schema.default));
}
