import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { isValidCrontab } from 'app/modules/scheduler/utils/is-valid-crontab.utils';

export function cronValidator(): ValidatorFn {
  return (control: AbstractControl<string>): ValidationErrors | null => {
    if (!control.value || control.value === '' || control.value === undefined) {
      return null;
    }

    return isValidCrontab(control.value) ? null : { cron: true };
  };
}
