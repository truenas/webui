import { Injectable, inject } from '@angular/core';
import {
  catchError, defer, filter, forkJoin, map, Observable, of, ReplaySubject, share, shareReplay, switchMap,
} from 'rxjs';
import { smbSearchSpotlight } from 'app/interfaces/smb-config.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { ApiService } from 'app/modules/websocket/api.service';

/** Which settings that need TrueSearch are on: Spotlight in the SMB service and search in the WebShare service. */
interface TruesearchSearchSettings {
  smb: boolean;
  webshare: boolean;
}

interface TruesearchSnapshot {
  status: TruesearchStatus;
  settings: TruesearchSearchSettings;
}

@Injectable({
  providedIn: 'root',
})
export class TruesearchStatusService {
  private api = inject(ApiService);

  /**
   * TrueSearch indexing status, live, with the search settings it was read with. Middleware sends the whole status
   * on subscribe, on each change and every few seconds while a pass runs, so every share row and dataset on screen
   * reads this one subscription. Emits `null` when the subscription fails — e.g. a user without the role to read
   * services — so the indexing status is hidden rather than breaking the page. Released when the last reader leaves.
   */
  // The settings are read again only when the service or a dataset changes state, not on every progress tick:
  // turning a setting on or off starts, reloads or stops TrueSearch, which changes those states.
  private readonly snapshot$: Observable<TruesearchSnapshot | null> = defer(() => {
    let settingsKey: string | null = null;
    let settings$: Observable<TruesearchSearchSettings> = of({ smb: true, webshare: true });

    return this.api.subscribe('truesearch.status').pipe(
      filter((event) => event.msg === 'added'),
      map((event) => event.fields as TruesearchStatus),
      switchMap((status) => {
        const key = stateKey(status);
        if (key !== settingsKey) {
          settingsKey = key;
          settings$ = this.loadSearchSettings().pipe(shareReplay({ bufferSize: 1, refCount: false }));
        }
        return settings$.pipe(map((settings) => ({ status, settings })));
      }),
      catchError(() => of(null)),
    );
  }).pipe(
    share({
      connector: () => new ReplaySubject<TruesearchSnapshot | null>(1),
      resetOnError: true,
      resetOnComplete: true,
      resetOnRefCountZero: true,
    }),
  );

  /**
   * The status for a dataset, or `null` while neither SMB Spotlight nor WebShare search is on. Middleware does not
   * rewrite its configuration while the SMB service is stopped, so with search off it can go on listing the old
   * datasets as `STOPPED`; nothing is indexed then, so nothing should show.
   */
  readonly status$: Observable<TruesearchStatus | null> = this.snapshot$.pipe(
    map((snapshot) => (snapshot && (snapshot.settings.smb || snapshot.settings.webshare) ? snapshot.status : null)),
  );

  /** The status for SMB shares, or `null` while Spotlight is off in the SMB service. */
  readonly smbStatus$: Observable<TruesearchStatus | null> = this.snapshot$.pipe(
    map((snapshot) => (snapshot?.settings.smb ? snapshot.status : null)),
  );

  /** The status for WebShare shares, or `null` while search is off in the WebShare service. */
  readonly webshareStatus$: Observable<TruesearchStatus | null> = this.snapshot$.pipe(
    map((snapshot) => (snapshot?.settings.webshare ? snapshot.status : null)),
  );

  /**
   * A setting that cannot be read counts as on, e.g. for a user who may read shares of one protocol only: an index
   * that shows a stale state is better than one that never shows.
   */
  private loadSearchSettings(): Observable<TruesearchSearchSettings> {
    return forkJoin({
      smb: defer(() => this.api.call('smb.config')).pipe(
        map((config) => config.search_protocols.includes(smbSearchSpotlight)),
        catchError(() => of(true)),
      ),
      webshare: defer(() => this.api.call('webshare.config')).pipe(
        map((config) => Boolean(config.search)),
        catchError(() => of(true)),
      ),
    });
  }
}

/** The states of the service and its indexes, without the progress that changes while a pass runs. */
function stateKey(status: TruesearchStatus): string {
  const datasets = status.datasets.map((row) => `${row.dataset}=${row.state}`).sort((a, b) => a.localeCompare(b));
  return [String(status.running), ...datasets].join('|');
}
