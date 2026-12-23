import { Injector, runInInjectionContext, signal } from '@angular/core';
import { FieldTree, form } from '@angular/forms/signals';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { of } from 'rxjs';
import { GiB, TiB } from 'app/constants/bytes.constant';
import { MockApiService } from 'app/core/testing/classes/mock-api.service';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { FreeSpaceValidatorService } from 'app/pages/vm/utils/free-space-validator.service';

interface DiskModel {
  datastore: string;
  volsize: number | null;
}

describe('FreeSpaceValidatorService', () => {
  let spectator: SpectatorService<FreeSpaceValidatorService>;
  const createService = createServiceFactory({
    service: FreeSpaceValidatorService,
    providers: [
      mockApi([
        mockCall('filesystem.statfs', {
          free_bytes: 10 * TiB,
        } as CallResponse<WebUiApiDirectory, 'filesystem.statfs'>),
      ]),
    ],
  });

  function buildForm(model: DiskModel): FieldTree<DiskModel> {
    return runInInjectionContext(spectator.inject(Injector), () => form(signal(model), (path) => {
      spectator.service.validateFreeSpace({ datastore: path.datastore, volsize: path.volsize });
    }));
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => {
      setTimeout(resolve);
    });
  }

  beforeEach(() => spectator = createService());

  it('quotes a maximum that is actually available, rounding the free space down', async () => {
    // Free space a hair under 50 GiB renders as `50 GiB` when rounded to the nearest
    // hundredth of a unit — a size this very validator then rejects.
    const api = spectator.inject(MockApiService);
    jest.spyOn(api, 'call').mockReturnValue(of({ free_bytes: 50 * GiB - 1 } as CallResponse<WebUiApiDirectory, 'filesystem.statfs'>));

    const diskForm = buildForm({ datastore: 'tighto', volsize: 50 * GiB });
    diskForm.volsize().errors();
    await settle();

    expect(diskForm.volsize().errors()).toEqual([expect.objectContaining({
      kind: 'invalidFreeSpace',
      message: 'Not enough free space. Maximum available: 49.99 GiB',
    })]);
    expect(api.call).toHaveBeenCalledWith('filesystem.statfs', ['/mnt/tighto']);
  });

  it('flags a size that does not fit the free space of the datastore, asking for it once per path', async () => {
    const diskForm = buildForm({ datastore: 'poolio', volsize: 5 * TiB });
    diskForm.volsize().errors();
    await settle();
    expect(diskForm.volsize().errors()).toEqual([]);

    diskForm.volsize().value.set(15 * TiB);
    diskForm.volsize().errors();
    await settle();
    expect(diskForm.volsize().errors()).toEqual([expect.objectContaining({
      kind: 'invalidFreeSpace',
      message: 'Not enough free space. Maximum available: 10 TiB',
    })]);

    expect(spectator.inject(MockApiService).call).toHaveBeenCalledTimes(1);
  });

  it('passes until a datastore is picked', async () => {
    const diskForm = buildForm({ datastore: '', volsize: 15 * TiB });
    diskForm.volsize().errors();
    await settle();

    expect(diskForm.volsize().errors()).toEqual([]);
    expect(spectator.inject(MockApiService).call).not.toHaveBeenCalled();
  });
});
