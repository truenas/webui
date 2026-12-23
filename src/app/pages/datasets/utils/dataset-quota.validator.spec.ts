import { Injector, runInInjectionContext, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { GiB, MiB } from 'app/constants/bytes.constant';
import { validateDatasetQuota } from 'app/pages/datasets/utils/dataset-quota.validator';

describe('validateDatasetQuota', () => {
  function createForm(quota: number | null): FieldTree<{ quota: number | null }> {
    return runInInjectionContext(TestBed.inject(Injector), () => {
      return form(signal({ quota }), (path) => validateDatasetQuota(path.quota, 'Too small'));
    });
  }

  it.each([null, 0, GiB, 100 * GiB])('accepts %s', (quota) => {
    expect(createForm(quota).quota().errors()).toEqual([]);
  });

  it('rejects a quota between 0 and 1 GiB', () => {
    expect(createForm(512 * MiB).quota().errors()).toEqual([
      expect.objectContaining({ kind: 'min', message: 'Too small' }),
    ]);
  });
});
