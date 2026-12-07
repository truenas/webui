import { inject } from '@angular/core';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';

/** Whether every entry is one `<property>=<value>` pair with both sides filled. */
export function arePropertyOverridesValid(overrides: string[]): boolean {
  return overrides.every((override) => {
    const parts = override.split('=');
    return Boolean(parts[0] && parts[1]) && parts.length === 2;
  });
}

/** Properties Override takes `<property>=<value>` entries. An empty list passes. */
export function validatePropertiesOverride(path: SchemaPath<string[]>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    if (arePropertyOverridesValid(value())) {
      return null;
    }
    return {
      kind: 'customValidator',
      message: translate.instant('Invalid format. Expected format: <property>=<value>'),
    };
  });
}
