import { inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  LogicFn, metadata, PathKind, REQUIRED, requiredError, required, SchemaPath, SchemaPathRules, validate, validateAsync,
} from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import ipRegex from 'ip-regex';
import * as isCidr from 'is-cidr';
import {
  catchError, map, Observable, of, shareReplay,
} from 'rxjs';
import { buildNormalizedFileSize } from 'app/helpers/file-size.utils';
import { findInvalidBwlimit } from 'app/modules/forms/ix-forms/validators/bwlimit-validation/bwlimit-validation';
import { isEmailAddress } from 'app/modules/forms/ix-forms/validators/email-validation/email-validation';
import {
  findNamingSchemaProblem,
} from 'app/modules/forms/ix-forms/validators/naming-schema-validation/naming-schema-validation';
import { isPoolRootPath } from 'app/modules/forms/ix-forms/validators/validators';

interface IpAddressOptions {
  /** `true` requires a netmask, `'optional'` takes an address with or without one (`ipv4or6OptionalCidrValidator`). */
  cidr?: boolean | 'optional';
  version?: 4 | 6;
}

/**
 * Signal forms versions of the Reactive validators in `ix-forms/validators`, with the same messages. An empty
 * value passes, so pair them with `required()` where the field must be filled.
 */

/** `rangeValidator`: a whole number from `min` to `max`. */
export function validateRange(path: SchemaPath<number | null>, min: number, max: number): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const number = value();
    if (number === null || number === undefined || (Number.isInteger(number) && number >= min && number <= max)) {
      return null;
    }
    return {
      kind: 'range',
      message: translate.instant('The value is out of range. Enter a value between {min} and {max}.', { min, max }),
    };
  });
}

/**
 * `ipv4or6Validator` (no netmask) or, with `cidr`, `ipv4or6cidrValidator` (`10.0.0.1/24`). With `version`, only
 * that family passes: `ipv4Validator` / `ipv6Validator`, or the CIDR form of that family when `cidr` is set too.
 */
export function validateIpAddress(path: SchemaPath<string | null>, options: IpAddressOptions = {}): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const address = value();
    if (!address) {
      return null;
    }
    return isIpAddress(address, options) ? null : { kind: 'ip2', message: translate.instant('Invalid IP address') };
  });
}

/** The check behind {@link validateIpAddress}, for code that needs it outside a schema. */
export function isIpAddress(value: string, options: IpAddressOptions = {}): boolean {
  if (options.version === 4) {
    return options.cidr ? isCidr.v4(value) : ipRegex.v4({ exact: true }).test(value);
  }
  if (options.version === 6) {
    return options.cidr ? isCidr.v6(value) : ipRegex.v6({ exact: true }).test(value);
  }
  const isAddress = ipRegex({ exact: true, includeBoundaries: true }).test(value);
  if (options.cidr === 'optional') {
    return isAddress || Boolean(isCidr.v4(value)) || Boolean(isCidr.v6(value));
  }
  return options.cidr
    ? isCidr.v4(value) || isCidr.v6(value)
    : isAddress;
}

/**
 * `emailValidator`: the RFC 5322 dot-atom check middleware applies. Angular's `email()` is looser on the domain, so
 * it would let through addresses middleware refuses. The `email` kind gets its message from the app-wide resolver.
 */
export function validateEmail(path: SchemaPath<string>): void {
  validate(path, ({ value }) => {
    const address = value();
    return !address || isEmailAddress(address) ? null : { kind: 'email' };
  });
}

/**
 * The date must be later than now, checked on every validation, so a form left open past the moment still catches
 * it. For an expiry that middleware refuses once it is in the past: a day picked in a date input is local midnight,
 * so today counts as past too. Pair it with a calendar `[min]` of tomorrow (`startOfTomorrow()`).
 */
export function validateFutureDate(path: SchemaPath<Date | null>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const date = value();
    if (!date || date.getTime() > Date.now()) {
      return null;
    }
    return { kind: 'futureDate', message: translate.instant('Pick a date after today.') };
  });
}

/**
 * `required()` for a list field (a multi-select, an ordered listbox). Angular's `required()` counts `''`, `false`
 * and `null` as empty but not `[]`, so on its own it marks the field required and never fails. This keeps the
 * asterisk and adds the missing check, with the same `required` error.
 */
export function requiredList(path: SchemaPath<unknown[]>): void {
  required(path);
  validate(path, ({ value }) => (value().length ? null : requiredError()));
}

/** Whether `Validators.required` counts a value as missing: `null`, `''` or an empty list, but not `false` or `0`. */
export function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
}

/**
 * `Validators.required` for a field whose type is only known at runtime. Angular's `required()` counts `false` as
 * empty, so it would refuse an unticked checkbox, and does not count `[]`. This one accepts any answer, `false`
 * included, with the same `required` error and asterisk.
 */
export function requiredAnswer<TPathKind extends PathKind = PathKind.Root>(
  path: SchemaPath<unknown, SchemaPathRules.Supported, TPathKind>,
  options: { when: LogicFn<unknown, boolean, TPathKind> },
): void {
  metadata(path, REQUIRED, options.when);
  validate(path, (context) => (options.when(context) && isBlank(context.value()) ? requiredError() : null));
}

