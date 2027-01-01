import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { createServiceFactory, SpectatorService, mockProvider } from '@ngneat/spectator/jest';
import { Observable } from 'rxjs';
import { ChartSchemaType } from 'app/enums/chart-schema-type.enum';
import { ChartFormValue, ChartSchemaNode } from 'app/interfaces/app.interface';
import {
  DynamicFormSchemaCheckbox,
  DynamicFormSchemaDict,
  DynamicFormSchemaInput,
  DynamicFormSchemaList,
  DynamicFormSchemaIpaddr,
  DynamicFormSchemaCron,
  DynamicFormSchemaUri,
  DynamicWizardSchema,
  DynamicFormSchemaEnum,
} from 'app/interfaces/dynamic-form-schema.interface';
import { HierarchicalObjectMap } from 'app/interfaces/hierarhical-object-map.interface';
import { FilesystemService } from 'app/services/filesystem.service';
import { AppSchemaService } from 'app/services/schema/app-schema.service';

const beforeIntString = [{
  variable: 'variable_dict',
  description: 'Description Dict',
  label: 'Label Dict',
  group: 'Group Dict',
  schema: {
    type: 'dict',
    required: true,
    attrs: [
      {
        variable: 'variable_input_int_with_default',
        label: 'Label Input Int With Default',
        schema: {
          type: 'int',
          default: 9401,
          required: true,
        },
      },
      {
        variable: 'variable_input_string_with_default',
        schema: {
          type: 'string',
          default: 'test input string',
          required: false,
          private: true,
        },
      },
      {
        variable: 'variable_input_int_without_default',
        label: 'Label Input Int Without Default',
        schema: {
          type: 'int',
        },
      },
      {
        variable: 'variable_input_string_without_default',
        label: 'Label Input String Without Default',
        schema: {
          type: 'string',
        },
      },
    ],
  },
}] as ChartSchemaNode[];

const afterIntString = [[{
  attrs: [{
    controlName: 'variable_input_int_with_default',
    inputType: 'number',
    required: true,
    title: 'Label Input Int With Default',
    type: 'input',
    editable: undefined,
    tooltip: undefined,
  }, {
    controlName: 'variable_input_string_with_default',
    inputType: 'password',
    required: false,
    type: 'input',
    editable: undefined,
    title: undefined,
    tooltip: undefined,
  }, {
    controlName: 'variable_input_int_without_default',
    inputType: 'number',
    title: 'Label Input Int Without Default',
    type: 'input',
    editable: undefined,
    required: false,
    tooltip: undefined,
  }, {
    controlName: 'variable_input_string_without_default',
    title: 'Label Input String Without Default',
    type: 'input',
    editable: undefined,
    inputType: undefined,
    required: false,
    tooltip: undefined,
  }] as DynamicFormSchemaInput[],
  controlName: 'variable_dict',
  tooltip: 'Description Dict',
  title: 'Label Dict',
  type: 'dict',
  editable: undefined,
}]] as DynamicFormSchemaDict[][];

const beforeEnum = [{
  variable: 'variable_dict',
  description: 'Description Dict',
  label: 'Label Dict',
  group: 'Group Dict',
  schema: {
    type: 'dict',
    required: true,
    attrs: [
      {
        variable: 'variable_select_int',
        label: 'Label Select Int',
        schema: {
          type: 'int',
          default: 'test1',
          required: true,
          enum: [{ value: 1, description: 'test1' }],
        },
      },
      {
        variable: 'variable_select_string',
        label: 'Label Select String',
        schema: {
          type: 'string',
          default: 1,
          required: false,
          enum: [],
        },
      },
    ],
  },
}] as ChartSchemaNode[];

const afterEnum = [[{
  attrs: [{
    controlName: 'variable_select_int',
    required: true,
    title: 'Label Select Int',
    options: expect.any(Observable),
    type: 'enum',
  }, {
    controlName: 'variable_select_string',
    required: false,
    title: 'Label Select String',
    options: expect.any(Observable),
    type: 'enum',
  }] as DynamicFormSchemaEnum[],
  controlName: 'variable_dict',
  tooltip: 'Description Dict',
  title: 'Label Dict',
  type: 'dict',
}]] as DynamicFormSchemaDict[][];

