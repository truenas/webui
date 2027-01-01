import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { TnFormSectionComponent } from '@truenas/ui-components';
import { MockComponent } from 'ng-mocks';
import { AddListItemEvent, DeleteListItemEvent, DynamicFormSchema } from 'app/interfaces/dynamic-form-schema.interface';
import { IxDynamicFormItemComponent } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form-item/ix-dynamic-form-item.component';
import { IxDynamicFormComponent } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-form/ix-dynamic-form.component';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';

const dynamicSection = [
  { name: 'section_1', description: '', schema: [{}, {}] },
  { name: 'section_2', description: '', schema: [{}] },
  { name: 'section_3', description: '', schema: [{}, {}, {}] },
  { name: 'section_4', description: '', schema: [{}] },
] as DynamicFormSchema[];

describe('IxDynamicFormComponent', () => {
  let spectator: Spectator<IxDynamicFormComponent>;
  const createComponent = createComponentFactory({
    component: IxDynamicFormComponent,
    imports: [
      MockComponent(IxDynamicFormItemComponent),
      MockComponent(TnFormSectionComponent),
    ],
  });

  beforeEach(() => {
    const dynamicForm = TestBed.runInInjectionContext(() => form(signal<DynamicFormValue>({})));
    spectator = createComponent({
      props: { dynamicForm, dynamicSection },
    });
  });

  describe('Component rendering', () => {
    it('renders a correct number of sections', () => {
      expect(spectator.queryAll('tn-form-section')).toHaveLength(dynamicSection.length);
    });

    it('renders a correct number of dynamic form', () => {
      let dynamicFormsAmount = 0;
      dynamicSection.forEach((section) => dynamicFormsAmount += section.schema.length);

      expect(spectator.queryAll('ix-dynamic-form-item')).toHaveLength(dynamicFormsAmount);
    });
  });

  describe('Component methods', () => {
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
});
