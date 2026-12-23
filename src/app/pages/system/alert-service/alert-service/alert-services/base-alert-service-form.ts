import { WritableSignal } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { isUndefined, omitBy } from 'lodash-es';
import { helptextAlertService } from 'app/helptext/system/alert-service';
import { AlertServiceEdit } from 'app/interfaces/alert-service.interface';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';

type AlertServiceAttributes = AlertServiceEdit['attributes'];

/**
 * What the alert service form uses of a per-type settings form. The subclasses' field trees are typed by their own
 * models, which a common base type cannot hold, so the parent and the type map go through this instead.
 */
export interface AlertServiceSettingsForm {
  setValues(values: AlertServiceAttributes): void;
  getSubmitAttributes(): AlertServiceAttributes;
  isValid(): boolean;
  isDirty(): boolean;
}

/** An alert service type's part of the alert service form, rendered by the parent for the selected type. */
export abstract class BaseAlertServiceForm<M extends object> implements AlertServiceSettingsForm {
  protected abstract readonly model: WritableSignal<M>;
  protected abstract readonly form: FieldTree<M>;

  readonly helptext = helptextAlertService;

  /**
   * Lays saved attributes over the form, like `FormGroup.patchValue`: keys the form has no field for (`type`) are
   * ignored. `undefined` leaves a field alone, because a signal form has no field for an undefined key.
   */
  setValues(values: AlertServiceAttributes): void {
    const patch = omitBy(toFormModel(values), isUndefined);
    this.model.update((current) => patchModelValue(current, patch));
  }

  getSubmitAttributes(): AlertServiceAttributes {
    return { ...activeValue(this.form) } as AlertServiceAttributes;
  }

  isValid(): boolean {
    return this.form().valid();
  }

  isDirty(): boolean {
    return this.form().dirty();
  }
}
