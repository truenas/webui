import { SchemaPath, validate } from '@angular/forms/signals';
import { GiB } from 'app/constants/bytes.constant';

/**
 * A dataset quota is 0 (no quota) or at least 1 GiB, as `pool.dataset.create` and `update` require.
 * An empty field passes, as with `min()`. `message` is shown under the field, so pass it translated.
 */
export function validateDatasetQuota(path: SchemaPath<number | null>, message: string): void {
  validate(path, ({ value }) => {
    const quota = value();
    if (quota === null || quota === undefined || quota === 0 || Number.isNaN(quota) || quota >= GiB) {
      return null;
    }
    return { kind: 'min', message };
  });
}
