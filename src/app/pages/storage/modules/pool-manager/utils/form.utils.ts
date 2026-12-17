import {
  effect, Injector, Signal, untracked, WritableSignal,
} from '@angular/core';
import { FormControl } from '@angular/forms';
import { isEqual } from 'lodash-es';
import { Option } from 'app/interfaces/option.interface';
import { IxSimpleChanges } from 'app/interfaces/simple-changes.interface';

export function unsetControlIfNoMatchingOption(
  control: FormControl<unknown>,
  options: Option<unknown>[],
): void {
  const currentValue = control.value;
  const hasMatchingOption = options.some((option) => option.value === currentValue);
  if (!hasMatchingOption) {
    setValueIfNotSame(control, null);
  }
}

export function setValueIfNotSame(
  control: FormControl<unknown>,
  value: unknown,
): void {
  if (control.value === value) {
    return;
  }

  control.setValue(value);
}

/**
 * `setValueIfNotSame` for a signal form model: writes `value` to `key` unless it already holds it, so an
 * unchanged field does not count as a change for {@link watchModel}.
 */
export function setModelValueIfNotSame<T, K extends keyof T>(model: WritableSignal<T>, key: K, value: T[K]): void {
  if (untracked(model)[key] === value) {
    return;
  }

  model.update((current) => ({ ...current, [key]: value }));
}

/**
 * `unsetControlIfNoMatchingOption` for a signal form model: blanks `key` when none of `options` holds its value.
 */
export function unsetModelValueIfNoMatchingOption<T, K extends keyof T>(
  model: WritableSignal<T>,
  key: K,
  options: Option<unknown>[],
): void {
  const currentValue = untracked(model)[key];
  if (!options.some((option) => option.value === currentValue)) {
    setModelValueIfNotSame(model, key, null as T[K]);
  }
}

/**
 * The signal form stand-in for `form.valueChanges`: calls `onChange` with the model and the value it last saw
 * whenever the model changes, but not for the value it starts with. Writes made in `onChange` come back as the
 * next call's changes. Call it in an injection context, or pass an injector.
 */
export function watchModel<T>(
  model: Signal<T>,
  onChange: (value: T, previous: T) => void,
  options: { injector?: Injector } = {},
): void {
  let previous = untracked(model);
  effect(() => {
    const value = model();
    untracked(() => {
      if (value === previous) {
        return;
      }
      const last = previous;
      previous = value;
      onChange(value, last);
    });
  }, { injector: options.injector });
}

export function hasDeepChanges<T>(
  changes: IxSimpleChanges<T>,
  key: keyof T,
): boolean {
  return changes[key]?.currentValue
    && !isEqual(changes[key].currentValue, changes[key].previousValue);
}
