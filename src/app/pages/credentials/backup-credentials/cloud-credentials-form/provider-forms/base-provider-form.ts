import { WritableSignal } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { isNull, isUndefined, omitBy } from 'lodash-es';
import { Observable, of } from 'rxjs';
import { helptextSystemCloudcredentials as helptext } from 'app/helptext/system/cloud-credentials';
import { SomeProviderAttributes } from 'app/interfaces/cloudsync-credential.interface';
import { CloudSyncProvider } from 'app/interfaces/cloudsync-provider.interface';
import { activeValue, patchModelValue, toFormModel } from 'app/modules/forms/signal-forms/signal-forms.utils';

/**
 * What the cloud credentials form uses of a provider sub-form. The subclasses' field trees are typed by their own
 * models, which a common base type cannot hold, so the parent and the provider map go through this instead.
 */
export interface CloudProviderForm {
  provider: CloudSyncProvider;
  beforeSubmit(): Observable<unknown>;
  getSubmitAttributes(): SomeProviderAttributes;
  setValues(values: SomeProviderAttributes): void;
  isValid(): boolean;
  isDirty(): boolean;
}

/** A provider's part of the cloud credentials form, rendered by the parent for the selected provider. */
export abstract class BaseProviderFormComponent<M extends object> implements CloudProviderForm {
  provider: CloudSyncProvider;
  protected abstract readonly model: WritableSignal<M>;
  protected abstract readonly form: FieldTree<M>;

  readonly helptext = helptext;

  /**
   * Override in child class to do async data preparation.
   *
   * TODO: Only exists to allow for 'Generate New' private key option in SFTP form.
   * TODO: Consider making this functionality part of the private key select.
   */
  beforeSubmit(): Observable<unknown> {
    return of([]);
  }

  getSubmitAttributes(): SomeProviderAttributes {
    return omitBy(activeValue(this.form), isNull) as SomeProviderAttributes;
  }

  /**
   * Lays saved attributes over the form, like `FormGroup.patchValue`: keys the form has no field for are
   * ignored. `undefined` leaves a field alone, because a signal form has no field for an undefined key.
   */
  setValues(values: SomeProviderAttributes): void {
    const patch = omitBy(toFormModel(values), isUndefined);
    this.model.update((current) => patchModelValue(current, patch));
  }

  isValid(): boolean {
    return this.form().valid();
  }

  isDirty(): boolean {
    return this.form().dirty();
  }
}
