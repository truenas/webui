import { Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { escapeRegExp } from 'lodash-es';
import {
  Observable, catchError, combineLatest, map, of, startWith, switchMap, take,
} from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { AuthService } from 'app/modules/auth/auth.service';
import { GlobalSearchSection } from 'app/modules/global-search/enums/global-search-section.enum';
import { GlobalSearchProvider } from 'app/modules/global-search/interfaces/global-search-provider.interface';
import { UiSearchableElement } from 'app/modules/global-search/interfaces/ui-searchable-element.interface';
import { ApiService } from 'app/modules/websocket/api.service';

/** Shorter terms match too much to be worth a round trip. */
export const systemSearchMinimumTermLength = 2;

/**
 * Finds users, groups and shares that exist on the system by name, for the "On This System" section.
 * Each type is queried only when the user may read it, and a type whose query fails is left out
 * rather than emptying the section. Results are emitted as each type answers.
 */
@Injectable({
  providedIn: 'root',
})
export class SystemObjectSearchProvider implements GlobalSearchProvider {
  private api = inject(ApiService);
  private authService = inject(AuthService);
  private translate = inject(TranslateService);

  search(term: string, limit: number): Observable<UiSearchableElement[]> {
    const trimmed = term.trim();
    if (trimmed.length < systemSearchMinimumTermLength) {
      return of([]);
    }

    // `~` is `re.match` in middleware, so the leading `.*` makes it a "contains" match.
    // `^` would be a case-sensitive startswith.
    const pattern = `(?i).*${escapeRegExp(trimmed)}`;

    return combineLatest([
      this.searchIfAllowed([Role.AccountRead], () => this.searchUsers(pattern, limit)),
      this.searchIfAllowed([Role.AccountRead], () => this.searchGroups(pattern, limit)),
      this.searchIfAllowed([Role.SharingSmbRead], () => this.searchSmbShares(pattern, limit)),
      this.searchIfAllowed([Role.SharingNfsRead], () => this.searchNfsShares(pattern, limit)),
    ]).pipe(
      map((resultsByType) => resultsByType.flat()),
    );
  }

  private searchIfAllowed(
    roles: Role[],
    search: () => Observable<UiSearchableElement[]>,
  ): Observable<UiSearchableElement[]> {
    return this.authService.hasRole(roles).pipe(
      take(1),
      switchMap((isAllowed) => (isAllowed ? search() : of([]))),
      catchError(() => of([])),
      startWith([]),
    );
  }

  private searchUsers(pattern: string, limit: number): Observable<UiSearchableElement[]> {
    return this.api.query('user.query', [['username', '~', pattern]], { limit, select: ['id', 'username'] }).pipe(
      map((users) => users.map((user) => ({
        hierarchy: [this.translate.instant('Users'), user.username],
        anchor: `system-user-${user.id}`,
        routerLink: ['/credentials', 'users'],
        queryParams: { username: user.username },
        section: GlobalSearchSection.System,
      }))),
    );
  }

  /**
   * Builtin groups are left out: the Groups list hides them by default, so a link to one would
   * open a list that does not show it.
   */
  private searchGroups(pattern: string, limit: number): Observable<UiSearchableElement[]> {
    return this.api.query(
      'group.query',
      [['group', '~', pattern], ['builtin', '=', false]],
      { limit, select: ['id', 'group'] },
    ).pipe(
      map((groups) => groups.map((group) => ({
        hierarchy: [this.translate.instant('Groups'), group.group],
        anchor: `system-group-${group.id}`,
        routerLink: ['/credentials', 'groups'],
        queryParams: { search: group.group },
        section: GlobalSearchSection.System,
      }))),
    );
  }

  private searchSmbShares(pattern: string, limit: number): Observable<UiSearchableElement[]> {
    return this.api.query('sharing.smb.query', [['name', '~', pattern]], { limit, select: ['id', 'name'] }).pipe(
      map((shares) => shares.map((share) => ({
        hierarchy: [this.translate.instant('SMB Shares'), share.name],
        anchor: `system-smb-share-${share.id}`,
        routerLink: ['/sharing', 'smb'],
        queryParams: { search: share.name },
        section: GlobalSearchSection.System,
      }))),
    );
  }

  private searchNfsShares(pattern: string, limit: number): Observable<UiSearchableElement[]> {
    return this.api.query('sharing.nfs.query', [['path', '~', pattern]], { limit, select: ['id', 'path'] }).pipe(
      map((shares) => shares.map((share) => ({
        hierarchy: [this.translate.instant('NFS Shares'), share.path],
        anchor: `system-nfs-share-${share.id}`,
        routerLink: ['/sharing', 'nfs'],
        queryParams: { search: share.path },
        section: GlobalSearchSection.System,
      }))),
    );
  }
}
