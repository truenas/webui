import { Injectable, inject } from '@angular/core';
import {
  catchError, filter, map, Observable, of, ReplaySubject, share,
} from 'rxjs';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { ApiService } from 'app/modules/websocket/api.service';

@Injectable({
  providedIn: 'root',
})
export class TruesearchStatusService {
  private api = inject(ApiService);

  /**
   * TrueSearch indexing status, live. Middleware sends the whole status on subscribe, on each change and every few
   * seconds while a pass runs, so every share row and dataset on screen reads this one subscription.
   *
   * Emits `null` when the subscription fails — e.g. a user without the role to read services — so the indexing
   * status is hidden rather than breaking the page. Released when the last reader leaves.
   */
  readonly status$: Observable<TruesearchStatus | null> = this.api.subscribe('truesearch.status').pipe(
    filter((event) => event.msg === 'added'),
    map((event) => event.fields as TruesearchStatus),
    catchError(() => of(null)),
    share({
      connector: () => new ReplaySubject<TruesearchStatus | null>(1),
      resetOnError: true,
      resetOnComplete: true,
      resetOnRefCountZero: true,
    }),
  );
}
