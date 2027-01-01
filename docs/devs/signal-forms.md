# Signal forms

Angular's signal forms (`form()` from `@angular/forms/signals`) can be used for a form in this app alongside Reactive
Forms. This page is the pattern. The background, the measurements and the decision to adopt them in stages are in
[signal-forms-spike.md](signal-forms-spike.md) (NAS-145110, epic NAS-145108).

## When to use them

The pilot (NAS-145171 on `rsync-task-form`, NAS-145401 on `interface-form`) ended in a decision to continue:

- **New forms** use signal forms. `webui/no-new-reactive-forms` (`eslint-rules/`) fails on an import of `FormBuilder`,
  `FormGroup`, `FormArray`, `FormRecord` or their `NonNullable`/`Untyped` variants from `@angular/forms` in
  `src/app` (specs excluded). A standalone `FormControl` and the `ControlValueAccessor` plumbing stay allowed.
- **Existing forms** keep Reactive Forms until they are migrated: conditional forms by feature area (NAS-145114),
  list forms (NAS-145115) and wizards (NAS-145116); a simple form or dialog only when it is being changed anyway
  (NAS-145113). Their imports are recorded in `eslint-suppressions.json`, ESLint's bulk suppressions, so they pass.

The suppressions are counted per file, so keep them in step with the code:

- **A form you converted** leaves a stale entry, and lint fails with "There are suppressions left that do not occur
  anymore". Run `npx eslint <file> --prune-suppressions`.
- **A reactive form you moved or renamed** loses its entry. Run
  `npx eslint <new path> --suppress-rule webui/no-new-reactive-forms`.
- **Do not grow the list for new code.** If a new file really needs Reactive Forms (a shared helper that existing forms
  call), use an `eslint-disable-next-line` with the reason.

## A side-panel form

```ts
interface ServerModel {
  name: string;
  protocol: 'http' | 'https';
  port: number | null;
  aliases: { host: string }[];
}

@Component({
  selector: 'ix-server-form',
  template: `
    <ix-form [fieldTree]="form" [submitHandler]="handleSubmit" (closed)="closed.emit($event)">
      <tn-form-field [label]="'Name' | translate">
        <tn-input [formField]="form.name"></tn-input>
      </tn-form-field>
      @if (!form.port().hidden()) {
        <tn-form-field [label]="'Port' | translate">
          <tn-input [formField]="form.port" [inputType]="InputType.Number"></tn-input>
        </tn-form-field>
      }
      @for (row of form.aliases; track row) { ... }
    </ix-form>
  `,
  imports: [signalFormImports, IxFormComponent, TnFormFieldComponent, TnInputComponent, TranslateModule],
  providers: [SignalFormErrors],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServerFormComponent extends IxFormHostForm<boolean, ServerModel> implements OnInit {
  private serverErrors = inject(SignalFormErrors);

  private readonly model = signal<ServerModel>({ name: '', protocol: 'http', port: null, aliases: [] });

  protected readonly form = form(this.model, (path) => {
    required(path.name);
    hidden(path.port, { when: ({ valueOf }) => valueOf(path.protocol) !== 'https' });
    required(path.port);
    applyEach(path.aliases, (row) => required(row.host));
    this.serverErrors.apply(path);
  });

  ngOnInit(): void {
    this.loadFormConfig(this.api.call('server.config'), (config) => this.model.set(config));
  }

  protected readonly handleSubmit = (): SubmitResult => ({
    request$: this.api.call('server.update', [activeValue(this.form)]),
    successMessage: this.translate.instant(T('Settings saved')),
  });
}
```

What each piece does:

