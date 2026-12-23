import { AbstractControl } from '@angular/forms';
import { createServiceFactory } from '@ngneat/spectator/jest';
import { TranslateService } from '@ngx-translate/core';
import { nameValidatorInvalidMessage } from 'app/constants/name-validator.constant';
import { FormSubmitEvent } from 'app/modules/forms/ix-forms/components/ix-form/ix-form.component';
import { IxValidatorsService } from 'app/modules/forms/ix-forms/services/ix-validators.service';
import { ApiService } from 'app/modules/websocket/api.service';
import { getBootenvFormConfig, BootenvFormValues } from 'app/pages/system/bootenv/bootenv-form/bootenv.form-config';

describe('getBootenvFormConfig', () => {
  const allValues = { source: 'original', target: 'cloned' } as BootenvFormValues;

  const api = { call: jest.fn(() => undefined) } as unknown as ApiService;
  const translate = { instant: (key: string) => key } as TranslateService;

  const createValidators = createServiceFactory({ service: IxValidatorsService });
  let validators: IxValidatorsService;

  beforeEach(() => {
    jest.clearAllMocks();
    validators = createValidators().service;
  });

  it('builds a clone request scoped to the source boot environment', () => {
    const definition = getBootenvFormConfig(api, translate, validators, 'original');
    definition.submit({
      isEdit: false,
      allValues,
      changedValues: allValues,
    } as FormSubmitEvent<BootenvFormValues>);

    expect(api.call).toHaveBeenCalledWith('boot.environment.clone', [
      { id: 'original', target: 'cloned' },
    ]);
  });

  it('says which characters a boot environment name may use', () => {
    const definition = getBootenvFormConfig(api, translate, validators, 'original');
    const validate = definition.sections?.[0].fields.find((field) => field.name === 'target')?.validators?.[0];

    ['my be', 'a,b', 'a[1]', 'é', '.', '..'].forEach((value) => {
      expect(validate({ value } as AbstractControl)).toEqual({
        pattern: { message: nameValidatorInvalidMessage },
      });
    });
    expect(validate({ value: 'my-be' } as AbstractControl)).toBeNull();
    expect(validate({ value: 'be:1.x' } as AbstractControl)).toBeNull();
  });
});
