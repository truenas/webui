import {
  ApplicationRef, Injector, runInInjectionContext, signal,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { Observable, Subject, throwError } from 'rxjs';
import {
  requiredAnswer, requiredList, validateBwlimit, validateEmail, validateFileSize, validateFutureDate, validateIpAddress,
  validateNamingSchema, validateNotIn, validateNotInAsync, validateNotPoolRoot, validateRange, validateRegex,
} from 'app/modules/forms/signal-forms/signal-validators';

interface Model {
  tag: number | null;
  ip: string;
  cidr: string;
  optionalCidr: string;
  v4: string;
  v6: string;
  v4cidr: string;
  email: string;
  ports: string[];
  name: string;
  schema: string;
  regex: string;
  limits: string[];
  expiresAt: Date | null;
  file: File | null;
  uploadPath: string;
}

describe('signal validators', () => {
  const takenNames = signal<string[]>([]);

  function createForm(value: Partial<Model> = {}): FieldTree<Model> {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    return runInInjectionContext(TestBed.inject(Injector), () => build(value));
  }

  function build(value: Partial<Model>): FieldTree<Model> {
    const model = signal<Model>({
      tag: null,
      ip: '',
      cidr: '',
      optionalCidr: '',
      v4: '',
      v6: '',
      v4cidr: '',
      email: '',
      ports: [],
      name: '',
      schema: '',
      regex: '',
      limits: [],
      expiresAt: null,
      file: null,
      uploadPath: '',
      ...value,
    });
    return form(model, (path) => {
      validateNotPoolRoot(path.uploadPath, 'Pick a dataset.');
      validateRange(path.tag, 1, 4094);
      validateIpAddress(path.ip);
      validateIpAddress(path.cidr, { cidr: true });
      validateIpAddress(path.optionalCidr, { cidr: 'optional' });
      validateIpAddress(path.v4, { version: 4 });
      validateIpAddress(path.v6, { version: 6 });
      validateIpAddress(path.v4cidr, { version: 4, cidr: true });
      validateEmail(path.email);
      requiredList(path.ports);
      validateNotIn(path.name, () => takenNames());
      validateNamingSchema(path.schema);
      validateRegex(path.regex);
      validateBwlimit(path.limits);
      validateFutureDate(path.expiresAt);
      validateFileSize(path.file, 1024);
    });
  }

  function kinds(field: () => { errors: () => { kind: string }[] }): string[] {
    return field().errors().map((error) => error.kind);
  }

  it('passes empty values except an empty required list', () => {
    const tree = createForm();

    expect(kinds(tree.tag)).toEqual([]);
    expect(kinds(tree.ip)).toEqual([]);
    expect(kinds(tree.cidr)).toEqual([]);
    expect(kinds(tree.ports)).toEqual(['required']);
    expect(tree.ports().required()).toBe(true);
  });

  it('requires an answer of an unknown type, counting false and 0 as one', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const isNeeded = signal(true);
    const answer = TestBed.runInInjectionContext(() => form(signal<{ value: unknown }>({ value: '' }), (path) => {
      requiredAnswer(path.value, { when: () => isNeeded() });
    })).value as FieldTree<unknown>;

    ['', null, []].forEach((blank) => {
      answer().value.set(blank);
      expect(kinds(answer)).toEqual(['required']);
    });
    [false, 0, 'a', ['a']].forEach((given) => {
      answer().value.set(given);
      expect(kinds(answer)).toEqual([]);
    });
    expect(answer().required()).toBe(true);

    answer().value.set('');
    isNeeded.set(false);
    expect(kinds(answer)).toEqual([]);
    expect(answer().required()).toBe(false);
  });

  it('checks a whole number in range', () => {
    const tree = createForm({ tag: 4095 });
    expect(tree.tag().errors()).toEqual([
      expect.objectContaining({
        kind: 'range',
        message: 'The value is out of range. Enter a value between {min} and {max}.',
      }),
    ]);

    tree.tag().value.set(1.5);
    expect(kinds(tree.tag)).toEqual(['range']);

    tree.tag().value.set(4094);
    expect(kinds(tree.tag)).toEqual([]);
  });

  it('checks an IP address with or without a netmask', () => {
    const tree = createForm({ ip: '10.0.0.1/24', cidr: '10.0.0.1' });
    expect(kinds(tree.ip)).toEqual(['ip2']);
    expect(kinds(tree.cidr)).toEqual(['ip2']);

    tree.ip().value.set('fe80::1');
    tree.cidr().value.set('fe80::1/64');
    expect(kinds(tree.ip)).toEqual([]);
    expect(kinds(tree.cidr)).toEqual([]);
  });

  it('takes an IP address with or without a netmask when the netmask is optional', () => {
    const tree = createForm({ optionalCidr: '192.0.2.300' });
    expect(kinds(tree.optionalCidr)).toEqual(['ip2']);

    tree.optionalCidr().value.set('10.0.0.1');
    expect(kinds(tree.optionalCidr)).toEqual([]);

    tree.optionalCidr().value.set('10.0.0.0/24');
    expect(kinds(tree.optionalCidr)).toEqual([]);

    tree.optionalCidr().value.set('fe80::/64');
    expect(kinds(tree.optionalCidr)).toEqual([]);
  });

  it('checks one IP family when a version is given', () => {
    const tree = createForm({ v4: 'fe80::1', v6: '10.0.0.1' });
    expect(kinds(tree.v4)).toEqual(['ip2']);
    expect(kinds(tree.v6)).toEqual(['ip2']);

    tree.v4().value.set('10.0.0.1');
    tree.v6().value.set('fe80::1');
    expect(kinds(tree.v4)).toEqual([]);
    expect(kinds(tree.v6)).toEqual([]);
  });

  it('checks a netmask of one IP family when both version and cidr are given', () => {
    const tree = createForm({ v4cidr: 'fe80::1/64' });
    expect(kinds(tree.v4cidr)).toEqual(['ip2']);

    tree.v4cidr().value.set('10.0.0.1');
    expect(kinds(tree.v4cidr)).toEqual(['ip2']);

    tree.v4cidr().value.set('10.0.0.0/24');
    expect(kinds(tree.v4cidr)).toEqual([]);
  });

  it('checks an email address the way middleware does', () => {
    const tree = createForm({ email: 'root@localhost' });
    expect(kinds(tree.email)).toEqual(['email']);

    tree.email().value.set("o'brien+nas@example.com");
    expect(kinds(tree.email)).toEqual([]);
  });

  it('accepts a list with an item', () => {
    const tree = createForm({ ports: ['enp0s3'] });
    expect(kinds(tree.ports)).toEqual([]);
  });

  it('refuses a value from the forbidden list, read on every check', () => {
    takenNames.set([]);
    const tree = createForm({ name: 'backup' });
    expect(kinds(tree.name)).toEqual([]);

    takenNames.set(['backup']);
    expect(tree.name().errors()).toEqual([
      expect.objectContaining({ kind: 'forbidden' }),
    ]);

    tree.name().value.set('');
    expect(kinds(tree.name)).toEqual([]);
  });

  it('compares names regardless of case while caseInsensitive holds, quoting the name already taken', () => {
    const caseInsensitive = signal(false);
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const instant = jest.spyOn(TestBed.inject(TranslateService), 'instant');
    const tree = runInInjectionContext(TestBed.inject(Injector), () => {
      return form(signal({ name: ' backup' }), (path) => {
        validateNotIn(path.name, () => ['Backup'], { caseInsensitive: () => caseInsensitive() });
      });
    });
    expect(kinds(tree.name)).toEqual([]);

    caseInsensitive.set(true);
    expect(kinds(tree.name)).toEqual(['forbidden']);
    expect(instant).toHaveBeenCalledWith('The name "{value}" is already in use.', { value: 'Backup' });
  });

  it('checks a snapshot naming schema, with the message for each problem', () => {
    const tree = createForm({ schema: 'auto-%Y-%m-%d_%H-%M' });
    expect(kinds(tree.schema)).toEqual([]);

    const messages: Record<string, string> = {
      'auto/%Y': 'Forward slashes are not allowed',
      'auto<%Y': 'Contains invalid characters',
      '   ': 'Value cannot be empty or whitespace only',
      'auto-%Q': 'Invalid format specifier: {specifier}',
      'auto-%Y%': 'Percent sign at end must be escaped as %%',
    };
    Object.entries(messages).forEach(([schema, message]) => {
      tree.schema().value.set(schema);
      expect(tree.schema().errors()).toEqual([expect.objectContaining({ message })]);
    });

    tree.schema().value.set('');
    expect(kinds(tree.schema)).toEqual([]);
  });

  it('checks a regular expression compiles', () => {
    const tree = createForm({ regex: 'auto-.*' });
    expect(kinds(tree.regex)).toEqual([]);

    tree.regex().value.set('auto-(');
    expect(tree.regex().errors()).toEqual([
      expect.objectContaining({ kind: 'invalidRegex', message: 'Invalid regular expression' }),
    ]);
  });

  it('checks that every entry is an rclone bandwidth limit', () => {
    const tree = createForm({ limits: ['9:00', '12:30, 2048', '15:00, off'] });
    expect(kinds(tree.limits)).toEqual([]);

    tree.limits().value.set(['9:00, 512', '25:00, 1']);
    expect(kinds(tree.limits)).toEqual(['invalidRcloneBandwidthLimit']);

    tree.limits().value.set(['12:00, 1o0']);
    expect(kinds(tree.limits)).toEqual(['invalidRcloneBandwidthLimit']);
  });

  it('refuses a file larger than the limit', () => {
    const tree = createForm({ file: new File(['x'.repeat(1024)], 'small.keytab') });
    expect(kinds(tree.file)).toEqual([]);

    tree.file().value.set(new File(['x'.repeat(1025)], 'big.keytab'));
    expect(kinds(tree.file)).toEqual(['maxFileSize']);
  });

  it('validateNotPoolRoot refuses /mnt and a pool root, and passes an empty path and a dataset', () => {
    const tree = createForm();
    expect(kinds(tree.uploadPath)).toEqual([]);

    ['/mnt', '/mnt/', '/mnt/tank', '/mnt/tank/'].forEach((path) => {
      tree.uploadPath().value.set(path);
      expect(tree.uploadPath().errors()).toEqual([
        expect.objectContaining({ kind: 'poolRoot', message: 'Pick a dataset.' }),
      ]);
    });

    tree.uploadPath().value.set('/mnt/tank/isos');
    expect(kinds(tree.uploadPath)).toEqual([]);
  });

  describe('validateFutureDate', () => {
    beforeEach(() => jest.useFakeTimers({ now: new Date(2026, 11, 15, 14, 30) }));
    afterEach(() => jest.useRealTimers());

    it('passes an empty date and a date later than now', () => {
      const tree = createForm();
      expect(kinds(tree.expiresAt)).toEqual([]);

      tree.expiresAt().value.set(new Date(2026, 11, 16));
      expect(kinds(tree.expiresAt)).toEqual([]);
    });

    it('refuses a past date, and today, which a picked day makes midnight', () => {
      const tree = createForm({ expiresAt: new Date(2026, 11, 10) });
      expect(tree.expiresAt().errors()).toEqual([
        expect.objectContaining({ kind: 'futureDate', message: 'Pick a date after today.' }),
      ]);

      tree.expiresAt().value.set(new Date(2026, 11, 15));
      expect(kinds(tree.expiresAt)).toEqual(['futureDate']);
    });
  });

  describe('validateNotInAsync', () => {
    function createNameForm(
      names$: Observable<string[]>,
      options: { when?: () => boolean } = {},
    ): FieldTree<{ name: string }> {
      TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
      return runInInjectionContext(TestBed.inject(Injector), () => form(
        signal({ name: '' }),
        (path) => validateNotInAsync(path.name, names$, options),
      ));
    }

    it('requests the names once, for the first value, and refuses the ones taken', async () => {
      const names$ = new Subject<string[]>();
      const tree = createNameForm(names$);
      TestBed.tick();
      expect(names$.observed).toBe(false);

      tree.name().value.set('taken');
      TestBed.tick();
      expect(names$.observed).toBe(true);
      expect(tree.name().pending()).toBe(true);
      expect(tree.name().invalid()).toBe(false);

      names$.next(['taken']);
      names$.complete();
      await TestBed.inject(ApplicationRef).whenStable();
      expect(tree.name().errors()).toEqual([
        expect.objectContaining({ kind: 'forbidden', message: 'The name "{value}" is already in use.' }),
      ]);

      tree.name().value.set('free');
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      expect(tree.name().valid()).toBe(true);
    });

    it('skips the check when the names cannot be loaded', async () => {
      jest.spyOn(console, 'error').mockImplementation();
      const tree = createNameForm(throwError(() => new Error('offline')));
      tree.name().value.set('any');
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();

      expect(tree.name().valid()).toBe(true);
    });

    it('requests nothing while it does not apply', () => {
      const names$ = new Subject<string[]>();
      const tree = createNameForm(names$, { when: () => false });
      tree.name().value.set('taken');
      TestBed.tick();

      expect(names$.observed).toBe(false);
      expect(tree.name().valid()).toBe(true);
    });
  });
});
