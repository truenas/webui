import { inject } from '@angular/core';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';

/**
 * Several picked directories are sent as one parent and an include list, so they must share a parent.
 * Shared by the Cloud Sync form and the Cloud Sync wizard.
 */
export function validateSameParent(path: SchemaPath<string[]>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const sources = value();
    if (!Array.isArray(sources) || !sources.length) {
      return null;
    }

    const parents = sources.map((source) => source.split('/').slice(0, -1).join('/'));
    if (parents.every((parent) => parent === parents[0])) {
      return null;
    }

    return {
      kind: 'misMatchDirectories',
      message: translate.instant(
        'All selected directories must be at the same level, i.e., must have the same parent directory.',
      ),
    };
  });
}
