import {
  hidden, min, required, schema,
} from '@angular/forms/signals';
import { NvmeOfNamespaceType } from 'app/enums/nvme-of.enum';
import { NvmeOfNamespace } from 'app/interfaces/nvme-of.interface';
import { NamespaceChanges } from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-changes.interface';

/** Smallest file the New File branch may ask for, in bytes — the input models a size, not a count. */
export const minimumFilesize = 1;

/**
 * Device type as the *form* models it — one option finer than the API's {@link NvmeOfNamespaceType},
 * because a brand-new file needs a parent directory + filename + size while an existing file needs
 * only a path. {@link toNamespaceChanges} collapses the two file variants back to `File`.
 */
export enum FormNamespaceType {
  Zvol = 'Zvol',
  NewFile = 'NewFile',
  ExistingFile = 'ExistingFile',
}

export interface NamespaceFormModel {
  device_type: FormNamespaceType;
  device_path: string;
  filename: string;
  filesize: number | null;
}

/** A blank namespace: the Zvol branch, nothing picked yet. */
export function emptyNamespaceModel(): NamespaceFormModel {
  return {
    device_type: FormNamespaceType.Zvol,
    device_path: '',
    filename: '',
    filesize: null,
  };
}

/**
 * The model for editing an existing namespace. Only the two fields the form shows for one: seeding
 * `filesize` as well would show the old file's size on the New File branch next to a blank filename.
 */
export function namespaceToModel(namespace: NvmeOfNamespace): NamespaceFormModel {
  return {
    ...emptyNamespaceModel(),
    device_path: namespace.device_path,
    device_type: namespace.device_type === NvmeOfNamespaceType.Zvol
      ? FormNamespaceType.Zvol
      : FormNamespaceType.ExistingFile,
  };
}

/**
 * The rules both namespace wrappers apply to their model. `filename` and `filesize` belong to the New
 * File branch only, so they are hidden on the others: a hidden field is not validated, so a required
 * field the user cannot see never blocks Save. `filesize` also has a floor, since `required` lets `0`
 * through.
 */
export const namespaceSchema = schema<NamespaceFormModel>((path) => {
  required(path.device_path);

  hidden(path.filename, { when: ({ valueOf }) => valueOf(path.device_type) !== FormNamespaceType.NewFile });
  required(path.filename);
  hidden(path.filesize, { when: ({ valueOf }) => valueOf(path.device_type) !== FormNamespaceType.NewFile });
  required(path.filesize);
  min(path.filesize, minimumFilesize);
});

/**
 * What a device type change does to the rest of the model: the picked path belongs to the old branch,
 * and so do a new file's name and size. Clearing them keeps New File → Zvol → New File from bringing
 * stale values back.
 */
export function blankForDeviceType(type: FormNamespaceType): NamespaceFormModel {
  return { ...emptyNamespaceModel(), device_type: type };
}

export function toNamespaceChanges(value: NamespaceFormModel): NamespaceChanges {
  let path = '';

  switch (value.device_type) {
    case FormNamespaceType.Zvol:
      // Anchored: the API wants the `zvol/…` form, and only a LEADING `/dev/` is the device prefix.
      // The Zvol explorer is rooted at `zvolsRootNode`, so the prefix is always leading today —
      // anchoring keeps a dataset legitimately named `.../dev/zvol/...` from being rewritten.
      path = value.device_path.replace(/^\/dev\/zvol\//, 'zvol/');
      break;
    case FormNamespaceType.NewFile: {
      const directory = value.device_path.replace(/\/$/, '');
      path = `${directory}/${value.filename}`;
      break;
    }
    default:
      path = value.device_path;
      break;
  }

  return {
    device_path: path,
    device_type: value.device_type === FormNamespaceType.Zvol ? NvmeOfNamespaceType.Zvol : NvmeOfNamespaceType.File,
    filesize: value.device_type === FormNamespaceType.NewFile ? value.filesize : undefined,
  };
}
