import { inject } from '@angular/core';
import { SchemaPath, validate } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';

/** A sudo command list's rule: every command is an absolute path. An empty list passes. */
export function validateSudoCommands(path: SchemaPath<string[]>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const commands = value();
    if (!Array.isArray(commands) || commands.every((command) => typeof command === 'string' && command.startsWith('/'))) {
      return null;
    }
    return { kind: 'sudoCommands', message: translate.instant('Each command must start with \'/\'') };
  });
}
