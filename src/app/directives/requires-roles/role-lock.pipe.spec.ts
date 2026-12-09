import { AsyncPipe, JsonPipe } from '@angular/common';
import { createPipeFactory, mockProvider, SpectatorPipe } from '@ngneat/spectator/jest';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { RoleLock, RoleLockPipe } from 'app/directives/requires-roles/role-lock.pipe';
import { Role } from 'app/enums/role.enum';
import { AuthService } from 'app/modules/auth/auth.service';

describe('RoleLockPipe', () => {
  let spectator: SpectatorPipe<RoleLockPipe>;
  const createPipe = createPipeFactory({
    pipe: RoleLockPipe,
    imports: [AsyncPipe, JsonPipe],
    providers: [
      mockProvider(AuthService, {
        hasRole: jest.fn((roles: Role[]) => of(roles.includes(Role.ReadonlyAdmin))),
      }),
    ],
  });

  function renderedLock(): RoleLock {
    return JSON.parse(spectator.element.textContent) as RoleLock;
  }

  it('leaves the item unlocked for no roles without asking AuthService', () => {
    spectator = createPipe('{{ ([] | roleLock | async) | json }}');
    expect(renderedLock()).toEqual({ disabled: false });
    expect(spectator.inject(AuthService).hasRole).not.toHaveBeenCalled();
  });

  it('locks the item with the lock icon and tooltip when the user holds none of the roles', () => {
    spectator = createPipe('{{ (roles | roleLock | async) | json }}', {
      hostProps: { roles: [Role.FullAdmin] },
    });
    expect(renderedLock()).toEqual({
      disabled: true,
      suffixIcon: 'mdi-lock',
      suffixIconLibrary: 'mdi',
      tooltip: 'Missing permissions for this action',
    });
    expect(spectator.inject(AuthService).hasRole).toHaveBeenCalledWith([Role.FullAdmin]);
  });

  it('translates the tooltip again when the language changes', () => {
    spectator = createPipe('{{ (roles | roleLock | async) | json }}', {
      hostProps: { roles: [Role.FullAdmin] },
    });
    const translate = spectator.inject(TranslateService);
    translate.setTranslation('fr', { 'Missing permissions for this action': 'Autorisations manquantes' });
    translate.use('fr');
    spectator.detectChanges();

    expect(renderedLock().tooltip).toBe('Autorisations manquantes');
  });

  it('leaves the item unlocked when the user holds any one of the roles', () => {
    spectator = createPipe('{{ (roles | roleLock | async) | json }}', {
      hostProps: { roles: [Role.FullAdmin, Role.ReadonlyAdmin] },
    });
    expect(renderedLock()).toEqual({ disabled: false });
  });
});
