import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { Subject } from 'rxjs';
import { WebSocketSubject, WebSocketSubjectConfig } from 'rxjs/webSocket';
import { ShellErrorCode } from 'app/enums/api.enum';
import { WEBSOCKET } from 'app/helpers/websocket.helper';
import { WINDOW } from 'app/helpers/window.helper';
import { ShellConnectedEvent, ShellFailedEvent } from 'app/interfaces/shell.interface';
import { ShellService } from 'app/services/shell.service';

describe('ShellService', () => {
  let spectator: SpectatorService<ShellService>;
  let messages$: Subject<unknown>;
  let complete: jest.SpyInstance;
  let connectedEvents: ShellConnectedEvent[];
  let failedEvents: ShellFailedEvent[];

  const createService = createServiceFactory({
    service: ShellService,
    providers: [
      { provide: WINDOW, useValue: { location: { protocol: 'http:' } } },
      {
        provide: WEBSOCKET,
        useValue: (config: WebSocketSubjectConfig<unknown>) => {
          // Closing the socket is what the real subject does on `complete()`.
          messages$.subscribe({ complete: () => config.closeObserver?.next({} as CloseEvent) });
          return messages$ as WebSocketSubject<unknown>;
        },
      },
    ],
  });

  beforeEach(() => {
    messages$ = new Subject();
    complete = jest.spyOn(messages$, 'complete');
    connectedEvents = [];
    failedEvents = [];

    spectator = createService();
    spectator.service.shellConnected$.subscribe((event) => connectedEvents.push(event));
    spectator.service.shellFailed$.subscribe((event) => failedEvents.push(event));
    spectator.service.connect('token', { vm_id: 1 });
  });

  function receive(message: unknown): void {
    messages$.next({ data: JSON.stringify(message) });
  }

  it('reports the connection id once middleware accepts the shell', () => {
    receive({ msg: 'connected', id: 'conn-123' });

    expect(connectedEvents).toEqual([{ connected: true, id: 'conn-123' }]);
    expect(failedEvents).toEqual([]);
    expect(complete).not.toHaveBeenCalled();
  });

  it('reports the failure and then closes the socket when middleware refuses the shell', () => {
    const error = { error: ShellErrorCode.NoAccess, reason: 'Missing required role for VM shell: VM_WRITE' };

    receive({ msg: 'failed', error });

    expect(failedEvents).toEqual([error]);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(connectedEvents).toEqual([{ connected: false }]);
  });
});
