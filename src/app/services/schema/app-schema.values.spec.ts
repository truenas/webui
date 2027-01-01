import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { ChartSchemaNode, ChartSchemaNodeConf } from 'app/interfaces/app.interface';
import { buildAddedListRow, buildSchemaValues, isAddedRow } from 'app/services/schema/app-schema.values';

function question(variable: string, schema: Partial<ChartSchemaNodeConf>): ChartSchemaNode {
  return { variable, label: variable, schema } as ChartSchemaNode;
}

describe('app schema values', () => {
  const hosts = question('hosts', {
    type: ChartSchemaType.List,
    default: ['10.0.0.1', '10.0.0.2'],
    items: [question('host', { type: ChartSchemaType.String })],
  });
  const mounts = question('mounts', {
    type: ChartSchemaType.List,
    default: [{ path: '/data' }],
    items: [question('mount', {
      type: ChartSchemaType.Dict,
      attrs: [
        question('path', { type: ChartSchemaType.String }),
        question('read_only', { type: ChartSchemaType.Boolean, default: true }),
      ],
    })],
  });

  it('gives a blank answer to every question, so that each gets a field', () => {
    expect(buildSchemaValues([
      question('text', { type: ChartSchemaType.String }),
      question('number', { type: ChartSchemaType.Int }),
      question('flag', { type: ChartSchemaType.Boolean }),
      question('dict', { type: ChartSchemaType.Dict, attrs: [question('inner', { type: ChartSchemaType.Int })] }),
      question('list', { type: ChartSchemaType.List, items: [] }),
    ], undefined, true)).toEqual({
      text: '', number: null, flag: false, dict: { inner: null }, list: [],
    });
  });

  it('adds one row per default of a list, for plain values and for objects', () => {
    expect(buildSchemaValues([hosts, mounts], undefined, true)).toEqual({
      hosts: [{ host: '10.0.0.1' }, { host: '10.0.0.2' }],
      mounts: [{ path: '/data', read_only: true }],
    });
  });

  it('takes the rows of an installed app from its config, even when there are none', () => {
    expect(buildSchemaValues([hosts, mounts], { hosts: [], mounts: [{ path: '/mnt', read_only: false }] }, false))
      .toEqual({ hosts: [], mounts: [{ path: '/mnt', read_only: false }] });
  });

  it('uses the defaults of a list that the config does not mention', () => {
    const parent = question('parent', { type: ChartSchemaType.Dict, attrs: [hosts] });

    expect(buildSchemaValues([parent], { parent: { other: 'value' } }, true))
      .toEqual({ parent: { hosts: [{ host: '10.0.0.1' }, { host: '10.0.0.2' }] } });
  });

  it('fills a missing answer of an installed app with the default only when the question is hidden', () => {
    expect(buildSchemaValues([
      question('hidden_int', { type: ChartSchemaType.Int, default: 42, hidden: true }),
      question('hidden_bool', { type: ChartSchemaType.Boolean, default: true, hidden: true }),
      question('visible', { type: ChartSchemaType.String, default: 'visible' }),
    ], {}, false)).toEqual({ hidden_int: 42, hidden_bool: true, visible: '' });
  });

  it('turns a saved schedule into a crontab', () => {
    const cron = question('cron', { type: ChartSchemaType.Cron });
    const schedule = {
      minute: '5', hour: '4', dom: '*', month: '*', dow: '1',
    };

    expect(buildSchemaValues([cron], { cron: schedule }, false)).toEqual({ cron: '5 4 * * 1' });
    expect(buildSchemaValues([cron], undefined, true)).toEqual({ cron: '0 0 * * *' });
  });

  it('marks an added row without the mark reaching the request', () => {
    const row = buildAddedListRow([question('host', { type: ChartSchemaType.String, default: 'a' })]);

    expect(isAddedRow(row)).toBe(true);
    expect(isAddedRow({ ...row, host: 'b' })).toBe(true);
    expect(isAddedRow({ host: 'a' })).toBe(false);
    expect(JSON.stringify(row)).toBe('{"host":"a"}');
  });
});
