import { Injectable, inject } from '@angular/core';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { escapeRegExp } from 'lodash-es';
import { Observable } from 'rxjs';
import { finalize, map, shareReplay, tap } from 'rxjs/operators';
import { Group, toGroup } from 'app/interfaces/group.interface';
import { toUser, User } from 'app/interfaces/user.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { TypedQueryFilter, WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';

type GroupFilter = TypedQueryFilter<WebUiQueryEntity<'group.query'>>;
type UserFilter = TypedQueryFilter<WebUiQueryEntity<'user.query'>>;

@Injectable({ providedIn: 'root' })
export class UserService {
  protected api = inject(ApiService);

  /** Middleware's `LocalUsername`: ASCII letters, digits and `_ . -`, starting with a letter or `_`. */
  static readonly usernamePattern = /^[a-zA-Z_][a-zA-Z0-9_.-]*$/;
  /** What a username failing {@link usernamePattern} is told, instead of "Invalid format or character". */
  static readonly usernameInvalidMessage = T('Use only letters (a–z, A–Z), digits, and _ . - The name must start with a letter or _.');
  /** Middleware's `GroupName`: the username characters, and it may also start with a digit or `.`. */
  static readonly groupNamePattern = /^[a-zA-Z0-9_.][a-zA-Z0-9_.-]*$/;
  /** What a group name failing {@link groupNamePattern} is told, instead of "Invalid format or character". */
  static readonly groupNameInvalidMessage = T('Use only letters (a–z, A–Z), digits, and _ . - The name cannot start with -.');
  protected queryOptions = { limit: 50 };

  // Cache of usernames and group names from recent autocomplete queries.
  // Used to avoid redundant existence checks when values are already known from autocomplete.
  private autocompleteUserCache = new Set<string>();
  private autocompleteGroupCache = new Set<string>();

  // Cache of users/groups that have been verified to NOT exist.
  // Prevents repeated API calls for the same non-existent values.
  private nonExistentUserCache = new Set<string>();
  private nonExistentGroupCache = new Set<string>();

  // In-flight request cache to prevent duplicate API calls for the same user/group
  // while a request is already in progress (request deduplication)
  private inFlightUserRequests = new Map<string, Observable<User>>();
  private inFlightGroupRequests = new Map<string, Observable<Group>>();

  private readonly AUTOCOMPLETE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
  private autocompleteCacheTimestamp = 0;

  groupQueryDsCache(
    search = '',
    hideBuiltIn = false,
    offset = 0,
    extraFilters: GroupFilter[] = [],
  ): Observable<Group[]> {
    const trimmedSearch = search.trim();
    const queryArgs: GroupFilter[] = [...extraFilters];

    if (trimmedSearch) {
      queryArgs.push(['group', '~', `(?i).*${escapeRegExp(trimmedSearch)}`]);
    }
    if (hideBuiltIn) {
      queryArgs.push(['builtin', '=', false]);
    }

    return this.api.query('group.query', queryArgs, { ...this.queryOptions, offset, order_by: ['builtin'] }).pipe(
      map((groups) => {
        this.updateAutocompleteCache();
        groups.forEach((group) => this.autocompleteGroupCache.add(group.group));
        return groups.map(toGroup);
      }),
    );
  }

  smbGroupQueryDsCache(search = '', hideBuiltIn = false, offset = 0): Observable<Group[]> {
    const trimmedSearch = search.trim();
    const queryArgs: GroupFilter[] = [['smb', '=', true]];

    if (trimmedSearch) {
      // A case-insensitive regex, as the other pickers search, so a domain group is found by its
      // name alone or with its domain (`ACME\Domain Admins`). `^` is a plain startswith in
      // middleware, which does not match past the domain. The text is escaped, so it matches literally.
      queryArgs.push(['group', '~', `(?i).*${escapeRegExp(trimmedSearch)}`]);
    }
    if (hideBuiltIn) {
      queryArgs.push(['builtin', '=', false]);
    }

    return this.api.query('group.query', queryArgs, { ...this.queryOptions, offset, order_by: ['builtin'] }).pipe(
      map((groups) => {
        this.updateAutocompleteCache();
        groups.forEach((group) => this.autocompleteGroupCache.add(group.group));
        return groups.map(toGroup);
      }),
    );
  }

