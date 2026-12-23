import { Pipe, PipeTransform, inject } from '@angular/core';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { TranslateService } from '@ngx-translate/core';
import { TnMenuItem, tnIconMarker } from '@truenas/ui-components';
import {
  Observable, map, of, switchMap,
} from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { AuthService } from 'app/modules/auth/auth.service';

/** The `tn-menu-item` inputs that lock an item by role. */
export type RoleLock = Required<Pick<TnMenuItem, 'disabled'>>
  & Pick<TnMenuItem, 'suffixIcon' | 'suffixIconLibrary' | 'tooltip'>;

const unlocked: RoleLock = { disabled: false };

/**
 * Locks a `tn-menu-item` like `*ixRequiresRoles`, which cannot reach the button `tn-menu` draws: disabled, with
 * the lock icon and missing-permissions tooltip, unless the user holds any of `roles` (none means anyone).
 * With `@let lock = roles | roleLock | async`, bind `[disabled]="lock?.disabled ?? true"` (locked until known)
 * and `suffixIcon`, `suffixIconLibrary` and `tooltip` from `lock?.`.
 */
@Pipe({
  name: 'roleLock',
})
export class RoleLockPipe implements PipeTransform {
  private authService = inject(AuthService);
  private translate = inject(TranslateService);

  transform(roles: Role[] | null | undefined): Observable<RoleLock> {
    if (!roles?.length) {
      return of(unlocked);
    }
    return this.authService.hasRole(roles).pipe(
      switchMap((hasRole) => (hasRole ? of(unlocked) : this.locked())),
    );
  }

  /** Streams the tooltip, so a menu already on screen follows a language switch. */
  private locked(): Observable<RoleLock> {
    return this.translate.stream(T('Missing permissions for this action')).pipe(
      map((tooltip: string) => ({
        disabled: true,
        suffixIcon: tnIconMarker('lock', 'mdi'),
        suffixIconLibrary: 'mdi',
        tooltip,
      })),
    );
  }
}
