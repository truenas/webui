import { Injectable, inject } from '@angular/core';
import {
  catchError, combineLatest, defer, distinctUntilChanged, filter, forkJoin, map, merge, Observable, of,
  ReplaySubject, share, Subject, switchMap,
} from 'rxjs';
import { CollectionChangeType } from 'app/enums/api.enum';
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
  private readonly settingsChanged$ = new Subject<void>();

  /**
   * TrueSearch indexing status, live, with the search settings it was read with. Middleware sends the whole status
   * on subscribe, on each change and every few seconds while a pass runs, so every share row and dataset on screen
   * reads this one subscription. Emits `null` when the subscription fails — e.g. a user without the role to read
   * services — so the indexing status is hidden rather than breaking the page. Released when the last reader leaves.
   */
  // The settings are read again when the service or a dataset changes state, and when a form says it saved one
  // (`reloadSettings`): a save does not have to change any state. Not on every progress tick.
  private readonly snapshot$: Observable<TruesearchSnapshot | null> = defer(() => {
    const status$ = this.api.subscribe('truesearch.status').pipe(
      filter((event) => event.msg === CollectionChangeType.Added),
      map((event) => event.fields),
      share(),
    );
    const settings$ = merge(
      status$.pipe(map(stateKey), distinctUntilChanged()),
      this.settingsChanged$,
    ).pipe(switchMap(() => this.loadSearchSettings()));

    return combineLatest([status$, settings$]).pipe(
      map(([status, settings]) => ({ status, settings })),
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

  /** Call after `smb.update` or `webshare.update` succeeds: neither has to change the state of an index. */
  reloadSettings(): void {
    this.settingsChanged$.next();
  }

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
