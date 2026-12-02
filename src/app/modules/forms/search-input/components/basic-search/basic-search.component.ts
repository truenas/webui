import {
  AfterViewInit,
  ChangeDetectionStrategy, Component, input, model, output, viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import {
  TnIconComponent, TnInputComponent, TnTestIdDirective, TnTooltipDirective,
} from '@truenas/ui-components';

@Component({
  selector: 'ix-basic-search',
  templateUrl: './basic-search.component.html',
  styleUrls: ['./basic-search.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TnIconComponent,
    TnInputComponent,
    TnTooltipDirective,
    TnTestIdDirective,
    FormsModule,
    TranslateModule,
  ],
})
export class BasicSearchComponent implements AfterViewInit {
  readonly query = model<string>();
  readonly allowAdvanced = input(false);
  readonly placeholder = input<string>('');
  /** Focuses the field on render. Turn off where the search is not the page's main control, such as on a card. */
  readonly autoFocus = input(true);

  readonly switchToAdvanced = output();
  readonly runSearch = output();

  private readonly searchInput = viewChild(TnInputComponent);

  ngAfterViewInit(): void {
    if (this.autoFocus()) {
      this.focusInput();
    }
  }

  protected resetInput(): void {
    this.query.set('');
    this.runSearch.emit();
    this.focusInput();
  }

  private focusInput(): void {
    this.searchInput()?.inputEl()?.nativeElement?.focus();
  }
}
