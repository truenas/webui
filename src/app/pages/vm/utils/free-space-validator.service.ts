import { Injectable, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { SchemaPath, validateAsync } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';
import { buildRoundedDownFileSize } from 'app/helpers/file-size.utils';
import { ApiService } from 'app/modules/websocket/api.service';

interface FreeSpaceParams {
  path: string;
  volsize: number;
}

/**
 * Checks that a new zvol fits in the free space of the dataset it goes under.
 */
@Injectable({ providedIn: 'root' })
export class FreeSpaceValidatorService {
  private api = inject(ApiService);
  private translate = inject(TranslateService);

  /**
   * Flags `volsize` while it is not smaller than the free space of `/mnt/<datastore>`. Call it inside a `form()`
   * schema. The free space of each path is asked for once per form; until a datastore is picked, or if asking
   * fails, the size passes.
   */
  validateFreeSpace(paths: { datastore: SchemaPath<string>; volsize: SchemaPath<number | null> }): void {
    const freeSpaceByPath = new Map<string, Observable<number>>();
    const getFreeSpace = (path: string): Observable<number> => {
      let freeSpace$ = freeSpaceByPath.get(path);
      if (!freeSpace$) {
        freeSpace$ = this.api.call('filesystem.statfs', [path]).pipe(
          map((stat) => stat.free_bytes),
          shareReplay({ refCount: false, bufferSize: 1 }),
        );
        freeSpaceByPath.set(path, freeSpace$);
      }
      return freeSpace$;
    };

    validateAsync(paths.volsize, {
      params: ({ value, valueOf }): FreeSpaceParams | undefined => {
        const datastore = valueOf(paths.datastore);
        const volsize = value();
        return datastore && volsize ? { path: `/mnt/${datastore}`, volsize } : undefined;
      },
      factory: (params) => rxResource<number | null, FreeSpaceParams | undefined>({
        params,
        stream: ({ params: { path, volsize } }) => getFreeSpace(path).pipe(
          map((freeSpace) => (freeSpace > volsize ? null : freeSpace)),
        ),
      }),
      onSuccess: (freeSpace: number | null | undefined) => {
        if (freeSpace === null || freeSpace === undefined) {
          return null;
        }
        return {
          kind: 'invalidFreeSpace',
          message: this.translate.instant('Not enough free space. Maximum available: {space}', {
            // Rounded DOWN: this size is quoted as a ceiling, and the rounded-to-nearest
            // rendering of e.g. 50 GiB - 1 is `50 GiB`, which this same check then rejects.
            space: buildRoundedDownFileSize(freeSpace),
          }),
        };
      },
      onError: () => null,
    });
  }
}
