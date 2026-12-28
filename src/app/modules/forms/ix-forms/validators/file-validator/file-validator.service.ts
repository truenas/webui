import { Injectable, inject } from '@angular/core';
import { FormControl, ValidationErrors } from '@angular/forms';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import { FileSystemItem } from '@truenas/ui-components';
import { DefaultValidationError } from 'app/enums/default-validation-error.enum';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { ixManualValidateErrorKey } from 'app/modules/forms/ix-forms/manual-validate-error.constants';

/**
 * Whether `path` is an item picked from the listing that is not a file (a directory or a dataset).
 *
 * An empty path is *technically* invalid, but passes here: `required()` catches it. A path the user typed
 * (not the last one picked) passes too: whether it exists can't be checked without API calls, and the
 * backend catches it.
 */
function isNonFileSelection(path: string, selectedItem: FileSystemItem | null): boolean {
  return path !== '' && path === selectedItem?.path && selectedItem.type !== 'file';
}

@Injectable({
  providedIn: 'root',
})
export class FileValidatorService {
  private translate = inject(TranslateService);

  /**
   * Signal forms rule that, given a function to retrieve the item last picked in a `tn-file-picker` (like a
   * signal fed from its `itemSelectionChange`, with `path` in the form's value space), ensures a *file* is
   * selected. This is used specifically when something like a directory *must not* be selected. Call it
   * inside a `form()` schema; the error's `selectionMustBeFile` kind gets its message from the app-wide resolver.
   */
  validateFileIsSelected(path: SchemaPath<string>, getSelectedItem: () => FileSystemItem | null): void {
    validate(path, ({ value }) => (
      isNonFileSelection(value(), getSelectedItem()) ? { kind: DefaultValidationError.SelectionMustBeFile } : null
    ));
  }

  /**
   * Accepts either shape a file control can hold: the legacy file input always stored a `File[]`,
   * `tn-file-input` in single mode stores one `File`.
   */
  maxSize(maxSizeInBytes: number) {
    return (control: FormControl<File | File[] | null>): ValidationErrors | null => {
      const value = control.value;
      const files = value ? [value].flat() : [];
      if (!files.length) {
        return null;
      }

      for (const file of files) {
        if (file.size > maxSizeInBytes) {
          return {
            [ixManualValidateErrorKey]: {
              message: this.translate.instant(
                'Maximum file size is limited to {maxSize}.',
                { maxSize: buildNormalizedFileSize(maxSizeInBytes) },
              ),
            },
          };
        }
      }
      return null;
    };
  }
}
