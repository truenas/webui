import { Provider } from '@angular/core';
import { TN_CHIP_INPUT_SEPARATOR_KEYS } from '@truenas/ui-components';

/**
 * Makes Enter the only key that turns typed text into a chip, in every `tn-chip-input`.
 *
 * The library also commits on a comma by default, but many chip values here can contain one:
 * Cloud Sync bandwidth schedules (`08:00,512`), rsync auxiliary parameters (`--chmod=D755,F644`),
 * exclude patterns (`*.{jpg,png}`) and sudo commands. The legacy chips control
 * committed on Enter only, and the field tooltips still say "press Enter".
 */
export function provideTnChipInputSeparatorKeys(): Provider {
  return {
    provide: TN_CHIP_INPUT_SEPARATOR_KEYS,
    useValue: ['Enter'],
  };
}
