import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { createShareEnabledActions } from 'app/pages/sharing/utils/share-enabled-actions.utils';

interface Share { id: number; enabled: boolean; locked: boolean }

describe('createShareEnabledActions', () => {
  const onToggle = jest.fn();
  const [enable, disable] = createShareEnabledActions<Share>({
    translate: { instant: (key: string) => key } as TranslateService,
    requiredRoles: [Role.SharingNfsWrite],
    isUnavailable: (share) => share.locked,
    unavailableReason: (share) => (share.locked ? 'Dataset is locked' : ''),
    onToggle,
  });

  const on = { id: 1, enabled: true, locked: false };
  const off = { id: 2, enabled: false, locked: false };
  const locked = { id: 3, enabled: true, locked: true };

  it('offers Disable for an enabled share and Enable for a disabled one', async () => {
    expect([enable.tooltip, disable.tooltip]).toEqual(['Enable', 'Disable']);
    expect(await firstValueFrom(enable.hidden!(on))).toBe(true);
    expect(await firstValueFrom(disable.hidden!(on))).toBe(false);
    expect(await firstValueFrom(enable.hidden!(off))).toBe(false);
    expect(await firstValueFrom(disable.hidden!(off))).toBe(true);
  });

  it('disables both for a share whose dataset cannot be reached, and says why', async () => {
    expect(await firstValueFrom(disable.disabled!(locked))).toBe(true);
    expect(await firstValueFrom(disable.disabled!(on))).toBe(false);
    expect((disable.disabledTooltip as (share: Share) => string)(locked)).toBe('Dataset is locked');
  });

  it('needs the share write roles and hands the share to onToggle', () => {
    expect(disable.requiredRoles).toEqual([Role.SharingNfsWrite]);

    disable.onClick(on);

    expect(onToggle).toHaveBeenCalledWith(on);
  });
});
