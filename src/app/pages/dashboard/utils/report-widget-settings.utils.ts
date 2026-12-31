import { effect, untracked } from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { fieldAt } from 'app/modules/forms/signal-forms/signal-forms.utils';
import { WidgetSettingsRef } from 'app/pages/dashboard/types/widget-settings-ref.interface';

/** Errors of a flat form keyed by field name, then by error kind. A valid field has no entry. */
function getFieldErrors(form: FieldTree<object>): Record<string, Record<string, true>> {
  const errorsByField: Record<string, Record<string, true>> = {};
  Object.keys(form().value()).forEach((name) => {
    const errors = fieldAt(form, [name])?.().errors() ?? [];
    if (errors.length) {
      errorsByField[name] = Object.fromEntries(errors.map((error) => [error.kind, true]));
    }
  });
  return errorsByField;
}

/**
 * Keeps the card editor up to date with a card's settings form: its errors, and the settings that `toSettings`
 * builds from its value. While `toSettings` returns `null` (nothing picked yet) only the errors are reported.
 * Call it in an injection context.
 */
export function reportWidgetSettings<Model extends object, Settings>(
  settingsRef: WidgetSettingsRef<Settings>,
  form: FieldTree<Model>,
  toSettings: (value: Model) => Settings | null,
): void {
  effect(() => {
    const settings = toSettings(form().value());
    const errors = getFieldErrors(form as FieldTree<object>);

    untracked(() => {
      if (settings) {
        settingsRef.updateSettings(settings);
      }
      settingsRef.updateValidity(errors);
    });
  });
}
