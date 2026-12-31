import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import {
  filter, firstValueFrom, Observable, throwError,
} from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi } from 'app/core/testing/utils/mock-api.utils';
import { CollectionChangeType } from 'app/enums/api.enum';
import { TruesearchState } from 'app/enums/truesearch.enum';
import { SmbConfig, smbSearchSpotlight } from 'app/interfaces/smb-config.interface';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { WebShareConfig } from 'app/interfaces/webshare-config.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';

const status = {
  running: true,
  datasets: [{ dataset: 'tank/docs', path: '/mnt/tank/docs', state: TruesearchState.Indexing }],
} as TruesearchStatus;

const stopped = {
  running: false,
  datasets: [{ dataset: 'tank/docs', path: '/mnt/tank/docs', state: TruesearchState.Stopped }],
} as TruesearchStatus;

describe('TruesearchStatusService', () => {
  let spectator: SpectatorService<TruesearchStatusService>;

  const createService = createServiceFactory({
    service: TruesearchStatusService,
    providers: [mockApi()],
  });

  function setSearch(smb: boolean, webshare: boolean): void {
    const api = spectator.inject(MockApiService);
    api.mockCall('smb.config', { search_protocols: smb ? [smbSearchSpotlight] : [] } as SmbConfig);
    api.mockCall('webshare.config', { search: webshare } as WebShareConfig);
  }

  function emit(fields: TruesearchStatus): void {
    spectator.inject(MockApiService).emitSubscribeEvent({
      id: 1, msg: CollectionChangeType.Added, collection: 'truesearch.status', fields,
    });
  }

  function next<T>(stream$: Observable<T>): Promise<T> {
    return firstValueFrom(stream$);
  }

  beforeEach(() => spectator = createService());

  it('emits each status the truesearch.status event sends while search is on', async () => {
    setSearch(true, true);
    const statuses = Promise.all([
      next(spectator.service.status$),
      next(spectator.service.smbStatus$),
      next(spectator.service.webshareStatus$),
    ]);

    emit(status);

    expect(await statuses).toEqual([status, status, status]);
    expect(spectator.inject(ApiService).subscribe).toHaveBeenCalledWith('truesearch.status');
  });

  it('hides the status from SMB shares while Spotlight is off', async () => {
    setSearch(false, true);
    const statuses = Promise.all([
      next(spectator.service.status$),
      next(spectator.service.smbStatus$),
      next(spectator.service.webshareStatus$),
    ]);

    emit(stopped);

    expect(await statuses).toEqual([stopped, null, stopped]);
  });

  it('hides the status from WebShare shares while WebShare search is off', async () => {
    setSearch(true, false);
    const statuses = Promise.all([next(spectator.service.smbStatus$), next(spectator.service.webshareStatus$)]);

    emit(status);

    expect(await statuses).toEqual([status, null]);
  });

  it('hides the stale status everywhere while both searches are off', async () => {
    setSearch(false, false);
    const statuses = Promise.all([
      next(spectator.service.status$),
      next(spectator.service.smbStatus$),
      next(spectator.service.webshareStatus$),
    ]);

    emit(stopped);

    expect(await statuses).toEqual([null, null, null]);
  });

  it('treats a setting it cannot read as on', async () => {
    const api = spectator.inject(MockApiService);
    api.mockCall('webshare.config', { search: false } as WebShareConfig);
    const { call } = api;
    api.call = jest.fn((method, params) => (
      method === 'smb.config' ? throwError(() => new Error('No access')) : call(method, params)
    ));
    const smbStatus = next(spectator.service.smbStatus$);

    emit(status);

    expect(await smbStatus).toEqual(status);
  });

  it('reads the settings again only when a state changes, not on each progress tick', async () => {
    setSearch(true, true);
    const api = spectator.inject(ApiService);
    const emitAndWait = async (fields: TruesearchStatus): Promise<void> => {
      const answered = next(spectator.service.status$.pipe(filter((value) => value === fields)));
      emit(fields);
      await answered;
    };
    const subscription = spectator.service.status$.subscribe();

    await emitAndWait(status);
    await emitAndWait({ ...status, datasets: [{ ...status.datasets[0], entries: 10 }] });
    await emitAndWait({ ...status, datasets: [{ ...status.datasets[0], state: TruesearchState.Ready }] });
    subscription.unsubscribe();

    expect(jest.mocked(api.call).mock.calls.filter(([method]) => method === 'smb.config')).toHaveLength(2);
  });

  it('reads the settings again when a form saves one, though no state changes', async () => {
    setSearch(true, true);
    const smbStatuses: (TruesearchStatus | null)[] = [];
    const subscription = spectator.service.smbStatus$.subscribe((value) => smbStatuses.push(value));
    emit(stopped);
    await next(spectator.service.smbStatus$.pipe(filter((value) => value === stopped)));

    setSearch(false, true);
    spectator.service.reloadSettings();
    await next(spectator.service.smbStatus$.pipe(filter((value) => value === null)));
    subscription.unsubscribe();

    expect(smbStatuses).toEqual([stopped, null]);
  });

  it('shares one subscription between readers', () => {
    const subscriptions = [
      spectator.service.status$.subscribe(),
      spectator.service.smbStatus$.subscribe(),
      spectator.service.webshareStatus$.subscribe(),
    ];

    expect(spectator.inject(ApiService).subscribe).toHaveBeenCalledTimes(1);
    subscriptions.forEach((subscription) => subscription.unsubscribe());
  });
});
