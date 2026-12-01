/**
 * New forms are written with signal forms (`form()` from `@angular/forms/signals`), decided on
 * epic NAS-145108 after the pilots. This flags each import of a Reactive Forms builder or
 * container (`FormBuilder`, `FormGroup`, `FormArray`, `FormRecord` and their variants) from
 * `@angular/forms`.
 *
 * Existing forms are not migrated wholesale, so their imports are recorded in
 * `eslint-suppressions.json` (ESLint's bulk suppressions) and keep passing. A file not listed
 * there, or one that imports more of these than it had, is reported. Convert a form and the
 * entry goes stale; drop it with `npx eslint <file> --prune-suppressions`.
 *
 * Not flagged: a standalone `FormControl` (search boxes, single toggles) and the control value
 * accessor plumbing (`NgControl`, `ControlValueAccessor`), which signal forms do not replace.
 */

const reactiveFormNames = new Set([
  'FormBuilder',
  'NonNullableFormBuilder',
  'UntypedFormBuilder',
  'FormGroup',
  'UntypedFormGroup',
  'FormArray',
  'UntypedFormArray',
  'FormRecord',
]);

export default {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow Reactive Forms builders and containers in new code; use signal forms',
    },
    schema: [],
    messages: {
      reactiveForm: '`{{name}}` builds a Reactive Form. Write new forms with signal forms '
        + '(`form()` from `@angular/forms/signals`); see docs/devs/signal-forms.md.',
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        if (node.source.value !== '@angular/forms') {
          return;
        }
        node.specifiers.forEach((specifier) => {
          if (specifier.type !== 'ImportSpecifier') {
            return;
          }
          const name = specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : specifier.imported.value;
          if (reactiveFormNames.has(name)) {
            context.report({ node: specifier, messageId: 'reactiveForm', data: { name } });
          }
        });
      },
    };
  },
};
