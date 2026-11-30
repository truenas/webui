import { Rule, RuleTester } from 'eslint';
import tseslint from 'typescript-eslint';
import untypedRule from './no-new-reactive-forms.mjs';

// The rule is plain JavaScript, so it comes in untyped.
const rule = untypedRule as Rule.RuleModule;

RuleTester.describe = describe;
RuleTester.it = it;

const ruleTester = new RuleTester({
  languageOptions: { parser: tseslint.parser },
});

ruleTester.run('no-new-reactive-forms', rule, {
  valid: [
    "import { form, required } from '@angular/forms/signals';",
    "import { FormControl, NgControl, ControlValueAccessor } from '@angular/forms';",
    "import { FormGroup } from 'some-other-library';",
  ],
  invalid: [
    {
      code: "import { FormBuilder, Validators } from '@angular/forms';",
      errors: [{ messageId: 'reactiveForm', data: { name: 'FormBuilder' } }],
    },
    {
      code: "import type { FormGroup } from '@angular/forms';",
      errors: [{ messageId: 'reactiveForm', data: { name: 'FormGroup' } }],
    },
    {
      code: "import { NonNullableFormBuilder, FormArray as Rows, FormControl } from '@angular/forms';",
      errors: [
        { messageId: 'reactiveForm', data: { name: 'NonNullableFormBuilder' } },
        { messageId: 'reactiveForm', data: { name: 'FormArray' } },
      ],
    },
  ],
});
