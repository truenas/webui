import { ChangeDetectionStrategy, Component } from '@angular/core';
import { createHostFactory, SpectatorHost } from '@ngneat/spectator/jest';
import { OverflowHintDirective } from 'app/directives/overflow-hint/overflow-hint.directive';

@Component({
  selector: 'ix-test-host',
  template: '<div ixOverflowHint class="scroller"><div class="content"></div></div>',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [OverflowHintDirective],
})
class TestHostComponent {}

describe('OverflowHintDirective', () => {
  let spectator: SpectatorHost<TestHostComponent>;
  let scroller: HTMLElement;

  const createHost = createHostFactory({
    component: TestHostComponent,
    imports: [OverflowHintDirective],
  });

  function setMetrics(metrics: { scrollHeight: number; clientHeight: number; scrollTop: number }): void {
    Object.defineProperty(scroller, 'scrollHeight', { configurable: true, value: metrics.scrollHeight });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: metrics.clientHeight });
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: metrics.scrollTop });
  }

  function triggerResize(): void {
    const observerMock = jest.mocked(ResizeObserver).mock;
    const index = observerMock.results.findIndex(({ value }) => {
      return jest.mocked((value as ResizeObserver).observe).mock.calls.some(([target]) => target === scroller);
    });
    observerMock.calls[index][0]([], observerMock.results[index].value as ResizeObserver);
    spectator.detectChanges();
  }

  function scroll(scrollTop: number): void {
    Object.defineProperty(scroller, 'scrollTop', { configurable: true, value: scrollTop });
    spectator.dispatchFakeEvent(scroller, 'scroll');
    spectator.detectChanges();
  }

  beforeEach(() => {
    jest.mocked(ResizeObserver).mockClear();
    spectator = createHost('<ix-test-host></ix-test-host>', { detectChanges: false });
    scroller = spectator.query('.scroller')!;
  });

  it('sets the class when content is hidden below', () => {
    setMetrics({ scrollHeight: 1000, clientHeight: 500, scrollTop: 0 });
    spectator.detectChanges();

    expect(scroller).toHaveClass('has-more-below');
  });

  it('does not set the class when the content fits', () => {
    setMetrics({ scrollHeight: 500, clientHeight: 500, scrollTop: 0 });
    spectator.detectChanges();

    expect(scroller).not.toHaveClass('has-more-below');
  });

  it('clears the class once scrolled to the end and sets it again when scrolled back', () => {
    setMetrics({ scrollHeight: 1000, clientHeight: 500, scrollTop: 0 });
    spectator.detectChanges();

    scroll(500);
    expect(scroller).not.toHaveClass('has-more-below');

    scroll(200);
    expect(scroller).toHaveClass('has-more-below');
  });

  it('re-evaluates when the host or its content is resized', () => {
    setMetrics({ scrollHeight: 500, clientHeight: 500, scrollTop: 0 });
    spectator.detectChanges();
    expect(scroller).not.toHaveClass('has-more-below');

    setMetrics({ scrollHeight: 800, clientHeight: 500, scrollTop: 0 });
    triggerResize();
    expect(scroller).toHaveClass('has-more-below');

    setMetrics({ scrollHeight: 800, clientHeight: 800, scrollTop: 0 });
    triggerResize();
    expect(scroller).not.toHaveClass('has-more-below');
  });

  it('observes the host and its children', () => {
    spectator.detectChanges();

    const observer = jest.mocked(ResizeObserver).mock.results[0].value as ResizeObserver;
    const observed = jest.mocked(observer.observe).mock.calls.map(([target]) => target);
    expect(observed).toEqual([scroller, spectator.query('.content')]);
  });
});
