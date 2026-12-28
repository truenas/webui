import { Dialog, DialogRef } from '@angular/cdk/dialog';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { HttpEvent, HttpResponse } from '@angular/common/http';
import { FieldTree } from '@angular/forms/signals';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { TnButtonHarness } from '@truenas/ui-components';
import { of, Subject, throwError } from 'rxjs';
import { fakeFile } from 'app/core/testing/utils/fake-file.uitls';
import { mockAuth } from 'app/core/testing/utils/mock-auth.utils';
import { TnFormControlHarness } from 'app/modules/forms/ix-forms/testing/tn-form-control.harness';
import { LoaderService } from 'app/modules/loader/loader.service';
import { SnackbarService } from 'app/modules/snackbar/services/snackbar.service';
import { UploadIsoDialogComponent } from 'app/pages/vm/vm-wizard/upload-iso-dialog/upload-iso-dialog.component';
import { ErrorHandlerService } from 'app/services/errors/error-handler.service';
import { FilesystemService } from 'app/services/filesystem.service';
import { UploadService } from 'app/services/upload.service';

type UploadIsoForm = FieldTree<{ path: string; files: File | null }>;

const poolRootError = 'Cannot upload to /mnt or pool root. Please select a dataset under the pool (e.g., /mnt/pool/dataset).';

