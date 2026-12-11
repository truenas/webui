import { signal } from '@angular/core';
import {
  defer, finalize, MonoTypeOperatorFunction, Observable,
} from 'rxjs';

/**
 * Rows with a request in flight, so a table can disable their controls until it settles.
 * `isBusy()` reads a signal, so a template that calls it re-renders when a row starts or stops being busy.
 */
export class BusyRows<Id> {
  private readonly ids = signal<ReadonlySet<Id>>(new Set());

  isBusy(id: Id): boolean {
    return this.ids().has(id);
  }

  /** Marks the row busy from subscription until the stream completes, errors or is unsubscribed. */
  track<T>(id: Id): MonoTypeOperatorFunction<T> {
    return (source$: Observable<T>) => defer(() => {
      this.set(id, true);
      return source$.pipe(finalize(() => this.set(id, false)));
    });
  }

  private set(id: Id, isBusy: boolean): void {
    this.ids.update((ids) => {
      const next = new Set(ids);
      if (isBusy) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }
}
