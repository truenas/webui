import { Store } from '@ngrx/store';
import { map, Observable, take } from 'rxjs';
import { DatasetSync } from 'app/enums/dataset.enum';
import { ProductType } from 'app/enums/product-type.enum';
import { selectNotNull } from 'app/helpers/operators/select-not-null.helper';
import { selectProductType } from 'app/store/system-info/system-info.selectors';

/**
 * Sync for a zvol the UI creates: `always` on Enterprise systems, `null` (leave the pool's default) elsewhere.
 * Enterprise zvols mostly back VMs and iSCSI, where a write lost to a power or network event costs more
 * than the write speed `always` gives up. The API default is unchanged.
 *
 * Waits for `truenas.entitlements.facts` instead of reading "not loaded yet" as "not Enterprise".
 * The facts effect emits on error too, so this does not hang.
 */
export function getNewZvolSync(store$: Store): Observable<DatasetSync.Always | null> {
  return store$.pipe(
    selectNotNull(selectProductType),
    take(1),
    map((productType) => (productType === ProductType.Enterprise ? DatasetSync.Always : null)),
  );
}
