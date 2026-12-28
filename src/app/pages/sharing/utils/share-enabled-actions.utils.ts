import { TranslateService } from '@ngx-translate/core';
import { tnIconMarker } from '@truenas/ui-components';
import { of } from 'rxjs';
import { Role } from 'app/enums/role.enum';
import { IconActionConfig } from 'app/modules/tn-table/interfaces/icon-action-config.interface';

export interface ShareEnabledActionsOptions<T> {
  translate: TranslateService;
  requiredRoles: Role[];
  /** Same rule as the table's Enabled switch, which is disabled for a share whose dataset can't be reached. */
  isUnavailable: (row: T) => boolean;
  unavailableReason: (row: T) => string;
  onToggle: (row: T) => void;
}

/**
 * Enable and Disable for a share's row actions, one at a time by the share's state. A card offers them in place of
 * the table's Enabled switch: turning a share off is rare, so it doesn't earn a control on every card.
 */
export function createShareEnabledActions<T extends { enabled?: boolean }>(
  options: ShareEnabledActionsOptions<T>,
): IconActionConfig<T>[] {
  const shared = {
    requiredRoles: options.requiredRoles,
    disabled: (row: T) => of(options.isUnavailable(row)),
    disabledTooltip: options.unavailableReason,
    onClick: options.onToggle,
  };

  return [
    {
      ...shared,
      iconName: tnIconMarker('toggle-switch-outline', 'mdi'),
      tooltip: options.translate.instant('Enable'),
      hidden: (row) => of(!!row.enabled),
    },
    {
      ...shared,
      iconName: tnIconMarker('toggle-switch-off-outline', 'mdi'),
      tooltip: options.translate.instant('Disable'),
      hidden: (row) => of(!row.enabled),
    },
  ];
}
