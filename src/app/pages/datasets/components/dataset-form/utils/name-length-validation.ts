import { inject } from '@angular/core';
import {
  maxLengthError, SchemaPath, validate,
} from '@angular/forms/signals';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService } from '@ngx-translate/core';
import { maxDatasetPath } from 'app/constants/dataset.constants';

/**
 * Whether `name` fits under `parentPath` within the dataset path limit, and the error it gets when not. An
 * empty name or parent passes.
 */
export function datasetNameLengthError(
  name: string,
  parentPath: string,
  translate: TranslateService,
): ReturnType<typeof maxLengthError> | null {
  if (!name || !parentPath) {
    return null;
  }

  // The name's share of the `<parent>/<name>` budget after the parent and separator, under the same
  // `>=` boundary as the other path checks. It's quoted in the maxlength message, so it must match
  // what's enforced (`maxDatasetPath - parentPath.length` overstated it by two).
  const maxNameLength = Math.max(0, maxDatasetPath - parentPath.length - 2);

  if (name.length <= maxNameLength) {
    return null;
  }

  if (maxNameLength === 0) {
    // With no budget left, say so instead of "no more than 0". The quoted limit is `maxDatasetPath - 1`,
    // the longest path that passes `>=`.
    return maxLengthError(0, {
      message: translate.instant(
        T('The parent path is too long to fit a dataset name under it: a dataset path can be at most {max} characters.'),
        { max: maxDatasetPath - 1 },
      ),
    });
  }

  return maxLengthError(maxNameLength);
}

/** A dataset or zvol name must keep `<parent>/<name>` within the dataset path limit. */
export function validateDatasetNameLength(path: SchemaPath<string>, parentPath: () => string): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => datasetNameLengthError(value(), parentPath(), translate));
}
