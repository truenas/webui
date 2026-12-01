import {
  Injectable, Injector, afterNextRender, inject,
} from '@angular/core';
import { NavigationExtras, Router } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { WINDOW } from 'app/helpers/window.helper';

@Injectable({
  providedIn: 'root',
})
export class LayoutService {
  private window = inject<Window>(WINDOW);
  private injector = inject(Injector);

  readonly hasCustomPageHeader$ = new BehaviorSubject<boolean>(false);

  /** The page scroller's position when mobile details were opened; null while they are closed. */
  private scrollTopBeforeMobileDetails: number | null = null;

  getContentContainer(): HTMLElement | null {
    return this.window.document.querySelector('.rightside-content-hold');
  }

  /**
   * Locks the page scroller while a master-detail page shows its details over the list on a phone.
   * The details are positioned inside the scroller's content, so scrolling it would move them and
   * show the list behind (#15090). Closing unlocks it and puts the list back where it was, once
   * the list is rendered again. Does nothing when the state doesn't change.
   */
  setMobileDetailsOpen(open: boolean): void {
    if (open === (this.scrollTopBeforeMobileDetails !== null)) {
      return;
    }

    const content = this.getContentContainer();
    if (open) {
      this.scrollTopBeforeMobileDetails = content?.scrollTop ?? 0;
      if (content) {
        content.scrollTop = 0;
        content.classList.add('mobile-details-open');
      }
      return;
    }

    const scrollTop = this.scrollTopBeforeMobileDetails ?? 0;
    this.scrollTopBeforeMobileDetails = null;
    if (!content) {
      return;
    }

    content.classList.remove('mobile-details-open');
    afterNextRender({
      read: () => {
        // Details opened again before the render would be scrolled away.
        if (this.scrollTopBeforeMobileDetails === null) {
          content.scrollTop = scrollTop;
        }
      },
    }, { injector: this.injector });
  }

  navigatePreservingScroll(
    router: Router,
    commands: Parameters<Router['navigate']>[0],
    extras?: NavigationExtras,
  ): Promise<boolean> | boolean {
    const content = this.getContentContainer();
    const scrollTop = content?.scrollTop ?? 0;
    const restoreScroll = (): void => {
      // Mobile details opened meanwhile keep the scroller at the top, and restore it themselves.
      if (content && this.scrollTopBeforeMobileDetails === null) {
        content.scrollTop = scrollTop;
      }
    };
    const navigateResult = router.navigate(commands, extras);
    if (navigateResult instanceof Promise) {
      return navigateResult.then((success) => {
        restoreScroll();
        return success;
      });
    }
    restoreScroll();
    return navigateResult;
  }
}
