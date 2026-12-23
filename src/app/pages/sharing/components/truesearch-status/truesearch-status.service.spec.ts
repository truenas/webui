import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { firstValueFrom } from 'rxjs';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi } from 'app/core/testing/utils/mock-api.utils';
import { TruesearchState } from 'app/enums/truesearch.enum';
import { TruesearchStatus } from 'app/interfaces/truesearch.interface';
import { ApiService } from 'app/modules/websocket/api.service';
import { TruesearchStatusService } from 'app/pages/sharing/components/truesearch-status/truesearch-status.service';

const status = {
  running: true,
  datasets: [{ dataset: 'tank/docs', path: '/mnt/tank/docs', state: TruesearchState.Indexing }],
} as TruesearchStatus;

describe('TruesearchStatusService', () => {
  let spectator: SpectatorService<TruesearchStatusService>;

  const createService = createServiceFactory({
    service: TruesearchStatusService,
    providers: [mockApi()],
  });

  beforeEach(() => spectator = createService());

  it('emits each status the truesearch.status event sends', async () => {
    const api = spectator.inject(MockApiService);
    const next = firstValueFrom(spectator.service.status$);

    api.emitEvent('truesearch.status', { msg: 'added', collection: 'truesearch.status', fields: status });

    expect(await next).toEqual(status);
    expect(spectator.inject(ApiService).subscribe).toHaveBeenCalledWith('truesearch.status');
  });

  it('shares one subscription between readers', () => {
    const subscriptions = [
      spectator.service.status$.subscribe(),
      spectator.service.status$.subscribe(),
    ];

    expect(spectator.inject(ApiService).subscribe).toHaveBeenCalledTimes(1);
    subscriptions.forEach((subscription) => subscription.unsubscribe());
  });
});