| Piece | Where | Does |
|---|---|---|
| `<ix-form [fieldTree]>` | `ix-form.component.ts` | The signal path of `<ix-form>`. Save, loading, the snackbar, `changedValues`, unsaved changes and the side-panel contract (`canSubmit`, `submit`, `isBusy`) all follow the field tree. Takes `[formGroup]` or `[fieldTree]`, never both. |
| `IxFormHostForm` | `ix-form-host-form.directive.ts` | `form` may be a field tree. `loadFormConfig` copies the config before `patch` sees it, then takes the baseline and resets the form to pristine. |
| `SignalFormErrors` | `signal-forms/signal-form-errors.service.ts` | Pins API validation errors under fields, row paths included. Provide it on the form and call `apply(path)` in the schema; `<ix-form>` connects it and sends failed saves to it. |
| `signalFormImports` | `signal-forms/ix-signal-error-dismiss.directive.ts` | `FormField`, plus the directive that makes dismissing a server error unblock Save. Import this instead of `FormField`. |
| `activeValue()` | `signal-forms/signal-forms.utils.ts` | The model without hidden or disabled fields. Build payloads from it. |
| `toFormModel()` | same | An unfrozen copy, for store or API data going into a model. |
| `errorTarget()` | same | The cast a field-targeted error needs under `strict: false`. |
| `validatePrincipalExists()` | `signal-forms/validate-principal-exists.ts` | The existence check a user or group picker runs on its own under `formControlName`. Under `[formField]` the picker has no control to attach it to, so the schema calls this. |
| `validateRange()`, `validateIpAddress()`, `validateEmail()`, `validateNotIn()`, `validateNotInAsync()`, `validateBwlimit()`, `validateNamingSchema()`, `validateRegex()`, `requiredList()` | `signal-forms/signal-validators.ts` | `rangeValidator`, `ipv4or6Validator` / `ipv4or6cidrValidator` (or `ipv4Validator` / `ipv6Validator` with `{ version }`), `emailValidator`, `forbiddenValues` (a list at hand), `forbiddenAsyncValues` (names from a request), `bwlimitValidator`, `namingSchemaValidator` and `regexValidator` with the same messages, and `required()` for a list field (below). |

## A form split into sections

A form too big for one template (the user form: Allow Access, Authentication, Additional Details) still has **one
model and one `form()`**, owned by the host. Each section renders one group of it.

```ts
// user-form.model.ts
export interface UserFormModel { username: string; access: AllowedAccessModel; auth: AuthModel; details: AdditionalDetailsModel }

// auth-section.component.ts
export function authSchema(path: SchemaPathTree<AuthModel>, context: AuthSchemaContext): void {
  disabled(path.password, { when: ({ valueOf }) => valueOf(path.password_disabled) });
  validate(path, ({ value }) => (context.sshAccess() && !value().sshpubkey ? { kind: 'sshAccessRequired', message } : null));
}

export class AuthSectionComponent {
  readonly form = input.required<FieldTree<AuthModel>>();
  readonly sshAccess = input(false);
}

// user-form.component.ts
protected readonly form = form(this.model, (path) => {
  apply(path.auth, (auth) => authSchema(auth, { sshAccess: () => this.model().access.ssh_access, ... }));
});
```

```html
<ix-auth-section [form]="form.auth" [sshAccess]="sshAccess()"></ix-auth-section>
```

- **The section takes its group as a `form` input** (`FieldTree<SectionModel>`) and binds `[formField]="form().x"`.
  The id is still the last path segment, so `form().password` renders `input-password` as `formControlName` did.
- **Its rules live next to it**, in an exported schema function the host applies with `apply(path.group, ...)`. A
  section's rules cannot run in the section: the host's `form()` is built before the section exists. So does its part
  of the payload, when the API wants it in another shape: the replication form's sections each export a pure
  `xxxPayload(group, ...)` that the host spreads together, and their specs call it on the model.
- **What a rule reads from outside the group comes in through a context** of plain functions the host fills from its
  model (`sshAccess: () => this.model().access.ssh_access`), so the schema is still typed to its own group. The
  section's template gets the same values as inputs.
- **UI state a rule needs** (whether an editable is open) can't come from the section either; put it in the form's
  store or a signal the host owns, and have the section write it.
- **Validity, dirty state, `activeValue()` and server errors are the host's**, for free: one tree means `<ix-form>`'s
  `canSubmit`, `hasUnsavedChanges` and `SignalFormErrors` already cover every section. Pass `fieldsMap` to
  `handleValidationErrors()`, since middleware names `user_create.sshpubkey`, not `auth.sshpubkey`.
- **Build the edited record into the model in one place** (`editUserFormModel(user)`), not in each section's effect.
  The Reactive sections each patched their own group from an effect, and an effect re-runs when anything it read
  changes: a validator reading `password` re-ran Allow Access's patch on every keystroke of a new password.