describe('UploadIsoDialogComponent', () => {
  let spectator: Spectator<UploadIsoDialogComponent>;
  let loader: HarnessLoader;
  /**
   * Stands in for the CDK `DialogRef.closed` subject `LoaderService.open()` returns: it emits on
   * EVERY close of the loader, the component's own programmatic one included, not only on a
   * cancellation the user confirmed.
   */
  let loaderClosed$: Subject<void>;

  const createComponent = createComponentFactory({
    component: UploadIsoDialogComponent,
    providers: [
      mockProvider(UploadService, {
        upload: jest.fn(() => ({
          observable: of(new HttpResponse({ status: 200 })),
          cancel: jest.fn(),
        })),
      }),
      mockProvider(FilesystemService, {
        getFilesystemNodeProvider: jest.fn(() => of()),
      }),
      mockProvider(LoaderService, {
        open: jest.fn(() => loaderClosed$),
        // Closing feeds the notifier, as the real service does — that is what makes the
        // success path (which closes the loader itself) distinguishable from a cancellation.
        close: jest.fn(() => loaderClosed$.next()),
        setTitle: jest.fn(),
        setConfirmationBeforeClose: jest.fn(),
        removeConfirmationBeforeClose: jest.fn(),
      }),
      mockProvider(SnackbarService, {
        success: jest.fn(),
      }),
      mockProvider(DialogRef),
      mockProvider(ErrorHandlerService),
      mockAuth(),
    ],
  });

  /** The dialog's form, which the template owns; the file input cannot be filled from a harness. */
  function uploadForm(): UploadIsoForm {
    return (spectator.component as unknown as { form: UploadIsoForm }).form;
  }

  async function setPath(path: string): Promise<void> {
    const explorer = await loader.getHarness(TnFormControlHarness.with({ label: 'ISO save location' }));
    await explorer.setValue(path);
    spectator.detectChanges();
  }

  /** Native file inputs cannot be populated programmatically; set the field directly. */
  function setFile(file: File | null): void {
    uploadForm().files().value.set(file);
    spectator.detectChanges();
  }

  async function clickUpload(): Promise<void> {
    const uploadButton = await loader.getHarness(TnButtonHarness.with({ label: 'Upload' }));
    await uploadButton.click();
    spectator.detectChanges();
  }

  beforeEach(() => {
    loaderClosed$ = new Subject<void>();
    spectator = createComponent();
    loader = TestbedHarnessEnvironment.loader(spectator.fixture);
  });

  it('uploads new image to the path provided and closes dialog with uploaded path', async () => {
    const upload = fakeFile('new-windows.iso');

    await setPath('/mnt/tank/iso');
    setFile(upload);

    await clickUpload();

    expect(spectator.inject(UploadService).upload).toHaveBeenCalledWith(expect.objectContaining({
      file: upload,
      method: 'filesystem.put',
      params: ['/mnt/tank/iso/new-windows.iso', { mode: 493 }],
    }));
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('ISO uploaded successfully');
    // Closing the loader on the success path must not be mistaken for the user cancelling.
    expect(spectator.inject(SnackbarService).success).not.toHaveBeenCalledWith('Upload cancelled');
    expect(spectator.inject(LoaderService).close).toHaveBeenCalled();
    expect(spectator.inject(DialogRef).close).toHaveBeenCalledWith('/mnt/tank/iso/new-windows.iso');
  });

  it('keeps Upload disabled until a path and a file are both provided', async () => {
    const uploadButton = await loader.getHarness(TnButtonHarness.with({ label: 'Upload' }));
    expect(await uploadButton.isDisabled()).toBe(true);

    // A file on its own is not enough: without a path the upload would target `/<filename>`.
    setFile(fakeFile('test.iso'));
    expect(await uploadButton.isDisabled()).toBe(true);

    // Neither is a path on its own.
    setFile(null);
    await setPath('/mnt/tank/iso');
    expect(await uploadButton.isDisabled()).toBe(true);

    setFile(fakeFile('test.iso'));

    expect(await uploadButton.isDisabled()).toBe(false);
  });

  it('aborts the transfer and leaves the dialog open when the user cancels the upload', async () => {
    const cancel = jest.fn();
    jest.spyOn(spectator.inject(UploadService), 'upload').mockReturnValue({
      observable: new Subject<HttpEvent<unknown>>().asObservable(),
      cancel,
    });

    await setPath('/mnt/tank/iso');
    setFile(fakeFile('test-upload.iso'));

    await clickUpload();

    // The loader is only dismissible through the cancel confirmation, so its close is the cancel.
    loaderClosed$.next();
    spectator.detectChanges();

    expect(cancel).toHaveBeenCalled();
    expect(spectator.inject(SnackbarService).success).toHaveBeenCalledWith('Upload cancelled');
    expect(spectator.inject(DialogRef).close).not.toHaveBeenCalled();
  });

  it('reports a failed upload without dismissing the error dialog it just opened', async () => {
    jest.spyOn(spectator.inject(UploadService), 'upload').mockReturnValue({
      observable: throwError(() => new Error('HTTP 500: Internal Server Error')),
      cancel: jest.fn(),
    });
    // The error dialog `showErrorModal` opens is on the CDK stack by the time the transfer is
    // torn down; the teardown must leave it there or the failure goes unreported.
    const errorDialog = { close: jest.fn() } as unknown as DialogRef;
    jest.spyOn(spectator.inject(Dialog), 'openDialogs', 'get').mockReturnValue([errorDialog]);

    await setPath('/mnt/tank/iso');
    setFile(fakeFile('test-upload.iso'));

    await clickUpload();

    expect(spectator.inject(ErrorHandlerService).showErrorModal).toHaveBeenCalled();
    expect(errorDialog.close).not.toHaveBeenCalled();
    expect(spectator.inject(DialogRef).close).not.toHaveBeenCalled();
  });

  it('cancels an in-flight upload when the dialog is destroyed', async () => {
    const cancel = jest.fn();
    jest.spyOn(spectator.inject(UploadService), 'upload').mockReturnValue({
      observable: new Subject<HttpEvent<unknown>>().asObservable(),
      cancel,
    });

    await setPath('/mnt/tank/iso');
    setFile(fakeFile('test-upload.iso'));

    await clickUpload();
    expect(cancel).not.toHaveBeenCalled();

    // A real destroy tears `<ix-form>` down first, which unsubscribes the transfer; the abort
    // has to survive that ordering, so drive the whole sequence rather than one hook.
    spectator.fixture.destroy();

    expect(cancel).toHaveBeenCalled();
  });

  describe('path validation', () => {
    it('starts with empty path and form is invalid', () => {
      expect(uploadForm().path().value()).toBe('');
      expect(uploadForm()().valid()).toBe(false);
    });

    it('rejects /mnt itself', async () => {
      await setPath('/mnt');

      expect(uploadForm().path().errors()).toEqual([
        expect.objectContaining({ kind: 'poolRoot', message: poolRootError }),
      ]);
      expect(uploadForm()().valid()).toBe(false);
    });

    it('rejects pool root paths like /mnt/poolname', async () => {
      await setPath('/mnt/tank');

      expect(uploadForm().path().errors()).toEqual([
        expect.objectContaining({ kind: 'poolRoot', message: poolRootError }),
      ]);
      expect(uploadForm()().valid()).toBe(false);
    });

    it('rejects pool root paths with trailing slash', async () => {
      await setPath('/mnt/tank/');

      expect(uploadForm().path().errors()).toEqual([
        expect.objectContaining({ kind: 'poolRoot', message: poolRootError }),
      ]);
    });

    it('accepts dataset paths like /mnt/poolname/dataset', async () => {
      await setPath('/mnt/tank/iso');
      setFile(fakeFile('test.iso'));

      expect(uploadForm().path().errors()).toEqual([]);
      expect(uploadForm()().valid()).toBe(true);
    });

    it('accepts nested dataset paths', async () => {
      await setPath('/mnt/tank/iso/images');
      setFile(fakeFile('test.iso'));

      expect(uploadForm().path().errors()).toEqual([]);
      expect(uploadForm()().valid()).toBe(true);
    });
  });
});
