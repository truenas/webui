import { inject } from '@angular/core';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';

/**
 * Whether a share may point at `path`: anything but a pool's root dataset (`/mnt/pool`), unless that path is
 * in `allowedPaths` (the path an edited share already has). An empty path passes; pair it with `required()`.
 */
export function isAllowedSharePath(path: string | string[], allowedPaths: string[] = []): boolean {
  const joinedPath = Array.isArray(path)
    ? path.reduce((prevValue, currentValue) => `${prevValue}/${currentValue}`, '')
    : path;
  if (!joinedPath || allowedPaths.includes(joinedPath)) {
    return true;
  }
  const splitPath = joinedPath.split('/').filter((pathItem) => !!pathItem);
  if (!splitPath.length) {
    return true;
  }
  return !(splitPath[0].includes('mnt') && splitPath.length === 2);
}

/** A share's path may not be a pool's root dataset, except one of `allowedPaths()`. */
export function validateNotRootDataset(path: SchemaPath<string | null>, allowedPaths: () => string[]): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    if (isAllowedSharePath(value() ?? '', allowedPaths())) {
      return null;
    }
    return {
      kind: 'customValidator',
      message: translate.instant('Sharing root datasets is not recommended. Please create a child dataset.'),
    };
  });
}