- **React to a change, not to the load.** A section that did something on `valueChanges` should watch the value and
  skip the first emission (`toObservable(computed(...)).pipe(skip(1))`): the loaded record is in the model before the
  section starts, and loading it is not an edit.
- **Many resets that chain** (the replication wizard: picking a source location clears the source, which renames the
  task) fit one effect better than a watcher per field. It compares the model with the value it last saw, reacts to
  what changed, and its own writes come back as the next run's changes. Something that writes a whole state at once
  (loading a previous task) marks that state as seen, so it is not reacted to.

## Fields only known at runtime

`ix-dynamic-form` and `ix-dynamic-wizard` draw questions that come from the API: an app's questions, or the attributes
of a DNS provider or a reporting exporter. They take a field tree of a `Record<string, unknown>` (`DynamicFormTree`).

- A form's schema function runs once, so it cannot walk questions that load later. Write one set of rules for every
  key with `applyEach(path.attributes, ...)`, and let each rule look its question up by `key()` in a signal. A new
  answer from the API then changes the rules without rebuilding the form. `acmedns-form` is the short example;
  `applyAppSchema()` does the same at any depth, by `pathKeys()`.
- Give every key a value. Signal forms make no field for a key that is missing or `undefined`.
- Use `requiredAnswer(path, { when })` when the type is not known: `required()` treats `false` as empty, so it refuses
  an unticked checkbox, and accepts `[]`.
- A hidden field keeps its value. Build the payload from `activeValue(form)`, which leaves hidden fields out.

## Rules

**Build payloads from `activeValue(form)`, not the model.** A Reactive form drops a disabled control from `.value`; a
signal form keeps hidden and disabled fields in the model. Sending the model sends whatever the user typed into a
field before it was hidden. `FormSubmitEvent.changedValues` already leaves them out; `allValues` is the whole model,
like `getRawValue()`.

**Copy store and API data into the model with `toFormModel()`.** Signal forms write a tracking symbol onto every array
row, so a frozen row throws a `TypeError`, sometimes from an internal effect, away from the line that caused it. NgRx
freezes state in dev mode. `editData` and `loadFormConfig` already copy; anything else you `set` into a model is yours
to copy. A form with rows that come from a store needs a spec that loads frozen data.

**Server errors go through `SignalFormErrors`, not `submit()`.** Angular's `submit()` errors only clear when their own
field changes, so a verdict answered from another field (Force on an unreachable NTP server) would leave Save disabled
for good. The service follows `FormErrorHandlerService`: editing a flagged field drops its error, editing any other
field drops them all, and dismissing one drops that one. A path the form does not show goes to the error modal. Pass
`fieldsMap` to `handleValidationErrors()` when the API names a field differently; outside `<ix-form>`, call
`connect(form)` and `handleValidationErrors(error)` yourself. `FormErrorHandlerService` could not resolve row paths
(`docker_update.address_pools.0.base`), so in a converted list form an error that names a row moves from the error
modal to under that row's field: E2E that waited for the modal must look in the row instead.

**Don't add a `testId` to keep a control's `data-test`.** A tn-* control with no `testId` takes its id from
`formControlName`, and under `[formField]` from the last segment of the field's path, so
`[formField]="mirror.insecure"` still renders `checkbox-insecure`. Add a `testId` only when the model key differs
from the old `formControlName`.

