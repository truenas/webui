import { BreakpointObserver, Breakpoints, BreakpointState } from '@angular/cdk/layout';
import {
  Component, ChangeDetectionStrategy, AfterViewInit, signal, ChangeDetectorRef, DestroyRef, input, output, DOCUMENT,
  inject, computed, effect,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationSkipped, NavigationStart, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { TnCardComponent } from '@truenas/ui-components';
import { filter } from 'rxjs';
import { DetailsHeightDirective } from 'app/directives/details-height/details-height.directive';
import { MobileBackButtonComponent } from 'app/modules/buttons/mobile-back-button/mobile-back-button.component';
import { LayoutService } from 'app/modules/layout/layout.service';
import { FocusService } from 'app/services/focus.service';

@Component({
  selector: 'ix-master-detail-view',
  templateUrl: './master-detail-view.component.html',
  styleUrls: ['./master-detail-view.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DetailsHeightDirective,
    MobileBackButtonComponent,
    TnCardComponent,
    TranslateModule,
  ],
  exportAs: 'masterDetailViewContext',
})
export class MasterDetailViewComponent<T> implements AfterViewInit {
  private breakpointObserver = inject(BreakpointObserver);
  private cdr = inject(ChangeDetectorRef);
  private router = inject(Router);
  private focusService = inject(FocusService);
  private document = inject<Document>(DOCUMENT);
  private destroyRef = inject(DestroyRef);
  private layoutService = inject(LayoutService);

  readonly selectedItem = input<T | null>(null);
  readonly showDetails = input<boolean | null>(true);
  readonly mobileDetailsClosed = output();
  readonly showMobileDetails = signal<boolean>(false);
  readonly isMobileView = signal<boolean>(false);

  /** Whether the details are drawn over the list, as `.details-container-mobile` in the template. */
  private readonly isShowingMobileDetails = computed(() => {
    return this.showMobileDetails() && this.isMobileView() && !!this.selectedItem() && !!this.showDetails();
  });

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationSkipped || event instanceof NavigationStart),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => this.toggleShowMobileDetails(false));

    // Follows the template rather than the toggle, so the page scroller is unlocked whenever the
    // overlay goes away: the selected item removed, or the screen widened past the mobile layout.
    effect(() => this.layoutService.setMobileDetailsOpen(this.isShowingMobileDetails()));
    this.destroyRef.onDestroy(() => this.layoutService.setMobileDetailsOpen(false));
  }

  ngAfterViewInit(): void {
    this.breakpointObserver
      .observe([Breakpoints.XSmall, Breakpoints.Small, Breakpoints.Medium])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state: BreakpointState) => {
        this.isMobileView.set(!!state.matches);
      });
  }

  toggleShowMobileDetails(value: boolean): void {
    this.showMobileDetails.set(value);

    if (!value) {
      this.mobileDetailsClosed.emit();
    }

    setTimeout(() => {
      if (value) {
        this.focusService.focusElementById('mobile-back-button');
      } else {
        // Without preventScroll, focusing would scroll the list back to its top.
        this.focusService.focusFirstFocusableElement(this.document.querySelector('main'), { preventScroll: true });
      }
    });
  }
}
