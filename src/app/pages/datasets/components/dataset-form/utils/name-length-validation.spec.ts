import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { maxDatasetPath } from 'app/constants/dataset.constants';
import {
  datasetNameLengthError, validateDatasetNameLength,
} from 'app/pages/datasets/components/dataset-form/utils/name-length-validation';

describe('datasetNameLengthError', () => {
  const translate = {
    instant: (key: string, params?: Record<string, unknown>) => key.replace('{max}', String(params?.max)),
  } as TranslateService;
  const parentPath = '/mnt/tank';
  // The parent path and the '/' are spent already, and the whole path stays under the max.
  const longestAllowedName = maxDatasetPath - parentPath.length - 2;

  it('allows a name that keeps the whole path within the maximum', () => {
    expect(datasetNameLengthError('', parentPath, translate)).toBeNull();
    expect(datasetNameLengthError('a', parentPath, translate)).toBeNull();
    expect(datasetNameLengthError('a'.repeat(longestAllowedName), parentPath, translate)).toBeNull();
  });

  it('rejects a name that pushes the path over the maximum', () => {
    expect(datasetNameLengthError('a'.repeat(longestAllowedName + 1), parentPath, translate)).toEqual(
      expect.objectContaining({ kind: 'maxLength', maxLength: longestAllowedName }),
    );
  });

  it('reports the length it actually enforces, so a name of that length passes', () => {
    // A parent path long enough that the name gets a single character.
    const nearlyFullPath = 'a'.repeat(maxDatasetPath - 3);

    expect(datasetNameLengthError('d', nearlyFullPath, translate)).toBeNull();
    expect(datasetNameLengthError('dd', nearlyFullPath, translate)).toEqual(
      expect.objectContaining({ kind: 'maxLength', maxLength: 1 }),
    );
  });

  it('says the parent path has no room left, rather than "no more than 0"', () => {
    expect(datasetNameLengthError('d', 'a'.repeat(maxDatasetPath - 2), translate)).toEqual(
      expect.objectContaining({
        kind: 'maxLength',
        maxLength: 0,
        // 199, not 200: the check rejects at `>=`, so that is the longest path it accepts.
        message: 'The parent path is too long to fit a dataset name under it: a dataset path can be at most 199 characters.',
      }),
    );
  });

  it('quotes a limit that the longest accepted path actually reaches', () => {
    const longestName = 'a'.repeat(longestAllowedName);

    expect(datasetNameLengthError(longestName, parentPath, translate)).toBeNull();
    expect(`${parentPath}/${longestName}`).toHaveLength(maxDatasetPath - 1);
  });

  it('ignores an empty name or a missing parent path', () => {
    expect(datasetNameLengthError('', parentPath, translate)).toBeNull();
    expect(datasetNameLengthError('name', '', translate)).toBeNull();
  });
});

describe('validateDatasetNameLength', () => {
  it('checks the name against the parent path read on every check', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const parent = signal('');
    const tree = runInInjectionContext(TestBed.inject(Injector), () => {
      return form(signal({ name: 'a'.repeat(maxDatasetPath) }), (path) => {
        validateDatasetNameLength(path.name, () => parent());
      });
    });

    expect(tree.name().errors()).toEqual([]);

    parent.set('tank');

    expect(tree.name().errors()).toEqual([
      expect.objectContaining({ kind: 'maxLength', maxLength: maxDatasetPath - 'tank'.length - 2 }),
    ]);
  });
});
