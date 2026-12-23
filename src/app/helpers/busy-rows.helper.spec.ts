import { firstValueFrom, of, Subject } from 'rxjs';
import { BusyRows } from 'app/helpers/busy-rows.helper';

describe('BusyRows', () => {
  it('marks a row busy while its request runs, and idle once it completes', async () => {
    const rows = new BusyRows<number>();
    const request$ = new Subject<string>();

    const result = firstValueFrom(request$.pipe(rows.track(1)));
    expect(rows.isBusy(1)).toBe(true);
    expect(rows.isBusy(2)).toBe(false);

    request$.next('saved');
    expect(await result).toBe('saved');
    expect(rows.isBusy(1)).toBe(false);
  });

  it('clears the row when the request fails or is cancelled', () => {
    const rows = new BusyRows<number>();
    const failing$ = new Subject<never>();
    failing$.pipe(rows.track(1)).subscribe({ error: jest.fn() });
    const cancelled = new Subject<never>().pipe(rows.track(2)).subscribe();

    failing$.error(new Error('Failed'));
    cancelled.unsubscribe();

    expect(rows.isBusy(1)).toBe(false);
    expect(rows.isBusy(2)).toBe(false);
  });

  it('does not mark a row busy before the stream is subscribed', () => {
    const rows = new BusyRows<number>();
    of(true).pipe(rows.track(1));

    expect(rows.isBusy(1)).toBe(false);
  });
});