  /**
   * Gets a group by exact name via the cached query API, which also fills middleware's directory-services
   * cache for later lookups. Simultaneous calls for the same name share one request.
   */
  getGroupByNameCached(groupname: string): Observable<Group> {
    // Check if there's already an in-flight request for this group
    const inFlight$ = this.inFlightGroupRequests.get(groupname);
    if (inFlight$) {
      return inFlight$; // Return shared Observable
    }

    const queryArgs: GroupFilter[] = [['name', '=', groupname]];
    const request$ = this.api.queryOne('group.query', queryArgs).pipe(
      map(toGroup),
      tap((group) => {
        // Add to autocomplete cache when request succeeds
        this.updateAutocompleteCache();
        this.autocompleteGroupCache.add(group.group);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
      finalize(() => {
        // Remove from in-flight cache when request completes (success or error)
        this.inFlightGroupRequests.delete(groupname);
      }),
    );

    // Store in-flight request
    this.inFlightGroupRequests.set(groupname, request$);
    return request$;
  }

  /**
   * Queries directory service users with case-insensitive regex search.
   * The text is escaped and matched literally, a domain-prefixed username ("ACME\admin") included.
   *
   * @param search - Username or pattern to search for
   * @param offset - Pagination offset for results
   * @returns Observable of users matching the search pattern
   */
  userQueryDsCache(search = '', offset = 0): Observable<User[]> {
    const trimmedSearch = search.trim();
    const queryArgs: UserFilter[] = [];

    if (trimmedSearch) {
      queryArgs.push(['username', '~', `(?i).*${escapeRegExp(trimmedSearch)}`]);
    }

    return this.api.query('user.query', queryArgs, { ...this.queryOptions, offset, order_by: ['builtin'] }).pipe(
      map((users) => {
        this.updateAutocompleteCache();
        users.forEach((user) => this.autocompleteUserCache.add(user.username));
        return users.map(toUser);
      }),
    );
  }

  /**
   * Gets a user by exact name via the cached query API, which also fills middleware's directory-services
   * cache for later lookups. Simultaneous calls for the same name (e.g. autocomplete and validation)
   * share one request.
   */
  getUserByNameCached(username: string): Observable<User> {
    // Check if there's already an in-flight request for this user
    const inFlight$ = this.inFlightUserRequests.get(username);
    if (inFlight$) {
      return inFlight$; // Return shared Observable
    }

    const queryArgs: UserFilter[] = [['username', '=', username]];
    const request$ = this.api.queryOne('user.query', queryArgs).pipe(
      map(toUser),
      tap((user) => {
        // Add to autocomplete cache when request succeeds
        this.updateAutocompleteCache();
        this.autocompleteUserCache.add(user.username);
      }),
      shareReplay({ bufferSize: 1, refCount: true }),
      finalize(() => {
        // Remove from in-flight cache when request completes (success or error)
        this.inFlightUserRequests.delete(username);
      }),
    );

    // Store in-flight request
    this.inFlightUserRequests.set(username, request$);
    return request$;
  }

  /**
   * Queries SMB users whose name contains the search, case-insensitively.
   * The text is escaped and matched literally, a domain-prefixed username ("ACME\admin") included.
   *
   * @param search - Username or pattern to search for
   * @param offset - Pagination offset for results
   * @returns Observable of SMB users matching the search
   */
  smbUserQueryDsCache(search = '', offset = 0): Observable<User[]> {
    const trimmedSearch = search.trim();
    const queryArgs: UserFilter[] = [['smb', '=', true]];
    if (trimmedSearch) {
      // The same case-insensitive regex as `smbGroupQueryDsCache`, for `ACME\admin` or `admin`.
      queryArgs.push(['username', '~', `(?i).*${escapeRegExp(trimmedSearch)}`]);
    }

    return this.api.query('user.query', queryArgs, { ...this.queryOptions, offset, order_by: ['builtin'] }).pipe(
      map((users) => {
        this.updateAutocompleteCache();
        users.forEach((user) => this.autocompleteUserCache.add(user.username));
        return users.map(toUser);
      }),
    );
  }

  /**
   * Checks if a username exists in the autocomplete cache.
   * Returns true if the user was recently fetched via autocomplete, avoiding redundant API calls.
   */
  isUserInAutocompleteCache(username: string): boolean {
    if (Date.now() - this.autocompleteCacheTimestamp > this.AUTOCOMPLETE_CACHE_TTL) {
      return false; // Cache expired
    }
    return this.autocompleteUserCache.has(username);
  }

  /**
   * Checks if a group name exists in the autocomplete cache.
   * Returns true if the group was recently fetched via autocomplete, avoiding redundant API calls.
   */
  isGroupInAutocompleteCache(groupName: string): boolean {
    if (Date.now() - this.autocompleteCacheTimestamp > this.AUTOCOMPLETE_CACHE_TTL) {
      return false; // Cache expired
    }
    return this.autocompleteGroupCache.has(groupName);
  }

  /**
   * Checks if a username is cached as non-existent.
   * Returns true if we've already verified this user doesn't exist, avoiding redundant API calls.
   */
  isUserCachedAsNonExistent(username: string): boolean {
    if (Date.now() - this.autocompleteCacheTimestamp > this.AUTOCOMPLETE_CACHE_TTL) {
      return false; // Cache expired
    }
    return this.nonExistentUserCache.has(username);
  }

  /**
   * Checks if a group name is cached as non-existent.
   * Returns true if we've already verified this group doesn't exist, avoiding redundant API calls.
   */
  isGroupCachedAsNonExistent(groupName: string): boolean {
    if (Date.now() - this.autocompleteCacheTimestamp > this.AUTOCOMPLETE_CACHE_TTL) {
      return false; // Cache expired
    }
    return this.nonExistentGroupCache.has(groupName);
  }

  /**
   * Records a username as non-existent to avoid repeated API calls.
   */
  recordUserAsNonExistent(username: string): void {
    this.updateAutocompleteCache();
    this.nonExistentUserCache.add(username);
  }

  /**
   * Records a group name as non-existent to avoid repeated API calls.
   */
  recordGroupAsNonExistent(groupName: string): void {
    this.updateAutocompleteCache();
    this.nonExistentGroupCache.add(groupName);
  }

  /**
   * Updates the autocomplete cache timestamp and clears old cache if expired.
   */
  private updateAutocompleteCache(): void {
    const now = Date.now();
    if (now - this.autocompleteCacheTimestamp > this.AUTOCOMPLETE_CACHE_TTL) {
      // Cache expired, clear it
      this.autocompleteUserCache.clear();
      this.autocompleteGroupCache.clear();
      this.nonExistentUserCache.clear();
      this.nonExistentGroupCache.clear();
      this.inFlightUserRequests.clear();
      this.inFlightGroupRequests.clear();
    }
    this.autocompleteCacheTimestamp = now;
  }
}
