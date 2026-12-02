import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';

/**
 * Dataset and boot environment names: ASCII letters, digits and `_ . : -`, and not `.` or `..`, as middleware allows.
 * ZFS also allows interior spaces in a dataset name; webui refuses them on purpose.
 */
export const nameValidatorRegex = /^(?!\.\.?$)[a-zA-Z0-9_.:-]+$/;

/** What a name failing {@link nameValidatorRegex} is told, instead of "Invalid format or character". */
export const nameValidatorInvalidMessage = T('Use only letters (a–z, A–Z), digits, and _ . : - The name cannot be . or ..');
