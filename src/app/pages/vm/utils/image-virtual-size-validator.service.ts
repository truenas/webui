import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { Observable, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { DatasetType } from 'app/enums/dataset.enum';
import { buildNormalizedFileSize, buildRoundedUpFileSize } from 'app/helpers/file-size.utils';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';

/**
 * Checks that the disk a VM wizard imports an image into is big enough for it: the size typed for a new zvol
 * (`volsizeError`) or the existing zvol picked (`hddPathError`). Each answers the message to show, or `null`.
 *
 * Note: This service is stateless. The caller caches the virtual size API calls.
 */
@Injectable({ providedIn: 'root' })
export class ImageVirtualSizeValidatorService {
  private translate = inject(TranslateService);

  /**
   * Whether `volsize` bytes can hold the image at `imageSource`.
   *
   * @param getVirtualSize Gets the image's virtual size (cached by the caller); `null` skips the check.
   */
  volsizeError(
    imageSource: string,
    volsize: number | null,
    getVirtualSize: (imagePath: string) => Observable<number | null>,
  ): Observable<string | null> {
    if (!imageSource || !volsize) {
      return of(null);
    }

    return getVirtualSize(imageSource).pipe(
      map((virtualSize: number | null): string | null => {
        if (virtualSize === null || volsize >= virtualSize) {
          return null;
        }

        return this.translate.instant(
          'Disk size must be at least {required} to accommodate the imported image',
          // Rounded UP: this size is quoted for the user to enter, and the rounded-to-nearest
          // rendering of e.g. 50 GiB + 4 KiB is `50 GiB`, which this same check then rejects.
          { required: buildRoundedUpFileSize(virtualSize) },
        );
      }),
    );
  }

  /**
   * Whether the existing zvol at `hddPath` can hold the image at `imageSource`.
   *
   * @param getVirtualSize Gets the image's virtual size (cached by the caller); `null` skips the check.
   * @param queryDataset Looks the zvol up by dataset name.
   */
  hddPathError(
    imageSource: string,
    hddPath: string,
    getVirtualSize: (imagePath: string) => Observable<number | null>,
    queryDataset: (datasetPath: string) => Observable<WebUiQueryEntity<'pool.dataset.query'>[]>,
  ): Observable<string | null> {
    if (!imageSource || !hddPath) {
      return of(null);
    }

    return getVirtualSize(imageSource).pipe(
      switchMap((virtualSize: number | null) => {
        if (virtualSize === null) {
          return of(null);
        }

        // Extract the dataset path from the zvol path (e.g., /dev/zvol/tank/vm-disk -> tank/vm-disk)
        if (!hddPath.startsWith('/dev/zvol/')) {
          console.error('Invalid zvol path format, expected path to start with /dev/zvol/:', hddPath);
          return of(null);
        }

        const datasetPath = hddPath.replace(/^\/dev\/zvol\//, '');
        if (!datasetPath || datasetPath.includes('//')) {
          console.error('Invalid zvol path format, dataset path is empty or contains double slashes:', hddPath);
          return of(null);
        }

        return queryDataset(datasetPath).pipe(
          map((datasets): string | null => {
            if (datasets.length === 0) {
              console.error('Dataset not found for path:', datasetPath);
              return null;
            }

            const dataset = datasets[0];
            // Middleware types `type` as a plain string and a property's `parsed` value as unknown;
            // a zvol's volsize is bytes.
            const zvolSize = dataset.volsize?.parsed;
            const isZvol = (dataset.type as DatasetType | undefined) === DatasetType.Volume;
            if (!isZvol || typeof zvolSize !== 'number' || !zvolSize) {
              console.error('Selected dataset is not a zvol or has no volsize:', dataset);
              return null;
            }

            if (zvolSize >= virtualSize) {
              return null;
            }

            return this.translate.instant(
              'Selected zvol ({current}) is too small for the imported image (requires {required})',
              {
                current: buildNormalizedFileSize(zvolSize),
                required: buildRoundedUpFileSize(virtualSize),
              },
            );
          }),
        );
      }),
    );
  }
}
