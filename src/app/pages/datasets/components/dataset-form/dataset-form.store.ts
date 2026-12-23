import { Injectable } from '@angular/core';
import { patchState, signalState } from '@ngrx/signals';

interface DatasetFormState {
  /** ACL Type is locked when there is no parent: a pool's root dataset. */
  aclTypeDisabled: boolean;
  /** ACL Mode follows the ACL Type and the SMB preset; see `OtherOptionsSectionComponent`. */
  aclModeDisabled: boolean;
  /** Case Sensitivity is fixed on edit and by the SMB preset. */
  caseSensitivityDisabled: boolean;
}

/**
 * UI state the dataset form's rules need from Other Options. The host's `form()` is built before the
 * section exists, so the section writes these and the host's schema reads them.
 */
@Injectable()
export class DatasetFormStore {
  readonly state = signalState<DatasetFormState>({
    aclTypeDisabled: false,
    aclModeDisabled: false,
    caseSensitivityDisabled: false,
  });

  set(patch: Partial<DatasetFormState>): void {
    patchState(this.state, patch);
  }
}
