import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, SchemaPath } from '@angular/forms/signals';
import { TranslateModule } from '@ngx-translate/core';
import {
  validateContainerPath,
  validatePoolPath,
} from './storage-device-validators';

describe('Storage Device Validators', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
  });

  /** What `rule` reports for `value`, as the reactive validators did: `null` when it is accepted. */
  function check(rule: (path: SchemaPath<string>) => void, value: string | null): { kind: string } | null {
    return runInInjectionContext(TestBed.inject(Injector), () => {
      const field = form(signal({ path: value as string }), (model) => rule(model.path));
      return field.path().errors()[0] ?? null;
    });
  }

  describe('validateContainerPath', () => {
    it('should accept valid absolute paths', () => {
      expect(check(validateContainerPath, '/')).toBeNull();
      expect(check(validateContainerPath, '/data')).toBeNull();
      expect(check(validateContainerPath, '/var/lib/data')).toBeNull();
      expect(check(validateContainerPath, '/opt/my-app')).toBeNull();
    });

    it('should reject paths not starting with /', () => {
      expect(check(validateContainerPath, 'data')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
      expect(check(validateContainerPath, 'var/lib')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
    });

    it('should reject paths ending with / (except root)', () => {
      expect(check(validateContainerPath, '/data/')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
    });

    it('should reject paths with double slashes', () => {
      expect(check(validateContainerPath, '/data//files')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
    });

    it('should allow empty values', () => {
      expect(check(validateContainerPath, '')).toBeNull();
      expect(check(validateContainerPath, null)).toBeNull();
    });

    it('should reject paths with invalid characters', () => {
      expect(check(validateContainerPath, '/data$test')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
      expect(check(validateContainerPath, '/data@files')).toMatchObject({ kind: 'containerPath', message: expect.any(String) });
    });

    it('should handle paths with many hyphens efficiently (ReDoS protection)', () => {
      // This input could cause exponential backtracking with nested quantifiers
      const pathWithManyHyphens = '/data/' + '-'.repeat(100);
      expect(check(validateContainerPath, pathWithManyHyphens)).toBeNull();
    });
  });

  describe('validatePoolPath', () => {
    it('should accept valid /mnt/ paths', () => {
      expect(check(validatePoolPath, '/mnt/tank/dataset')).toBeNull();
      expect(check(validatePoolPath, '/mnt/pool/data')).toBeNull();
    });

    it('should reject paths not starting with /mnt/', () => {
      expect(check(validatePoolPath, '/dev/zvol/tank/disk')).toMatchObject({ kind: 'poolPath', message: expect.any(String) });
      expect(check(validatePoolPath, '/var/lib/data')).toMatchObject({ kind: 'poolPath', message: expect.any(String) });
      expect(check(validatePoolPath, 'tank/dataset')).toMatchObject({ kind: 'poolPath', message: expect.any(String) });
    });

    it('should allow empty values', () => {
      expect(check(validatePoolPath, '')).toBeNull();
      expect(check(validatePoolPath, null)).toBeNull();
    });
  });
});
