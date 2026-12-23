import {
  ChangeDetectionStrategy, Component, DestroyRef, input, inject, signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { form, hidden } from '@angular/forms/signals';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnCheckboxComponent, TnFormFieldComponent,
} from '@truenas/ui-components';
import { filter, skip, switchMap } from 'rxjs/operators';
import { RequiresRolesDirective } from 'app/directives/requires-roles/requires-roles.directive';
import { Role } from 'app/enums/role.enum';
import { helptextAcl } from 'app/helptext/storage/volumes/datasets/dataset-acl';
import { DialogService } from 'app/modules/dialog/dialog.service';
import { signalFormImports } from 'app/modules/forms/signal-forms/ix-signal-error-dismiss.directive';
import { DatasetAclEditorStore } from 'app/pages/datasets/modules/permissions/stores/dataset-acl-editor.store';

@Component({
  selector: 'ix-acl-editor-save-controls',
  templateUrl: './acl-editor-save-controls.component.html',
  styleUrls: ['./acl-editor-save-controls.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    signalFormImports,
    TnFormFieldComponent,
    TnCheckboxComponent,
    RequiresRolesDirective,
    TnButtonComponent,
    TranslateModule,
  ],
})
export class AclEditorSaveControlsComponent {
  private store = inject(DatasetAclEditorStore);
  private dialogService = inject(DialogService);
  private translate = inject(TranslateService);
  private destroyRef = inject(DestroyRef);

  readonly canBeSaved = input(false);
  readonly ownerValues = input.required<{
    owner: string;
    ownerGroup: string;
    applyOwner: boolean;
    applyGroup: boolean;
  }>();

  private readonly saveParametersModel = signal({
    recursive: false,
    traverse: false,
  });

  /** Traverse only means something for a recursive save, and is only offered then. */
  protected readonly saveParameters = form(this.saveParametersModel, (path) => {
    hidden(path.traverse, { when: ({ valueOf }) => !valueOf(path.recursive) });
  });

  protected readonly helptext = helptextAcl;
  protected readonly Role = Role;

  constructor() {
    this.setRecursiveCheckboxWarning();
  }

  protected onSavePressed(): void {
    const saveParameters = this.saveParametersModel();

    this.store.saveAcl({
      recursive: saveParameters.recursive,
      traverse: saveParameters.recursive && saveParameters.traverse,
      owner: this.ownerValues().owner,
      ownerGroup: this.ownerValues().ownerGroup,
      applyOwner: this.ownerValues().applyOwner,
      applyGroup: this.ownerValues().applyGroup,
    });
  }

  /** Ticking Apply Recursively asks first; declining unticks it. */
  private setRecursiveCheckboxWarning(): void {
    toObservable(this.saveParameters.recursive().value).pipe(
      skip(1),
      filter(Boolean),
      switchMap(() => {
        return this.dialogService.confirm({
          title: this.translate.instant(helptextAcl.recursiveDialogTitle),
          message: this.translate.instant(helptextAcl.recursiveDialogMessage),
        });
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((confirmed) => {
      if (confirmed) {
        return;
      }

      this.saveParameters.recursive().value.set(false);
    });
  }
}
