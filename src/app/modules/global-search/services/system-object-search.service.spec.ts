import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { lastValueFrom, of } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { MockAuthService } from 'app/core/testing/classes/mock-auth.service';
import { mockApi, mockQuery } from 'app/core/testing/utils/mock-api.utils';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { Role } from 'app/enums/role.enum';
import { GlobalSearchSection } from 'app/modules/global-search/enums/global-search-section.enum';
import { SystemObjectSearchProvider } from 'app/modules/global-search/services/system-object-search.service';
import { WebUiQueryEntity } from 'app/modules/websocket/typed-api/typed-api-client.token';

describe('SystemObjectSearchProvider', () => {
  let spectator: SpectatorService<SystemObjectSearchProvider>;
  let api: MockApiService;

  const createService = createServiceFactory({
    service: SystemObjectSearchProvider,
    providers: [
      mockAuth(),
      mockApi([
        mockQuery('user.query', [{ id: 5, username: 'alex' }] as WebUiQueryEntity<'user.query'>[]),
        mockQuery('group.query', [{ id: 7, group: 'alexandria' }] as WebUiQueryEntity<'group.query'>[]),
        mockQuery('sharing.smb.query', [{ id: 2, name: 'alex-docs' }] as WebUiQueryEntity<'sharing.smb.query'>[]),
        mockQuery('sharing.nfs.query', [{ id: 3, path: '/mnt/tank/alex' }] as WebUiQueryEntity<'sharing.nfs.query'>[]),
      ]),
    ],
  });

  beforeEach(() => {
    spectator = createService();
    api = spectator.inject(MockApiService);
  });

  it('makes no calls for a term shorter than 2 characters', async () => {
    expect(await lastValueFrom(spectator.service.search(' a ', 5))).toEqual([]);
    expect(api.query).not.toHaveBeenCalled();
  });

  it('queries every type with an escaped, case-insensitive filter and the limit', async () => {
    await lastValueFrom(spectator.service.search('a.b', 5));

    expect(api.query).toHaveBeenCalledWith(
      'user.query',
      [['username', '~', '(?i).*a\\.b']],
      { limit: 5, select: ['id', 'username'] },
    );
    expect(api.query).toHaveBeenCalledWith(
      'group.query',
      [['group', '~', '(?i).*a\\.b'], ['builtin', '=', false]],
      { limit: 5, select: ['id', 'group'] },
    );
    expect(api.query).toHaveBeenCalledWith(
      'sharing.smb.query',
      [['name', '~', '(?i).*a\\.b']],
      { limit: 5, select: ['id', 'name'] },
    );
    expect(api.query).toHaveBeenCalledWith(
      'sharing.nfs.query',
      [['path', '~', '(?i).*a\\.b']],
      { limit: 5, select: ['id', 'path'] },
    );
  });

  it('returns a result for each match, linking to its page', async () => {
    const results = await lastValueFrom(spectator.service.search('alex', 5));

    expect(results).toEqual([
      {
        hierarchy: ['Users', 'alex'],
        anchor: 'system-user-5',
        routerLink: ['/credentials', 'users'],
        queryParams: { username: 'alex' },
        section: GlobalSearchSection.System,
      },
      {
        hierarchy: ['Groups', 'alexandria'],
        anchor: 'system-group-7',
        routerLink: ['/credentials', 'groups'],
        queryParams: { search: 'alexandria' },
        section: GlobalSearchSection.System,
      },
      {
        hierarchy: ['SMB Shares', 'alex-docs'],
        anchor: 'system-smb-share-2',
        routerLink: ['/sharing', 'smb'],
        queryParams: { search: 'alex-docs' },
        section: GlobalSearchSection.System,
      },
      {
        hierarchy: ['NFS Shares', '/mnt/tank/alex'],
        anchor: 'system-nfs-share-3',
        routerLink: ['/sharing', 'nfs'],
        queryParams: { search: '/mnt/tank/alex' },
        section: GlobalSearchSection.System,
      },
    ]);
  });

  it('does not query a type the user has no role for', async () => {
    spectator.inject(MockAuthService).hasRole.mockImplementation(
      (...args: unknown[]) => of((args[0] as Role[]).includes(Role.SharingSmbRead)),
    );

    const results = await lastValueFrom(spectator.service.search('alex', 5));

    expect(api.query).toHaveBeenCalledTimes(1);
    expect(api.query).toHaveBeenCalledWith('sharing.smb.query', expect.anything(), expect.anything());
    expect(results.map((result) => result.anchor)).toEqual(['system-smb-share-2']);
  });

  it('still returns the other types when one query fails', async () => {
    api.mockCallError('sharing.smb.query');

    const results = await lastValueFrom(spectator.service.search('alex', 5));

    expect(results.map((result) => result.anchor)).toEqual([
      'system-user-5',
      'system-group-7',
      'system-nfs-share-3',
    ]);
  });
});
