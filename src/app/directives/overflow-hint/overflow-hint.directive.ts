import {
  AfterViewInit, DestroyRef, Directive, ElementRef, inject, signal,
} from '@angular/core';

/**
 * Sets `has-more-below` on a scrolling host while it can scroll further down, so its stylesheet can show
 * that the content goes on, e.g. with a bottom fade. Overlay scrollbars stay hidden until the user scrolls,
 * so without a cue a cut-off list looks complete.
 *
 * Re-evaluated on scroll and whenever the host, or a child it had when first rendered, changes size.
 */
@Directive({
  selector: '[ixOverflowHint]',
  host: {
    '[class.has-more-below]': 'hasMoreBelow()',
    '(scroll)': 'update()',
  },
})
export class OverflowHintDirective implements AfterViewInit {
  private element = inject<ElementRef<HTMLElement>>(ElementRef);
  private destroyRef = inject(DestroyRef);

  protected readonly hasMoreBelow = signal(false);

  ngAfterViewInit(): void {
    const host = this.element.nativeElement;
    const resizeObserver = new ResizeObserver(() => this.update());
    resizeObserver.observe(host);
    Array.from(host.children).forEach((child) => resizeObserver.observe(child));
    this.destroyRef.onDestroy(() => resizeObserver.disconnect());

    this.update();
  }

  protected update(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.element.nativeElement;
    // scrollTop can be fractional on zoomed or high-DPI screens, so allow a pixel at the end.
    this.hasMoreBelow.set(scrollHeight - clientHeight - scrollTop > 1);
  }
}
