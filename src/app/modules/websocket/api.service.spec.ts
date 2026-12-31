import { TestBed } from '@angular/core/testing';
import { createServiceFactory, mockProvider, SpectatorService } from '@ngneat/spectator/jest';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import {
  BehaviorSubject,
  firstValueFrom, of,
} from 'rxjs';
import { JobState } from 'app/enums/job-state.enum';
import {
  IncomingMessage,
  JsonRpcError,
} from 'app/interfaces/api-message.interface';
import { Job } from 'app/interfaces/job.interface';
import { Pool } from 'app/interfaces/pool.interface';
import {
  JobSlice, selectJobs,
} from 'app/modules/jobs/store/job.selectors';
import { ApiService } from 'app/modules/websocket/api.service';
import { maxRequestLength } from 'app/modules/websocket/assert-request-fits';
import { SubscriptionManagerService } from 'app/modules/websocket/subscription-manager.service';
import { WebSocketHandlerService } from 'app/modules/websocket/websocket-handler.service';
import { ApiCallError, FailedJobError, RequestTooLargeError } from 'app/services/errors/error.classes';

describe('ApiService', () => {
  let spectator: SpectatorService<ApiService>;
  let wsHandler: WebSocketHandlerService;
  const responses$ = new BehaviorSubject<IncomingMessage | null>(null);
  let mockStore$: MockStore<JobSlice>;

  const jobUpdate = {
    method: 'boot.attach',
    state: JobState.Success,
    time_finished: {
      $date: 123456789,
    },
  } as Job;

  const createService = createServiceFactory({
    service: ApiService,
    providers: [
      mockProvider(WebSocketHandlerService, {
        responses$,
      }),
      mockProvider(SubscriptionManagerService, {
        subscribe: jest.fn(() => of()),
      }),
      provideMockStore({
        selectors: [
          {
            selector: selectJobs,
            value: [jobUpdate],
          },
        ],
      }),
    ],
  });

  beforeEach(() => {
    spectator = createService();
    wsHandler = spectator.inject(WebSocketHandlerService);
    mockStore$ = TestBed.inject<MockStore<JobSlice>>(MockStore<JobSlice>);
    jest.spyOn(spectator.service.clearSubscriptions$, 'next');

    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('call', () => {
    it('should make a WS call and get a response', async () => {
      const uuid = 'fakeUUID';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(uuid);
      const someResult = {};
      responses$.next({
        jsonrpc: '2.0',
        id: uuid,
        result: someResult,
      });

      const result = await firstValueFrom(spectator.service.call('cloudsync.providers'));

      expect(result).toBe(someResult);
      expect(wsHandler.scheduleCall).toHaveBeenCalled();
    });

    it('should handle WS call errors', async () => {
      jest.spyOn(console, 'error').mockImplementation();
      const uuid = 'fakeUUID';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(uuid);

      const someError = {
        message: 'Test Error',
      } as JsonRpcError;
      responses$.next({
        id: uuid,
        jsonrpc: '2.0',
        error: someError,
      });

      const call = firstValueFrom(spectator.service.call('cloudsync.providers'));
      await expect(call).rejects.toBeInstanceOf(ApiCallError);
      await expect(call).rejects.toMatchObject({
        error: someError,
      });
    });
  });

  describe('callAndSubscribe', () => {
    it('should call and subscribe to updates', async () => {
      const pools = [{ name: 'pool1' }, { name: 'pool2' }] as Pool[];
      const uuid = 'fakeUUID';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(uuid);
      responses$.next({
        jsonrpc: '2.0',
        id: uuid,
        result: pools,
      });

      expect(await firstValueFrom(spectator.service.callAndSubscribe('pool.query'))).toEqual([
        { name: 'pool1' }, { name: 'pool2' },
      ]);
    });
  });

  describe('startJob', () => {
    beforeEach(() => {
      responses$.next({
        id: 'dummy',
        jsonrpc: '2.0',
        result: null,
      });
    });
    it('should schedule a call to start a job and return call id', async () => {
      const uuid = 'fakeUUID10';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(uuid);
      const updatedJobUpdate = {
        ...jobUpdate,
        message_ids: [uuid],
        time_finished: undefined,
        id: 123,
      } as Job;
      mockStore$.overrideSelector(selectJobs, [updatedJobUpdate]);
      mockStore$.refreshState();
      const response = await firstValueFrom(spectator.service.startJob('boot.attach', ['something', {}]));

      expect(response).toBe(123);
      expect(wsHandler.scheduleCall).toHaveBeenCalledWith({
        id: expect.any(String),
        method: 'boot.attach',
        params: ['something', {}],
      });
    });
  });

  describe('job', () => {
    it('should subscribe to job updates by observing job from the store', async () => {
      const fakeUuid5 = 'fakeUUID5';
      const mockJobId5 = 5;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(fakeUuid5);
      const updatedJobUpdate = {
        ...jobUpdate,
        id: mockJobId5,
        message_ids: [fakeUuid5],
        time_finished: undefined,
      } as Job;
      mockStore$.overrideSelector(selectJobs, [updatedJobUpdate]);
      mockStore$.refreshState();
      const update = await firstValueFrom(spectator.service.job('boot.attach', ['something', {}]));
      responses$.next({
        jsonrpc: '2.0',
        id: fakeUuid5,
        result: mockJobId5,
      });

      expect(update).toEqual(updatedJobUpdate);
    });

    it('should complete via store even when WebSocket response arrives before job finishes in store', () => {
      const fakeUuid = 'fakeUUID-race';
      const mockJobId = 42;
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(fakeUuid);

      // Start with no matching job in the store
      responses$.next({ id: 'dummy', jsonrpc: '2.0', result: null });
      mockStore$.overrideSelector(selectJobs, []);
      mockStore$.refreshState();

      const emissions: Job[] = [];
      let completed = false;
      spectator.service.job('boot.attach', ['something', {}]).subscribe({
        next: (job) => emissions.push(job),
        complete: () => { completed = true; },
      });

      // WebSocket success response arrives BEFORE the job appears in the store
      responses$.next({ jsonrpc: '2.0', id: fakeUuid, result: mockJobId });

      // Job appears in the store as running
      const runningJob = {
        id: mockJobId,
        method: 'boot.attach',
        message_ids: [fakeUuid],
        state: JobState.Running,
      } as Job;
      mockStore$.overrideSelector(selectJobs, [runningJob]);
      mockStore$.refreshState();

      // Job completes in the store
      const completedJob = {
        id: mockJobId,
        method: 'boot.attach',
        message_ids: [fakeUuid],
        state: JobState.Success,
        time_finished: { $date: 123456789 },
      } as Job;
      mockStore$.overrideSelector(selectJobs, [completedJob]);
      mockStore$.refreshState();

      expect(emissions).toEqual([runningJob, completedJob]);
      expect(completed).toBe(true);
    });

    it('should throw on a failed job', async () => {
      jest.spyOn(console, 'warn').mockImplementation();
      const mockJobId4 = 1237;
      const fakeUuid6 = 'fakeUUID6';
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      jest.spyOn(require('uuid'), 'v4').mockReturnValue(fakeUuid6);
      const failedJobUpdate = {
        id: mockJobId4,
        method: 'boot.attach',
        message_ids: [fakeUuid6],
        state: JobState.Failed,
        time_finished: {
          $date: 123456789,
        },
      };

      mockStore$.overrideSelector(selectJobs, [failedJobUpdate as Job]);
      mockStore$.refreshState();

      await expect(firstValueFrom(spectator.service.job('boot.attach'))).rejects.toBeInstanceOf(FailedJobError);
      await expect(firstValueFrom(spectator.service.job('boot.attach'))).rejects.toMatchObject({
        job: failedJobUpdate,
      });
    });
  });

  describe('requests over the middleware message size limit', () => {
    const oversized = 'x'.repeat(maxRequestLength);

    it('throws RequestTooLargeError from every verb without sending the request', async () => {
      await expect(firstValueFrom(spectator.service.call('alert.dismiss', [oversized])))
        .rejects.toBeInstanceOf(RequestTooLargeError);
      await expect(firstValueFrom(spectator.service.callAndSubscribe('pool.query', [[['name', '=', oversized]]])))
        .rejects.toBeInstanceOf(RequestTooLargeError);
      await expect(firstValueFrom(spectator.service.job('boot.attach', [oversized, {}])))
        .rejects.toBeInstanceOf(RequestTooLargeError);
      await expect(firstValueFrom(spectator.service.startJob('boot.attach', [`${oversized}y`, {}])))
        .rejects.toBeInstanceOf(RequestTooLargeError);

      expect(wsHandler.scheduleCall).not.toHaveBeenCalled();
    });

    it('sends a request of exactly the limit and refuses one character more', async () => {
      const frameLength = JSON.stringify({
        jsonrpc: '2.0', id: '00000000-0000-0000-0000-000000000000', method: 'alert.dismiss', params: [''],
      }).length;
      const largest = 'x'.repeat(maxRequestLength - frameLength);

      spectator.service.call('alert.dismiss', [largest]).subscribe().unsubscribe();
      expect(wsHandler.scheduleCall).toHaveBeenCalledTimes(1);

      await expect(firstValueFrom(spectator.service.call('alert.dismiss', [`${largest}x`])))
        .rejects.toBeInstanceOf(RequestTooLargeError);
      expect(wsHandler.scheduleCall).toHaveBeenCalledTimes(1);
    });
  });

  describe('subscribe', () => {
    it('should successfully subscribe', () => {
      spectator.service.subscribe('alert.list').subscribe();

      expect(spectator.inject(SubscriptionManagerService).subscribe).toHaveBeenCalledWith('alert.list');
    });
  });

  describe('clearSubscriptions', () => {
    it('should clear all event subscriptions', () => {
      spectator.service.clearSubscriptions();

      // TODO: Poor test. `clearSubscriptions$` should be private and test should actually verify behavior.
      expect(spectator.service.clearSubscriptions$.next).toHaveBeenCalled();
    });
  });
});
