import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';

export const nameValidatorRegex = /^[^/ *'"?@!#$%^&()+=~<>;`\\]+$/;

/** What a name failing {@link nameValidatorRegex} is told, instead of "Invalid format or character". */
export const nameValidatorInvalidMessage = T('Name cannot contain spaces or any of these characters: / * \' " ? @ ! # $ % ^ & ( ) + = ~ < > ; ` \\');
