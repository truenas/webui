import { inject } from '@angular/core';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import { containersHelptext } from 'app/helptext/containers/containers';

/** Where a filesystem device is mounted inside the container: an absolute path. An empty value passes. */
export function validateContainerPath(path: SchemaPath<string>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const problem = findContainerPathProblem(value());
    return problem ? { kind: 'containerPath', message: translate.instant(problem) } : null;
  });
}

function findContainerPathProblem(value: string): string | null {
  if (!value) {
    return null; // Left to `required()`.
  }

  // Must start with /
  if (!value.startsWith('/')) {
    return containersHelptext.validators.containerPathMustStartWithSlash;
  }

  // Cannot end with / (unless it's just /)
  if (value.length > 1 && value.endsWith('/')) {
    return containersHelptext.validators.containerPathCannotEndWithSlash;
  }

  // Cannot contain //
  if (value.includes('//')) {
    return containersHelptext.validators.containerPathCannotContainDoubleSlash;
  }

  // Cannot contain braces
  if (value.includes('{') || value.includes('}')) {
    return containersHelptext.validators.targetMustNotContainBraces;
  }

  // Valid path pattern - alphanumeric, underscore, hyphen, dot
  // Split validation to avoid nested quantifiers and prevent ReDoS vulnerability
  const segments = value.slice(1).split('/'); // Remove leading /
  const allValid = segments.every((seg) => /^[a-zA-Z0-9_.-]*$/.test(seg));
  if (!allValid) {
    return containersHelptext.validators.containerPathInvalidCharacters;
  }

  return null;
}

/**
 * The host directory of a filesystem device, which must be inside a pool's mount point. An empty value passes.
 * The form uses `/mnt/` paths, but the API expects them without the `/mnt/` prefix.
 */
export function validatePoolPath(path: SchemaPath<string>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const problem = findPoolPathProblem(value());
    return problem ? { kind: 'poolPath', message: translate.instant(problem) } : null;
  });
}

function findPoolPathProblem(value: string): string | null {
  if (!value) {
    return null; // Left to `required()`.
  }

  if (!value.startsWith('/mnt/')) {
    return containersHelptext.validators.poolPathMustStartWithMnt;
  }

  // Cannot contain braces
  if (value.includes('{') || value.includes('}')) {
    return containersHelptext.validators.sourceMustNotContainBraces;
  }

  return null;
}
