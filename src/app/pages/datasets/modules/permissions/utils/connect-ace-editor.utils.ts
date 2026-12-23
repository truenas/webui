import {
  DestroyRef, effect, inject, untracked, WritableSignal,
} from '@angular/core';
import { FieldTree } from '@angular/forms/signals';
import { isEqual } from 'lodash-es';
import { map, switchMap, timer } from 'rxjs';
import { NfsAclItem, PosixAclItem } from 'app/interfaces/acl.interface';
import { findMissingPrincipals, PrincipalKind } from 'app/modules/forms/ix-forms/classes/directory-field.base';
import { defaultDebounceTimeMs } from 'app/modules/forms/ix-forms/ix-forms.constants';
import { DatasetAclEditorStore } from 'app/pages/datasets/modules/permissions/stores/dataset-acl-editor.store';
import { UserDirectoryService } from 'app/services/user-directory.service';

/** The user and group pickers both entry editors have. */
export interface AceWhoModel {
  user: string | null;
  group: string | null;
}

export interface AceEditorConnection<A extends NfsAclItem | PosixAclItem, M extends AceWhoModel> {
  ace: () => A;
  model: WritableSignal<M>;
  form: FieldTree<M>;
  /** `current` is the model before the load, for a field the entry leaves as it was. */
  toModel: (ace: A, current: M) => M;
  toAce: (model: M) => A;
  /** Which picker names the entry's principal, if any. */
  whoKind: (model: M) => PrincipalKind | null;
}

/**
 * Keeps an entry editor and the ACL editor store in step, as the Reactive editors did from `ngOnChanges` and
 * `valueChanges`: a selected entry loads into the model (the store's echo of an edit does not), edits go to the
 * store, and the selected entry's validity is reported once its principal check has answered. Each entry object
 * the editor is handed also gets a standalone check settled against it, so a verdict lands even after the user
 * selects another entry. Call it from the editor's constructor.
 */
export function connectAceEditor<A extends NfsAclItem | PosixAclItem, M extends AceWhoModel>(
  editor: AceEditorConnection<A, M>,
): void {
  const store = inject(DatasetAclEditorStore);
  const directory = inject(UserDirectoryService);
  const destroyRef = inject(DestroyRef);

  /** The principal name whose existence check this editor has seen through, start (pending) to answer. */
  let checkedName: string | null = null;
  let checkingName: string | null = null;
  let heldReport: ReturnType<typeof setTimeout> | undefined;
  destroyRef.onDestroy(() => clearTimeout(heldReport));

  const whoName = (): string | null => principalName(editor.model(), editor.whoKind(editor.model()));

  /**
   * A name that was just typed reads as valid for a moment: the existence check only turns the field pending once
   * its debounce has started. Reporting then would tell the store an unchecked name is fine, so a report waits
   * until the check for the current name has been seen running, or its debounce has passed.
   */
  const reportValidity = (): void => {
    const state = editor.form();
    const name = whoName();
    if (state.pending()) {
      checkingName = name;
      return;
    }
    if (name && checkingName === name) {
      checkedName = name;
    }
    if (name && name !== checkedName && state.valid()) {
      clearTimeout(heldReport);
      heldReport = setTimeout(() => {
        if (whoName() === name && !editor.form().pending()) {
          checkedName = name;
          store.updateSelectedAceValidation(editor.form().valid());
        }
      }, defaultDebounceTimeMs + 50);
      return;
    }
    store.updateSelectedAceValidation(state.valid());
  };

  effect(() => {
    const ace = editor.ace();
    untracked(() => {
      const loaded = editor.toModel(ace, editor.model());
      if (!isEqual(loaded, editor.model())) {
        editor.model.set(loaded);
        editor.form.user().markAsTouched();
        editor.form.group().markAsTouched();
      }
      settlePrincipalCheck(ace, editor.model());
      reportValidity();
    });
  });

  effect(() => {
    const value = editor.model();
    untracked(() => {
      const updated = editor.toAce(value);
      if (!isEqual(updated, editor.toAce(editor.toModel(editor.ace(), value)))) {
        store.updateSelectedAce(updated);
      }
    });
  });

  effect(() => {
    const state = editor.form();
    state.pending();
    state.valid();
    untracked(reportValidity);
  });

  function settlePrincipalCheck(ace: A, model: M): void {
    const kind = editor.whoKind(model);
    const name = principalName(model, kind);
    if (!kind || !name) {
      return;
    }

    store.settleAceValidation({
      ace,
      isValid$: timer(defaultDebounceTimeMs).pipe(
        switchMap(() => findMissingPrincipals(directory, kind, [name])),
        map((missing) => missing.length === 0),
      ),
    });
  }
}

/** The user or group the entry names, or `null` when it names none. */
function principalName(model: AceWhoModel, kind: PrincipalKind | null): string | null {
  let name: string | null = null;
  if (kind === 'user') {
    name = model.user;
  } else if (kind === 'group') {
    name = model.group;
  }
  return name?.trim() ? name : null;
}
