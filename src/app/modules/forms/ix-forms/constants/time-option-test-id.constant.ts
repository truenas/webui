import { SelectOption } from 'app/interfaces/option.interface';

/**
 * For `TaskService.getTimeOptions()`, whose labels follow the user's Time Format.
 * Keeps option test ids such as `option-begin-01-00-00` the same in every format.
 */
export const timeOptionTestId = (option: SelectOption): string => `${String(option.value)}:00`;
