import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldState, FieldTree, form as createForm } from '@angular/forms/signals';
import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { ChartSchemaNode, ChartSchemaNodeConf } from 'app/interfaces/app.interface';
import { DynamicFormTree, DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { fieldAt, FieldPath } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { applyAppSchema } from 'app/services/schema/app-schema.rules';
import { buildAddedListRow, buildSchemaValues } from 'app/services/schema/app-schema.values';

function question(variable: string, schema: Partial<ChartSchemaNodeConf>): ChartSchemaNode {
  return { variable, label: variable, schema } as ChartSchemaNode;
}

describe('applyAppSchema', () => {
  let questions: WritableSignal<ChartSchemaNode[]>;
  let model: WritableSignal<DynamicFormValue>;
  let form: DynamicFormTree;

  function setUp(nodes: ChartSchemaNode[], { isNew = true, config }: { isNew?: boolean; config?: unknown } = {}): void {
    questions = signal(nodes);
    model = signal<DynamicFormValue>({ release_name: '', ...buildSchemaValues(nodes, config, isNew) });
    form = TestBed.runInInjectionContext(() => createForm(model, (path) => applyAppSchema(path, {
      questions: () => questions(),
      isNew: () => isNew,
      form: () => form,
    })));
  }

  function state(...path: FieldPath): FieldState<unknown> {
    return fieldAt(form as FieldTree<unknown>, path)!();
  }

  function kinds(...path: FieldPath): string[] {
    return state(...path).errors().map((error) => error.kind);
  }

  describe('answers', () => {
    it('requires an answer, and counts false as one', () => {
      setUp([
        question('name', { type: ChartSchemaType.String, required: true }),
        question('not_empty', { type: ChartSchemaType.String, empty: false }),
        question('flag', { type: ChartSchemaType.Boolean, required: true }),
        question('optional', { type: ChartSchemaType.String }),
      ]);

      expect(kinds('name')).toEqual(['required']);
      expect(kinds('not_empty')).toEqual(['required']);
      expect(kinds('flag')).toEqual([]);
      expect(kinds('optional')).toEqual([]);
      expect(state('name').required()).toBe(true);
      expect(state('optional').required()).toBe(false);
    });

    it('checks the range of numbers and the length of strings and lists', () => {
      setUp([
        question('port', {
          type: ChartSchemaType.Int, min: 1, max: 65535, default: 70000,
        }),
        question('code', {
          type: ChartSchemaType.String, min_length: 3, max_length: 4, default: 'ab',
        }),
        question('rows', {
          type: ChartSchemaType.List, min: 1, max: 2, items: [question('row', { type: ChartSchemaType.String })],
        }),
      ]);

      expect(kinds('port')).toEqual(['max']);
      expect(kinds('code')).toEqual(['minLength']);
      expect(kinds('rows')).toEqual(['minLength']);

      state('port').value.set(80);
      state('code').value.set('abcde');
      expect(kinds('port')).toEqual([]);
      expect(kinds('code')).toEqual(['maxLength']);

      state('rows').value.set([{ row: 'a' }, { row: 'b' }]);
      expect(kinds('rows')).toEqual([]);
      state('rows').value.set([{ row: 'a' }, { row: 'b' }, { row: 'c' }]);
      expect(kinds('rows')).toEqual(['maxLength']);
    });

    it('checks URLs, and strings whose default is a crontab', () => {
      setUp([
        question('url', { type: ChartSchemaType.Uri, default: 'nope' }),
        question('schedule', { type: ChartSchemaType.String, default: '0 0 * * *' }),
      ]);
      expect(kinds('url')).toEqual(['pattern']);
      expect(kinds('schedule')).toEqual([]);

      state('url').value.set('https://truenas.com');
      state('schedule').value.set('every day');
      expect(kinds('url')).toEqual([]);
      expect(kinds('schedule')).toEqual(['cron']);
    });

    it('applies inside dicts and list rows, and leaves fields without a question alone', () => {
      const name = question('name', { type: ChartSchemaType.String, required: true });
      setUp([
        question('dict', { type: ChartSchemaType.Dict, attrs: [name] }),
        question('rows', { type: ChartSchemaType.List, items: [name] }),
      ], { config: { rows: ['', 'set'] } });

      expect(kinds('dict', 'name')).toEqual(['required']);
      expect(kinds('rows', 0, 'name')).toEqual(['required']);
      expect(kinds('rows', 1, 'name')).toEqual([]);
      expect(kinds('release_name')).toEqual([]);
    });

    it('follows the questions when they change under the form', () => {
      setUp([question('name', { type: ChartSchemaType.String })]);
      expect(kinds('name')).toEqual([]);

      questions.set([question('name', { type: ChartSchemaType.String, required: true })]);
      expect(kinds('name')).toEqual(['required']);
    });
  });

  describe('show_if', () => {
    const related = [
      question('enabled', { type: ChartSchemaType.Boolean }),
      question('server', { type: ChartSchemaType.String, required: true, show_if: [['enabled', '=', true]] }),
    ];

    it('hides a question while the relation does not hold, and validates it once it does', () => {
      setUp(related);
      expect(state('server').hidden()).toBe(true);
      expect(form().valid()).toBe(true);

      state('enabled').value.set(true);
      expect(state('server').hidden()).toBe(false);
      expect(kinds('server')).toEqual(['required']);
      expect(form().valid()).toBe(false);
    });

    it('refers to the questions of the same dict or row', () => {
      setUp([question('rows', {
        type: ChartSchemaType.List,
        items: [question('row', { type: ChartSchemaType.Dict, attrs: related })],
      })], { config: { rows: [{ enabled: true }, { enabled: false }] } });

      expect(state('rows', 0, 'server').hidden()).toBe(false);
      expect(state('rows', 1, 'server').hidden()).toBe(true);
    });

    it('hides a question that depends on a hidden one', () => {
      setUp([
        ...related,
        question('port', { type: ChartSchemaType.Int, show_if: [['server', '!=', 'x']] }),
      ]);
      expect(state('port').hidden()).toBe(true);

      state('enabled').value.set(true);
      expect(state('port').hidden()).toBe(false);
    });

    it('does not recurse forever when two questions refer to each other', () => {
      setUp([
        question('a', { type: ChartSchemaType.String, show_if: [['b', '=', '']] }),
        question('b', { type: ChartSchemaType.String, show_if: [['a', '=', '']] }),
      ]);

      expect(state('a').hidden()).toBe(false);
      expect(state('b').hidden()).toBe(false);
    });
  });

  describe('locked answers', () => {
    const immutable = question('name', { type: ChartSchemaType.String, immutable: true });

    it('locks an immutable answer only for an installed app', () => {
      setUp([immutable]);
      expect(state('name').disabled()).toBe(false);

      setUp([immutable], { isNew: false });
      expect(state('name').disabled()).toBe(true);
    });

    it('locks the saved rows of an immutable list, but not one the user adds', () => {
      const item = question('name', { type: ChartSchemaType.String });
      setUp([question('rows', { type: ChartSchemaType.List, immutable: true, items: [item] })], {
        isNew: false,
        config: { rows: ['saved'] },
      });
      state('rows').value.update((rows) => [...rows as unknown[], buildAddedListRow([item])]);

      expect(state('rows', 0, 'name').disabled()).toBe(true);
      expect(state('rows', 1, 'name').disabled()).toBe(false);

      state('rows', 1, 'name').value.set('typed');
      expect(state('rows', 1, 'name').disabled()).toBe(false);
    });

    it('locks a question that is never shown, without hiding it from the request', () => {
      setUp([question('uuid', { type: ChartSchemaType.String, hidden: true, show_if: [['name', '=', 'x']] }), immutable]);

      expect(state('uuid').disabled()).toBe(true);
      expect(state('uuid').hidden()).toBe(false);
    });
  });
});
