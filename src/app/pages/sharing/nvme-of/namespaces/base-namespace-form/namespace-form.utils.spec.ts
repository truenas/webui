import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FieldTree, form } from '@angular/forms/signals';
import { MiB } from 'app/constants/bytes.constant';
import { NvmeOfNamespaceType } from 'app/enums/nvme-of.enum';
import { NvmeOfNamespace } from 'app/interfaces/nvme-of.interface';
import {
  blankForDeviceType, emptyNamespaceModel, FormNamespaceType, NamespaceFormModel, namespaceSchema,
  namespaceToModel, toNamespaceChanges,
} from 'app/pages/sharing/nvme-of/namespaces/base-namespace-form/namespace-form.utils';

describe('namespaceSchema', () => {
  const setUp = (overrides: Partial<NamespaceFormModel>): FieldTree<NamespaceFormModel> => {
    const model = signal<NamespaceFormModel>({ ...emptyNamespaceModel(), ...overrides });
    return TestBed.inject(Injector).runInContext(() => form(model, namespaceSchema));
  };

  it('only needs a device path off the New File branch', () => {
    const namespace = setUp({ device_type: FormNamespaceType.ExistingFile });
    expect(namespace().invalid()).toBe(true);

    namespace.device_path().value.set('/mnt/tank/test-file');

    expect(namespace().invalid()).toBe(false);
    expect(namespace.filename().hidden()).toBe(true);
    expect(namespace.filesize().hidden()).toBe(true);
  });

  it('requires filename and file size on the New File branch', () => {
    const namespace = setUp({ device_type: FormNamespaceType.NewFile, device_path: '/mnt/tank' });
    expect(namespace().invalid()).toBe(true);

    namespace.filename().value.set('new-file.img');
    namespace.filesize().value.set(1024 * MiB);

    expect(namespace().invalid()).toBe(false);
  });

  // `required` only rejects null/empty, so a typed 0 would otherwise reach the API as a zero-byte file.
  it('rejects a zero file size', () => {
    const namespace = setUp({
      device_type: FormNamespaceType.NewFile, device_path: '/mnt/tank', filename: 'new-file.img', filesize: 0,
    });

    expect(namespace.filesize().errors().map((error) => error.kind)).toEqual(['min']);
    expect(namespace().invalid()).toBe(true);
  });
});

describe('namespaceToModel', () => {
  it('maps a zvol namespace onto the Zvol branch', () => {
    expect(namespaceToModel({
      device_type: NvmeOfNamespaceType.Zvol,
      device_path: 'zvol/tank/test-zvol',
      filesize: 512 * MiB,
    } as NvmeOfNamespace)).toEqual({
      device_type: FormNamespaceType.Zvol,
      device_path: 'zvol/tank/test-zvol',
      filename: '',
      filesize: null,
    });
  });

  it('maps a file namespace onto the Existing File branch', () => {
    expect(namespaceToModel({
      device_type: NvmeOfNamespaceType.File,
      device_path: '/mnt/tank/test-file',
    } as NvmeOfNamespace).device_type).toBe(FormNamespaceType.ExistingFile);
  });
});

describe('blankForDeviceType', () => {
  it('keeps only the new device type', () => {
    expect(blankForDeviceType(FormNamespaceType.NewFile)).toEqual({
      device_type: FormNamespaceType.NewFile,
      device_path: '',
      filename: '',
      filesize: null,
    });
  });
});

describe('toNamespaceChanges', () => {
  const formValue = (overrides: Partial<NamespaceFormModel>): NamespaceFormModel => ({
    ...emptyNamespaceModel(),
    ...overrides,
  });

  it('strips the /dev/ prefix from a zvol path and reports it as a Zvol', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.Zvol,
      device_path: '/dev/zvol/tank/test-zvol',
    }))).toEqual({
      device_path: 'zvol/tank/test-zvol',
      device_type: NvmeOfNamespaceType.Zvol,
      filesize: undefined,
    });
  });

  // Only a leading `/dev/` is the device prefix; a dataset that happens to contain the same
  // segments keeps them.
  it('only strips the /dev/ prefix when it leads the zvol path', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.Zvol,
      device_path: '/dev/zvol/tank/dev/zvol/nested',
    })).device_path).toBe('zvol/tank/dev/zvol/nested');

    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.Zvol,
      device_path: 'zvol/tank/dev/zvol/nested',
    })).device_path).toBe('zvol/tank/dev/zvol/nested');
  });

  it('passes an existing file path through unchanged and reports it as a File', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.ExistingFile,
      device_path: '/mnt/tank/test-file',
    }))).toEqual({
      device_path: '/mnt/tank/test-file',
      device_type: NvmeOfNamespaceType.File,
      filesize: undefined,
    });
  });

  it('joins directory and filename for a new file and keeps its size', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.NewFile,
      device_path: '/mnt/tank',
      filename: 'new-file.img',
      filesize: 1024 * MiB,
    }))).toEqual({
      device_path: '/mnt/tank/new-file.img',
      device_type: NvmeOfNamespaceType.File,
      filesize: 1024 * MiB,
    });
  });

  it('does not double the separator when the new file directory has a trailing slash', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.NewFile,
      device_path: '/mnt/tank/',
      filename: 'new-file.img',
      filesize: 1024 * MiB,
    })).device_path).toBe('/mnt/tank/new-file.img');
  });

  it('drops filesize for anything that is not a new file', () => {
    expect(toNamespaceChanges(formValue({
      device_type: FormNamespaceType.ExistingFile,
      device_path: '/mnt/tank/test-file',
      filesize: 1024 * MiB,
    })).filesize).toBeUndefined();
  });
});