/**
 * `forbiddenValues`: the value may not be one of `values()`, which is read on every
 * check, so a list that loads later (or changes) applies as soon as it arrives. Same message as the
 * Reactive `forbidden` error. While `caseInsensitive()` holds, names are compared trimmed and lowercased, and the
 * message quotes the name already taken, as `forbiddenValues(values, true)` did.
 */
export function validateNotIn(
  path: SchemaPath<string>,
  values: () => string[],
  options: { caseInsensitive?: () => boolean } = {},
): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const current = value();
    if (!current) {
      return null;
    }
    const taken = options.caseInsensitive?.()
      ? values().find((name) => name.toLowerCase().trim() === current.toLowerCase().trim())
      : values().find((name) => name === current);
    if (taken === undefined) {
      return null;
    }
    return {
      kind: 'forbidden',
      message: translate.instant('The name "{value}" is already in use.', { value: taken }),
    };
  });
}

/**
 * `forbiddenAsyncValues`: {@link validateNotIn} for names that come from a request. `values$` is read once, when the
 * first name needs checking, and the field is pending until it answers. If the names cannot be loaded the check is
 * skipped, and the API refuses a duplicate itself. While `when()` is false nothing is requested or checked.
 */
export function validateNotInAsync(
  path: SchemaPath<string>,
  values$: Observable<string[]>,
  options: { when?: () => boolean } = {},
): void {
  const translate = inject(TranslateService);
  const taken$ = values$.pipe(
    shareReplay({ refCount: false, bufferSize: 1 }),
    catchError((error: unknown) => {
      console.error(error);
      return of([] as string[]);
    }),
  );
  validateAsync(path, {
    params: ({ value }) => (value() && (options.when?.() ?? true) ? value() : undefined),
    factory: (name) => rxResource({
      params: name,
      stream: ({ params }) => taken$.pipe(map((names) => names.includes(params))),
    }),
    onSuccess: (isTaken, { value }) => (isTaken
      ? { kind: 'forbidden', message: translate.instant('The name "{value}" is already in use.', { value: value() }) }
      : null),
    onError: () => null,
  });
}

/**
 * `namingSchemaValidator`: a snapshot naming schema ZFS takes (no `/`, only known strftime specifiers), with
 * the messages the Reactive error keys had.
 */
export function validateNamingSchema(path: SchemaPath<string>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const problem = findNamingSchemaProblem(value());
    if (!problem) {
      return null;
    }
    switch (problem.kind) {
      case 'containsSlash':
        return { kind: problem.kind, message: translate.instant('Forward slashes are not allowed') };
      case 'invalidCharacters':
        return { kind: problem.kind, message: translate.instant('Contains invalid characters') };
      case 'empty':
        return { kind: problem.kind, message: translate.instant('Value cannot be empty or whitespace only') };
      case 'invalidStrftimeSpecifier':
        return {
          kind: problem.kind,
          message: translate.instant('Invalid format specifier: {specifier}', { specifier: problem.specifier }),
        };
      case 'orphanedPercent':
        return { kind: problem.kind, message: translate.instant('Percent sign at end must be escaped as %%') };
      default:
        return null;
    }
  });
}

/** `regexValidator`: a value JavaScript compiles as a regular expression. */
export function validateRegex(path: SchemaPath<string>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const pattern = value();
    if (!pattern) {
      return null;
    }
    try {
      new RegExp(pattern);
      return null;
    } catch {
      return { kind: 'invalidRegex', message: translate.instant('Invalid regular expression') };
    }
  });
}

/**
 * `bwlimitValidator`: every entry is an rclone bandwidth limit (`HH:MM, <rate>`). Same message as the
 * Reactive `invalidRcloneBandwidthLimit` error, naming the first entry that is not.
 */
export function validateBwlimit(path: SchemaPath<string[]>): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const invalid = findInvalidBwlimit(value());
    if (invalid === null) {
      return null;
    }
    return {
      kind: 'invalidRcloneBandwidthLimit',
      message: translate.instant('Invalid Rclone bandwidth limit: {value}', { value: invalid }),
    };
  });
}

/** `FileValidatorService.maxSize`: no picked file may be larger than `maxBytes`. Same message. */
export function validateFileSize(path: SchemaPath<File | File[] | null>, maxBytes: number): void {
  const translate = inject(TranslateService);
  validate(path, ({ value }) => {
    const files = value() ? [value()].flat() : [];
    if (files.every((file) => file.size <= maxBytes)) {
      return null;
    }
    return {
      kind: 'maxFileSize',
      message: translate.instant('Maximum file size is limited to {maxSize}.', {
        maxSize: buildNormalizedFileSize(maxBytes),
      }),
    };
  });
}

/**
 * `validateNotPoolRoot`: not `/mnt` or a pool root like `/mnt/pool`, where middleware will not write an upload or
 * an export. Pass an already translated `message`.
 */
export function validateNotPoolRoot(path: SchemaPath<string>, message: string): void {
  validate(path, ({ value }) => (value()?.trim() && isPoolRootPath(value()) ? { kind: 'poolRoot', message } : null));
}
