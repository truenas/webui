import {
  ActivatedRoute, NavigationEnd, NavigationStart, Router,
} from '@angular/router';
import {
  Observable, defer, filter, map, tap,
} from 'rxjs';

/**
 * A query param of `route`, read after each navigation that starts once this is subscribed, including a reload
 * to an unchanged URL. The navigation that opened the page is not one of them: read that from the snapshot.
 *
 * `ActivatedRoute.queryParamMap` emits only when the value changes, so a page reading it misses a link chosen
 * again after the page moved away from what the link asked for, such as a list filter the user has since cleared.
 * The global search links to users, groups and shares this way.
 */
export function queryParamOnEachNavigation(
  router: Router,
  route: ActivatedRoute,
  name: string,
): Observable<string | null> {
  return defer(() => {
    const startedIds = new Set<number>();
    return router.events.pipe(
      tap((event) => {
        if (event instanceof NavigationStart) {
          startedIds.add(event.id);
        }
      }),
      filter((event) => event instanceof NavigationEnd && startedIds.has(event.id)),
      map(() => route.snapshot.queryParamMap.get(name)),
    );
  });
}
