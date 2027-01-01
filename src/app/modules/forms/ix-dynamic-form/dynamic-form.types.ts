import { FieldTree } from '@angular/forms/signals';

/** A group of a form whose keys are only known at runtime: an app's questions, or a provider's attributes. */
export type DynamicFormValue = Record<string, unknown>;

/** The field tree of a {@link DynamicFormValue}, as `ix-dynamic-form` and `ix-dynamic-wizard` take it. */
export type DynamicFormTree = FieldTree<DynamicFormValue>;
