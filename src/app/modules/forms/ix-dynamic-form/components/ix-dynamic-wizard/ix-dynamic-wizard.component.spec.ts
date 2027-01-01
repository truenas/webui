import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import {
  AddListItemEvent,
  DeleteListItemEvent,
  DynamicWizardSchema,
} from 'app/interfaces/dynamic-form-schema.interface';
import { IxDynamicWizardComponent } from 'app/modules/forms/ix-dynamic-form/components/ix-dynamic-wizard/ix-dynamic-wizard.component';
import { DynamicFormValue } from 'app/modules/forms/ix-dynamic-form/dynamic-form.types';

const dynamicSection = [
  { name: 'section_1', description: '', schema: [{}, {}] },
  { name: 'section_2', description: '', schema: [{}] },
  { name: 'section_3', description: '', schema: [{}, {}, {}] },
  { name: 'section_4', description: '', schema: [{}] },
] as DynamicWizardSchema[];

describe('IxDynamicWizardComponent', () => {
  let spectator: Spectator<IxDynamicWizardComponent>;
  const createComponent = createComponentFactory({
    component: IxDynamicWizardComponent,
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
