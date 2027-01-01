import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { applyEach, FieldTree, form, hidden } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import {
  InputType, TnCheckboxComponent, TnFormFieldComponent, TnFormListComponent, TnFormListHarness,
  TnFormListItemComponent, TnInputComponent,
} from '@truenas/ui-components';
import { MockInstance } from 'ng-mocks';
import { of } from 'rxjs';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { CodeEditorLanguage } from 'app/enums/code-editor-language.enum';
import {
  DynamicFormSchemaInput,
  DynamicFormSchemaList,
  DynamicFormSchemaSelect,
  DynamicFormSchemaCheckbox,
  DynamicFormSchemaIpaddr,
  DynamicFormSchemaExplorer,
  DynamicFormSchemaDict,
  DynamicFormSchemaText, AddListItemEvent, DeleteListItemEvent,
} from 'app/interfaces/dynamic-form-schema.interface';
import { Option } from 'app/interfaces/option.interface';
import { IxCodeEditorComponent } from 'app/modules/forms/controls/ix-code-editor/ix-code-editor.component';
import { IxIpInputWithNetmaskComponent } from 'app/modules/forms/controls/ix-ip-input-with-netmask/ix-ip-input-with-netmask.component';
import { IxDynamicFormItemComponent } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form-item/ix-dynamic-form-item.component';
import { DynamicFormTree, DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';
import { requiredAnswer } from 'app/modules/forms/signal-forms/signal-validators';

const inputSchema = {
  controlName: 'input',
  editable: true,
  inputType: 'password',
  required: true,
  title: 'Label Input',
  tooltip: 'Tooltip Input',
  type: 'input',
} as DynamicFormSchemaInput;

const selectSchema = {
  controlName: 'select',
  editable: undefined,
  hideEmpty: true,
  required: true,
  title: 'Label Select',
  tooltip: 'Tooltip Select',
  options: of<Option[]>([]),
  type: 'select',
} as DynamicFormSchemaSelect;

const checkboxSchema = {
  controlName: 'checkbox',
  editable: undefined,
  required: false,
  title: 'Label Checkbox',
  tooltip: 'Tooltip Checkbox',
  type: 'checkbox',
} as DynamicFormSchemaCheckbox;

const ipaddrSchema = {
  controlName: 'ipaddr',
  editable: undefined,
  required: true,
  title: 'Label Ipaddr',
  tooltip: 'Tooltip Ipaddr',
  type: 'ipaddr',
} as DynamicFormSchemaIpaddr;

const explorerSchema = {
  controlName: 'explorer',
  tooltip: 'Tooltip Explorer',
  required: true,
  type: 'explorer',
} as DynamicFormSchemaExplorer;

const listSchema = {
  controlName: 'list',
  title: 'Label List',
  type: 'list',
  items: [
    inputSchema,
    selectSchema,
  ],
  itemsSchema: [],
} as DynamicFormSchemaList;

const dictSchema = {
  controlName: 'dict',
  title: 'Label Dict',
  hidden: false,
  attrs: [
    inputSchema,
    selectSchema,
    checkboxSchema,
  ],
  type: 'dict',
} as DynamicFormSchemaDict;

const textSchema = {
  controlName: 'text',
  editable: true,
  required: true,
  title: 'Label Text',
  placeholder: 'Text placeholder',
  tooltip: 'Tooltip Text',
  language: CodeEditorLanguage.Json,
  type: 'text',
} as DynamicFormSchemaText;

describe('IxDynamicFormItemComponent', () => {
  let spectator: Spectator<IxDynamicFormItemComponent>;
  let loader: HarnessLoader;
  let dynamicForm: DynamicFormTree;
  const hiddenFields = signal<string[]>([]);

  const createComponent = createComponentFactory({
    component: IxDynamicFormItemComponent,
    providers: [
      mockAuth(),
    ],
  });

  beforeEach(() => {
    hiddenFields.set([]);
    const model = signal<DynamicFormValue>({
      dict: { input: '', select: '', checkbox: true },
      input: '',
      select: '',
      checkbox: true,
      ipaddr: '',
      explorer: '',
      list: [{ input: '', select: '' }],
      text: '',
    });
    dynamicForm = TestBed.runInInjectionContext(() => form(model, (path) => {
      applyEach(path, (field) => {
        hidden(field, { when: ({ key }) => hiddenFields().includes(key()) });
        requiredAnswer(field, { when: ({ key }) => ['input', 'ipaddr'].includes(key()) });
      });
    }));
    // TODO: Workaround for https://github.com/help-me-mom/ng-mocks/issues/8634
    MockInstance(IxCodeEditorComponent, 'inputArea', signal({} as ElementRef));
  });

  describe('Component rendering', () => {
    it('renders a "tn-input" when schema with "input" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: inputSchema,
        },
      });
      expect(spectator.query('tn-input')).toBeVisible();
      expect(spectator.query(TnInputComponent)!.required()).toBe(inputSchema.required);
      expect(spectator.query(TnInputComponent)!.inputType()).toBe(InputType.Password);
      expect(spectator.query(TnFormFieldComponent)!.tooltip()).toBe(inputSchema.tooltip);

      expect(spectator.query('tn-input')).not.toBeHidden();
      hiddenFields.set(['input']);
      spectator.detectComponentChanges();
      expect(spectator.query('tn-input')).toBeHidden();
    });

    it('renders an "ix-dynamic-form-item" when schema with "text" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: textSchema,
        },
      });
      expect(spectator.query('ix-code-editor')).toBeVisible();
      // The label row belongs to the wrapping `tn-form-field` now, so `required`/`tooltip` are
      // asserted there rather than on the bare control.
      const textField = spectator.query(TnFormFieldComponent)!;
      expect(textField.required()).toBe(textSchema.required);
      expect(textField.tooltip()).toBe(textSchema.tooltip);
      expect(spectator.query('ix-code-editor')).not.toBeHidden();
      hiddenFields.set(['text']);
      spectator.detectComponentChanges();
      expect(spectator.query('ix-code-editor')).toBeHidden();
    });

    it('renders a "tn-select" when schema with "select" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: selectSchema,
        },
      });
      expect(spectator.query('tn-select')).toBeVisible();
      expect(spectator.query(TnFormFieldComponent)!.required()).toBe(selectSchema.required);
      expect(spectator.query(TnFormFieldComponent)!.tooltip()).toBe(selectSchema.tooltip);

      expect(spectator.query('tn-select')).not.toBeHidden();
      hiddenFields.set(['select']);
      spectator.detectComponentChanges();
      expect(spectator.query('tn-select')).toBeHidden();
    });

    it('renders a "tn-checkbox" when schema with "checkbox" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: checkboxSchema,
        },
      });
      expect(spectator.query('tn-checkbox')).toBeVisible();
      expect(spectator.query(TnCheckboxComponent)!.required()).toBe(checkboxSchema.required);
      expect(spectator.query(TnFormFieldComponent)!.tooltip()).toBe(checkboxSchema.tooltip);

      expect(spectator.query('tn-checkbox')).not.toBeHidden();
      hiddenFields.set(['checkbox']);
      spectator.detectComponentChanges();
      expect(spectator.query('tn-checkbox')).toBeHidden();
    });

    it('renders an "ix-ip-input-with-netmask" when schema with "ipaddr" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: ipaddrSchema,
        },
      });
      expect(spectator.query('ix-ip-input-with-netmask')).toBeVisible();
      // `required` stays on the control as well: it renders the native attribute on the address
      // input, where the field only renders the asterisk.
      expect(spectator.query(IxIpInputWithNetmaskComponent)!.required()).toBe(ipaddrSchema.required);
      const ipField = spectator.query(TnFormFieldComponent)!;
      expect(ipField.required()).toBe(ipaddrSchema.required);
      expect(ipField.tooltip()).toBe(ipaddrSchema.tooltip);

      expect(spectator.query('ix-ip-input-with-netmask')).not.toBeHidden();
      hiddenFields.set(['ipaddr']);
      spectator.detectComponentChanges();
      expect(spectator.query('ix-ip-input-with-netmask')).toBeHidden();
    });

    it('renders a "tn-file-picker" when schema with "explorer" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: explorerSchema,
        },
      });
      expect(spectator.query('tn-file-picker')).toBeVisible();
      const explorerField = spectator.query(TnFormFieldComponent)!;
      expect(explorerField.required()).toBe(explorerSchema.required);
      expect(explorerField.tooltip()).toBe(explorerSchema.tooltip);

      expect(spectator.query('tn-file-picker')).not.toBeHidden();
      hiddenFields.set(['explorer']);
      spectator.detectComponentChanges();
      expect(spectator.query('tn-file-picker')).toBeHidden();
    });

    it('renders a "tn-form-list" when schema with "list" type is supplied', async () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: listSchema,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);
      expect(spectator.query('tn-form-list')).toBeVisible();
      const list = await loader.getHarness(TnFormListHarness);
      expect(await list.getItemCount()).toBe(1);
      expect(spectator.queryAll('ix-dynamic-form-item')).toHaveLength(listSchema.items!.length);
      expect(await list.isEmpty()).toBe(false);
      expect(await list.getLabel()).toBe(listSchema.title);

      expect(spectator.query('tn-form-list')).not.toBeHidden();
      hiddenFields.set(['list']);
      spectator.detectComponentChanges();
      expect(spectator.query('tn-form-list')).toBeHidden();
    });

    it('renders an "ix-dynamic-form-item" when schema with "dict" type is supplied', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: dictSchema,
        },
      });
      expect(spectator.query('.label')).toHaveText('Label Dict');
      expect(spectator.queryAll('ix-dynamic-form-item')).toHaveLength(dictSchema.attrs!.length);
      expect(spectator.queryAll('.dict-attrs.has-title > ix-dynamic-form-item')).toHaveLength(dictSchema.attrs!.length);

      spectator.queryAll(TnFormListItemComponent).forEach((item) => {
        expect(item).not.toBeHidden();
      });

      hiddenFields.set(['dict']);
      spectator.detectComponentChanges();

      spectator.queryAll('ix-dynamic-form-item').forEach((item) => {
        expect(item).toBeHidden();
      });
    });
  });

  describe('Host visibility', () => {
    it('hides its own host while the question is hidden, so it takes no space in a list entry', () => {
      hiddenFields.set(['input']);
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: inputSchema,
        },
      });

      expect(spectator.element).toHaveClass('hidden');

      hiddenFields.set([]);
      spectator.detectChanges();

      expect(spectator.element).not.toHaveClass('hidden');
    });
  });

  describe('Component methods', () => {
    it('emits "addListItem" when "(add)" is emitted by a list control', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: listSchema,
        },
      });

      jest.spyOn(spectator.component.addListItem, 'emit').mockImplementation();
      spectator.query(TnFormListComponent)!.add.emit([]);

      expect(spectator.component.addListItem.emit).toHaveBeenCalledWith({
        list: dynamicForm.list,
        schema: listSchema.itemsSchema,
      });
    });

    it('emits "deleteListItem" when "(delete)" is emitted by a list control', () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: listSchema,
        },
      });

      jest.spyOn(spectator.component.deleteListItem, 'emit').mockImplementation();
      expect(spectator.queryAll(TnFormListItemComponent)).toHaveLength(1);
      spectator.query(TnFormListItemComponent)!.delete.emit();

      expect(spectator.component.deleteListItem.emit).toHaveBeenCalledWith({
        list: dynamicForm.list,
        index: 0,
      });
    });

    it('forwarding "addListItem" event', () => {
      jest.spyOn(spectator.component.addListItem, 'emit').mockImplementation();
      spectator.component.addControlNext({} as AddListItemEvent);
      expect(spectator.component.addListItem.emit).toHaveBeenCalledTimes(1);
    });

    it('forwarding "deleteListItem" event', () => {
      jest.spyOn(spectator.component.deleteListItem, 'emit').mockImplementation();
      spectator.component.removeControlNext({} as DeleteListItemEvent);
      expect(spectator.component.deleteListItem.emit).toHaveBeenCalledTimes(1);
    });
  });

  describe('rows of a list', () => {
    it('follows the rows in the form', async () => {
      spectator = createComponent({
        props: {
          dynamicForm,
          dynamicSchema: listSchema,
        },
      });
      loader = TestbedHarnessEnvironment.loader(spectator.fixture);

      (dynamicForm.list as FieldTree<unknown[]>)().value.update((rows) => [...rows, { input: 'second', select: '' }]);
      spectator.detectChanges();

      expect(await (await loader.getHarness(TnFormListHarness)).getItemCount()).toBe(2);
      expect(spectator.queryAll(TnInputComponent)).toHaveLength(2);
    });
  });
});