const beforeBoolean = [{
  variable: 'variable_boolean',
  label: 'Label Boolean',
  schema: {
    type: 'boolean',
  },
}, {
  variable: 'variable_boolean_with_default',
  label: 'Label Boolean With Default',
  schema: {
    type: 'boolean',
    default: true,
  },
}] as ChartSchemaNode[];

const afterBoolean = [[{
  controlName: 'variable_boolean',
  title: 'Label Boolean',
  type: 'checkbox',
  editable: undefined,
  required: false,
  tooltip: undefined,
}], [{
  controlName: 'variable_boolean_with_default',
  title: 'Label Boolean With Default',
  type: 'checkbox',
  editable: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaCheckbox[][];

const beforeUri = [{
  variable: 'variable_uri',
  label: 'Label Uri',
  schema: {
    type: 'uri',
    default: 'https://google.com',
  },
}] as ChartSchemaNode[];

const afterUri = [[{
  controlName: 'variable_uri',
  title: 'Label Uri',
  type: 'uri',
  editable: undefined,
  inputType: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaUri[][];

const beforeCron = [{
  variable: 'variable_cron',
  label: 'Label Cron',
  schema: {
    type: 'cron',
    default: {
      hour: '*',
      minute: '*',
      month: '*',
      dom: '*',
      dow: '*',
    },
  },
}] as ChartSchemaNode[];

const afterCron = [[{
  controlName: 'variable_cron',
  title: 'Label Cron',
  type: 'cron',
  editable: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaCron[][];

const beforePath = [{
  variable: 'variable_path',
  label: 'Label Path',
  schema: {
    type: 'path',
  },
}] as ChartSchemaNode[];

const afterPath = [[{
  controlName: 'variable_path',
  title: 'Label Path',
  type: 'input',
  editable: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaInput[][];

const beforeList = [{
  variable: 'variable_list',
  label: 'Label List',
  schema: {
    type: 'list',
    default: [
      { item_list_1: 'prefilled_1', item_list_2: 2 },
    ],
    items: [
      {
        variable: 'item_list_1',
        label: '',
        schema: {
          type: 'string',
        },
      },
      {
        variable: 'item_list_2',
        label: '',
        schema: {
          type: 'int',
        },
      },
    ],
  },
}] as ChartSchemaNode[];

const afterList = [[{
  controlName: 'variable_list',
  items: [{
    controlName: 'item_list_1',
    title: '',
    type: 'input',
    editable: undefined,
    inputType: undefined,
    required: false,
    tooltip: undefined,
  }, {
    controlName: 'item_list_2',
    inputType: 'number',
    title: '',
    type: 'input',
    editable: undefined,
    required: false,
    tooltip: undefined,
  }],
  itemsSchema: [
    { label: '', schema: { type: 'string' }, variable: 'item_list_1' },
    { label: '', schema: { type: 'int' }, variable: 'item_list_2' },
  ],
  title: 'Label List',
  type: 'list',
  editable: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaList[][];

const beforeIpaddr = [{
  variable: 'staticIP',
  label: 'Static IP',
  schema: {
    type: 'ipaddr',
    cidr: true,
  },
}] as ChartSchemaNode[];

const afterIpaddr = [[{
  controlName: 'staticIP',
  title: 'Static IP',
  type: 'ipaddr',
  editable: undefined,
  required: false,
  tooltip: undefined,
}]] as DynamicFormSchemaIpaddr[][];

const beforeHidden = [{
  variable: 'hidden_field',
  label: 'Hidden Field',
  schema: {
    type: 'string',
    default: 'hidden_field',
    hidden: true,
    show_if: [['if_field', '=', true]],
  },
}] as ChartSchemaNode[];

const afterHidden = [[]] as DynamicFormSchemaIpaddr[][];

describe('AppSchemaService', () => {
  let spectator: SpectatorService<AppSchemaService>;
  let service: AppSchemaService;
  const createService = createServiceFactory({
    service: AppSchemaService,
    providers: [
      mockProvider(FilesystemService),
    ],
  });

  beforeEach(() => {
    spectator = createService();
    service = spectator.service;
  });
  describe('transformNode()', () => {
    beforeIntString.forEach((item, idx) => {
      it('converts schema with "int" and "string" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterIntString[idx]);
      });
    });
    beforeEnum.forEach((item, idx) => {
      it('converts schema with "enum" parameter', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterEnum[idx]);
      });
    });
    beforeBoolean.forEach((item, idx) => {
      it('converts schema with "boolean" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterBoolean[idx]);
      });
    });
    beforePath.forEach((item, idx) => {
      it('converts schema with "path" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterPath[idx]);
      });
    });
    beforeCron.forEach((item, idx) => {
      it('converts schema with "cron" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterCron[idx]);
      });
    });
    beforeUri.forEach((item, idx) => {
      it('converts schema with "uri" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterUri[idx]);
      });
    });
    beforeList.forEach((item, idx) => {
      it('converts schema with "list" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterList[idx]);
      });
    });
    beforeIpaddr.forEach((item, idx) => {
      it('converts schema with "ipaddr" type', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterIpaddr[idx]);
      });
    });
    beforeHidden.forEach((item, idx) => {
      it('converts schema for hidden field', () => {
        const transformed = service.transformNode(item, true, false);
        expect(transformed).toEqual(afterHidden[idx]);
      });
    });
  });
  describe('buildFormValue()', () => {
    it('answers the questions of a new app with the defaults of its schema', () => {
      const value = service.buildFormValue(
        [...beforeIntString, ...beforeBoolean, ...beforeUri, ...beforeCron, ...beforeList, ...beforeHidden],
        { isNew: true },
      );

      expect(value).toEqual({
        variable_dict: {
          variable_input_int_with_default: 9401,
          variable_input_int_without_default: null,
          variable_input_string_with_default: 'test input string',
          variable_input_string_without_default: '',
        },
        variable_boolean: false,
        variable_boolean_with_default: true,
        variable_uri: 'https://google.com',
        variable_cron: '* * * * *',
        variable_list: [{ item_list_1: 'prefilled_1', item_list_2: 2 }],
        hidden_field: 'hidden_field',
      });
    });
  });

  describe('list rows', () => {
    function createList(rows: unknown[]): FieldTree<unknown[]> {
      return TestBed.runInInjectionContext(() => form(signal(rows)));
    }

    it('adds a row holding the defaults of its questions', () => {
      const list = createList([{ item_list_1: 'first', item_list_2: 1 }]);
      const [{ schema: { items } }] = beforeList;

      service.addFormListItem({ list, schema: items! });

      expect(JSON.parse(JSON.stringify(list().value()))).toEqual([
        { item_list_1: 'first', item_list_2: 1 },
        { item_list_1: '', item_list_2: null },
      ]);
      expect(list().dirty()).toBe(true);
    });

    it('deletes a row by its index', () => {
      const list = createList([{ name: 'a' }, { name: 'b' }]);

      service.deleteFormListItem({ list, index: 0 });

      expect(list().value()).toEqual([{ name: 'b' }]);
      expect(list().dirty()).toBe(true);
    });
  });

  describe('serializeFormValue()', () => {
    it('serialization validation', () => {
      expect(service.serializeFormValue(undefined, null)).toBeUndefined();
      expect(service.serializeFormValue(true, null)).toBe(true);
      expect(service.serializeFormValue(1, null)).toBe(1);
      expect(service.serializeFormValue('1', null)).toBe('1');
      expect(service.serializeFormValue('', null)).toBe('');
      expect(service.serializeFormValue('test', null)).toBe('test');
      expect(service.serializeFormValue(12, null)).toBe(12);
      expect(service.serializeFormValue({}, null)).toEqual({});
      expect(service.serializeFormValue([], null)).toEqual([]);
      expect(service.serializeFormValue([{ a: 1 }, { a: 2 }, { a: 3 }], null)).toEqual([1, 2, 3]);
      expect(service.serializeFormValue({ a: 1 }, null)).toEqual({ a: 1 });
      expect(service.serializeFormValue({ a: { b: [{ c: 'test' }] } }, null)).toEqual({ a: { b: ['test'] } });
      expect(service.serializeFormValue({ a: { b: 1 } }, null)).toEqual({ a: { b: 1 } });
      expect(service.serializeFormValue({ a: { c: null, d: 'test' }, b: null }, null)).toEqual({ a: { d: 'test' } });
      expect(service.serializeFormValue({
        commonName: [
          { commonName: [{ entry: 'list of' }] },
          { commonName: [{ entry: 'lists' }, { entry: 'of strings' }] },
          { commonName: [{ number: 5 }] },
        ],
      }, null)).toEqual({ commonName: [['list of'], ['lists', 'of strings'], [5]] });
      expect(service.serializeFormValue({ a: { c: null, d: 'test' }, b: null }, {
        questions: [
          {
            schema: {
              type: ChartSchemaType.Int,
              null: true,
            },
            label: 'c',
            variable: 'c',
          },
          {
            schema: {
              type: ChartSchemaType.Int,
              null: false,
            },
            label: 'b',
            variable: 'b',
          },
        ],
        groups: [],
        portals: {},
      })).toEqual({ a: { c: null, d: 'test' } });
      expect(service.serializeFormValue({
        topContainer: {
          items: [{ itemKey1: 'item-key-1', itemKey2: 'item-key-2' }],
          otherItemsSameNestedName: [
            { items: [{ item: 'same-name-1' }] },
            { items: [{ item: 'same-name-2' }] },
          ],
          otherItemsDifferentNestedName: [{ itemsDifferent: [{ item: 'different-name-1' }, { item: 'different-name-2' }] }],
        },
      }, {
        questions: [
          {
            variable: 'topContainer',
            label: '',
            group: 'Radarr Configuration',
            schema: {
              type: 'dict',
              attrs: [
                {
                  variable: 'items',
                  label: 'Items',
                  schema: {
                    type: 'list',
                    default: [],
                    items: [
                      {
                        variable: 'someEntry',
                        label: 'someEntry',
                        schema: {
                          type: 'dict',
                          attrs: [
                            {
                              variable: 'itemKey1',
                              label: 'itemKey1',
                              schema: {
                                type: 'string',
                                default: '',
                                required: true,
                              },
                            },
                            {
                              variable: 'itemKey2',
                              label: 'itemKey2',
                              schema: {
                                type: 'string',
                                default: '',
                                required: true,
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  variable: 'otherItemsSameNestedName',
                  label: 'otherItemsSameNestedName',
                  schema: {
                    type: 'list',
                    default: [],
                    items: [
                      {
                        variable: 'otherEntry',
                        label: 'otherEntry',
                        schema: {
                          type: 'dict',
                          attrs: [
                            {
                              variable: 'items',
                              label: 'items',
                              schema: {
                                type: 'list',
                                default: [],
                                items: [
                                  {
                                    variable: 'item',
                                    label: 'Item',
                                    schema: {
                                      type: 'string',
                                      default: '',
                                      required: true,
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
                {
                  variable: 'otherItemsDifferentNestedName',
                  label: 'otherItemsDifferentNestedName',
                  schema: {
                    type: 'list',
                    default: [],
                    items: [
                      {
                        variable: 'otherEntry',
                        label: 'otherEntry',
                        schema: {
                          type: 'dict',
                          attrs: [
                            {
                              variable: 'itemsDifferent',
                              label: 'itemsDifferent',
                              schema: {
                                type: 'list',
                                default: [],
                                items: [
                                  {
                                    variable: 'item',
                                    label: 'Item',
                                    schema: {
                                      type: 'string',
                                      default: '',
                                      required: true,
                                    },
                                  },
                                ],
                              },
                            },
                          ],
                        },
                      },
                    ],
                  },
                },
              ],
            },
          },
        ] as ChartSchemaNode[],
        groups: [],
        portals: {},
      })).toStrictEqual({
        topContainer: {
          items: [{ itemKey1: 'item-key-1', itemKey2: 'item-key-2' }],
          otherItemsSameNestedName: [{ items: ['same-name-1'] }, { items: ['same-name-2'] }],
          otherItemsDifferentNestedName: [{ itemsDifferent: ['different-name-1', 'different-name-2'] }],
        },
      });
    });

    it('always serializes dictionaries in lists as objects', () => {
      const nodeSchema = {
        schema: {
          type: 'list',
          items: [
            {
              schema: {
                type: 'dict',
              },
            },
          ],
        },
      } as ChartSchemaNode;

      expect(service.serializeFormValue([{ a: 1 }, { a: 2 }, { a: 3 }], null, nodeSchema))
        .toEqual([{ a: 1 }, { a: 2 }, { a: 3 }]);
    });

    it('serializes multi-key list items as dicts even when schema node is not resolved', () => {
      expect(service.serializeFormValue(
        [{ name: 'net1', containers: [{ name: 'app1' }] }],
        null,
      )).toEqual([{ name: 'net1', containers: ['app1'] }]);
    });

    it('serializes crontab value correctly', () => {
      expect(
        service.serializeFormValue(
          { cron_test: '* * * * *' },
          {
            groups: [],
            portals: {},
            questions: [
              {
                variable: 'cron_test',
                label: 'schedule_cron_type',
                schema: {
                  type: ChartSchemaType.Cron,
                },
              },
            ],
          },
        ),
      ).toEqual({
        cron_test: {
          hour: '*',
          minute: '*',
          month: '*',
          dom: '*',
          dow: '*',
        },
      });
    });
  });

  describe('getSearchOptions()', () => {
    it('get search options from dynamic schema', () => {
      const dinamicSchema = [
        {
          schema: [
            { controlName: 'control_name_1', title: 'Title 1', type: 'input' },
            { controlName: 'control_name_2', title: 'Title 2', type: 'input' },
          ],
        },
        {
          schema: [
            { controlName: 'control_name_3', title: 'Title 3', type: 'input' },
            {
              controlName: 'control_name_4',
              title: 'Title 4',
              type: 'dict',
              attrs: [
                { controlName: 'control_name_5', title: 'Title 5', type: 'input' },
                {
                  controlName: 'control_name_6',
                  title: 'Title 6',
                  type: 'dict',
                  attrs: [{ controlName: 'control_name_7', title: 'Title 7', type: 'input' }],
                },
              ],
            },
          ],
        },
      ] as DynamicWizardSchema[];
      const formValue = {
        control_name_1: '',
        control_name_2: '',
        control_name_3: '',
        control_name_4: { control_name_5: '', control_name_6: { control_name_7: '' } },
      };
      const options = service.getSearchOptions(dinamicSchema, formValue);
      expect(options).toEqual([
        { label: 'Title 1', value: 'control_name_1' },
        { label: 'Title 2', value: 'control_name_2' },
        { label: 'Title 3', value: 'control_name_3' },
        { label: 'Title 5', value: 'control_name_4.control_name_5' },
        { label: 'Title 7', value: 'control_name_4.control_name_6.control_name_7' },
      ]);
    });
  });

  describe('GPU UUID handling for hidden fields', () => {
    const gpuSchemaNode: ChartSchemaNode = {
      variable: 'nvidia_gpu_selection',
      label: 'NVIDIA GPU Selection',
      schema: {
        type: 'dict' as ChartSchemaType.Dict,
        attrs: [
          {
            variable: '0000:17:00.0',
            label: 'GPU 0',
            schema: {
              type: 'dict' as ChartSchemaType.Dict,
              attrs: [
                {
                  variable: 'uuid',
                  label: 'UUID',
                  schema: {
                    type: 'string' as ChartSchemaType.String,
                    default: 'GPU-12345678-1234-1234-1234-123456789012',
                    hidden: true,
                  },
                },
                {
                  variable: 'use_gpu',
                  label: 'Use GPU',
                  schema: {
                    type: 'boolean' as ChartSchemaType.Boolean,
                    default: false,
                  },
                },
              ],
            },
          },
          {
            variable: '0000:65:00.0',
            label: 'GPU 1',
            schema: {
              type: 'dict' as ChartSchemaType.Dict,
              attrs: [
                {
                  variable: 'uuid',
                  label: 'UUID',
                  schema: {
                    type: 'string' as ChartSchemaType.String,
                    default: 'GPU-87654321-4321-4321-4321-210987654321',
                    hidden: true,
                  },
                },
                {
                  variable: 'use_gpu',
                  label: 'Use GPU',
                  schema: {
                    type: 'boolean' as ChartSchemaType.Boolean,
                    default: false,
                  },
                },
              ],
            },
          },
        ],
      },
    };

    it.each([true, false])('keeps the hidden UUIDs in the form value and the request (new app: %s)', (isNew) => {
      const value = service.buildFormValue([gpuSchemaNode], { isNew });
      const serialized = service.serializeFormValue(value as HierarchicalObjectMap<ChartFormValue>, {
        groups: [],
        questions: [gpuSchemaNode],
      });

      const expected = {
        nvidia_gpu_selection: {
          '0000:17:00.0': { uuid: 'GPU-12345678-1234-1234-1234-123456789012', use_gpu: false },
          '0000:65:00.0': { uuid: 'GPU-87654321-4321-4321-4321-210987654321', use_gpu: false },
        },
      };
      expect(value).toEqual(expected);
      expect(serialized).toEqual(expected);
    });
  });
});