**A template `[readonly]` does nothing next to `[formField]`.** Angular writes the control's `readonly` from the field
state, so the input stays editable. Use the `readonly(path.x)` rule. It also skips the field's validation and hides its
server errors, so for a value that is required but only picked elsewhere (the container's Image), put `ixReadonly`
(`signal-forms/ix-readonly-input.directive.ts`) on the `tn-input` instead.

**Use `{ when }`.** `hidden(path, fn)` and `disabled(path, fn)` are deprecated in 22.2; write
`hidden(path, { when: fn })`.

**Error messages.** `tn-form-field` shows a rule's own `message` first, then the app-wide resolver
(`tn-form-field-errors.provider.ts`), which knows the signal forms kinds: `required`, `min`, `max`, `minLength`,
`maxLength` (the list wording for an array field), `pattern` and `email`. A custom rule returns
`{ kind, message }` with a translated message.

**Cross-field rules need a cast.** Under the repo's `strict: false`, `fieldTree: fieldTree.other` does not compile.
Wrap it: `{ kind: 'mismatch', message, fieldTree: errorTarget(fieldTree.other) }`.

**Give every model key a defined value.** A signal form creates no field for a key whose value is `undefined`, so
`[formField]="form.x"` throws "`this.field(...) is not a function`" when a config load leaves `x` undefined (a key
missing from the API answer, laid over the defaults by `patchModelValue`). Default it, or coerce it in the patch
(`Boolean(config.x)`, `config.x ?? null`).

**A required list needs `requiredList()`.** Angular's `required()` treats `''`, `false` and `null` as empty but
not `[]`, so on a multi-select or listbox it draws the asterisk and never fails. `requiredList(path)` adds the check.

**Rows are tracked by object.** Keep rows as objects. With a `string[]` model, per-row state (touched, errors) is
tracked by index and stays behind when a row above is removed.

## Specs

- Find controls by label with `TnFormControlHarness.with({ label })`, which reads and fills `tn-input`, `tn-select`,
  `tn-checkbox` and the rest. `[formField]` leaves no `formControlName` attribute, so a selector built on one finds
  nothing. For rows, `TnInputHarness.with({ ancestor: 'tn-form-list' })`.
- Compare row payloads as JSON (`JSON.parse(JSON.stringify(payload))`): the row symbol is enumerable, so `toEqual` and
  lodash `isEqual` see it. The wire payload does not.
- `setup-jest.ts` mocks `ErrorHandlerService` and `FormErrorHandlerService` globally. `SignalFormErrors` is provided
  by the form itself, so it is real in a spec; spy on `handleValidationErrors` to check routing, or let it run to check
  messages under fields.
- `signal-forms-spike/signal-forms-parity.spec.ts` runs one 25-test behaviour contract against a Reactive form and a
  signal form built this way. Change the contract, not one side, when behaviour should change.

## Not covered yet

- **`ix-form-renderer`** stays on Reactive Forms. Renderer forms already get conditional fields from
  `visibleWhen`/`enabledWhen`, so moving its internals gains nothing yet.
- **`ix-editable`** takes `[formField]` controls (the NQN in `add-subsystem`, the user form's Additional Details):
  field errors keep it open and open it, once the field is touched or dirty. `ValidationErrorCommunicationService` is
  Reactive only.
- **Composite controls** (the webui `ControlValueAccessor`s): see the table below before binding one with
  `[formField]`.

### Composite controls

`signal-forms/composite-controls.signal-compat.spec.ts` binds each of the webui composites with `[formField]` and
compares it with `formControlName`. Values go both ways and mark the field dirty for all of them.

| Control | `[formField]` |
|---|---|
| `ix-code-editor`, `ix-filter-select-list`, `ix-unused-disk-select`, `ix-ssh-credentials-select` / `ix-cloud-credentials-select` | Work, same `data-test` ids |
| `ix-ip-input-with-netmask`, `ix-scheduler`, `ix-ordered-listbox`, `ix-permissions` | Work. Their ids came from `controlDirective.name`, which a `[formField]` control lacks, so `input-address` and the like vanished; they now go through `injectControlName()` and match |
| `ix-user-combobox`, `ix-group-combobox` and other `DirectoryFieldBase` pickers | Work, same `data-test` ids. Add New commits through the accessor. `validateExistence` does nothing under `[formField]`: call `validatePrincipalExists(path.user, { kind: 'user' })` in the schema instead (NAS-145171) |
| `ix-ip-input-with-netmask`, `ix-code-editor` | `RegisteredControlDirective` never registers them with `IxFormService`, which only matters to Reactive error focus |

Under `[formField]`, Angular also sets a control's `required`, `disabled` and `name` inputs from the field state (read
from Angular's source, not tested here). A composite with a `required` input (`ix-scheduler`, `ix-unused-disk-select`,
the credentials selects, `ix-ip-input-with-netmask`) then follows the schema instead of the template binding.
