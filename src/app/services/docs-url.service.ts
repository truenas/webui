import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { map } from 'rxjs';
import { versionDocsUrl } from 'app/helpers/docs-url.helper';
import { AppState } from 'app/store';
import { selectSystemInfo } from 'app/store/system-info/system-info.selectors';

/**
 * Versions `truenas.com/docs/scale/…` links for the running system (see `versionDocsUrl`).
 * `versioned()` reads a signal, so a `computed()` or template that calls it updates once the version loads.
 */
@Injectable({
  providedIn: 'root',
})
export class DocsUrlService {
  private store$ = inject<Store<AppState>>(Store);

  private readonly systemVersion = toSignal(
    this.store$.select(selectSystemInfo).pipe(map((systemInfo) => systemInfo?.version)),
  );

  versioned(url: string): string {
    return versionDocsUrl(url, this.systemVersion());
  }
}
