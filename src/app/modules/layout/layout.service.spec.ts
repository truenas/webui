import { ApplicationRef } from '@angular/core';
import { Router } from '@angular/router';
import { createServiceFactory, SpectatorService } from '@ngneat/spectator/jest';
import { LayoutService } from 'app/modules/layout/layout.service';

describe('LayoutService', () => {
  let spectator: SpectatorService<LayoutService>;
  let content: HTMLElement;

  const createService = createServiceFactory({
    service: LayoutService,
  });

  function render(): void {
    spectator.inject(ApplicationRef).tick();
  }

  beforeEach(() => {
    content = document.createElement('main');
    content.classList.add('rightside-content-hold');
    document.body.appendChild(content);
    content.scrollTop = 300;

    spectator = createService();
  });

  afterEach(() => {
    content.remove();
  });

  describe('setMobileDetailsOpen', () => {
    it('locks the page scroller at the top when the details open', () => {
      spectator.service.setMobileDetailsOpen(true);

      expect(content.classList).toContain('mobile-details-open');
      expect(content.scrollTop).toBe(0);
    });

    it('unlocks the page scroller and restores its position after the next render when the details close', () => {
      spectator.service.setMobileDetailsOpen(true);

      spectator.service.setMobileDetailsOpen(false);
      expect(content.classList).not.toContain('mobile-details-open');
      expect(content.scrollTop).toBe(0);

      render();
      expect(content.scrollTop).toBe(300);
    });

    it('changes nothing when the details are closed while not open', () => {
      spectator.service.setMobileDetailsOpen(false);
      render();

      expect(content.classList).not.toContain('mobile-details-open');
      expect(content.scrollTop).toBe(300);
    });

    it('keeps the position from the first opening when asked to open again', () => {
      spectator.service.setMobileDetailsOpen(true);
      content.scrollTop = 50;

      spectator.service.setMobileDetailsOpen(true);
      spectator.service.setMobileDetailsOpen(false);
      render();

      expect(content.scrollTop).toBe(300);
    });
  });

  describe('navigatePreservingScroll', () => {
    const router = { navigate: jest.fn(() => Promise.resolve(true)) } as unknown as Router;

    it('restores the scroll position once the navigation ends', async () => {
      const navigation = spectator.service.navigatePreservingScroll(router, ['/apps']);
      content.scrollTop = 120;
      await navigation;

      expect(content.scrollTop).toBe(300);
    });

    it('leaves the scroller at the top when mobile details opened during the navigation', async () => {
      const navigation = spectator.service.navigatePreservingScroll(router, ['/datasets', 'pool']);
      spectator.service.setMobileDetailsOpen(true);
      await navigation;

      expect(content.scrollTop).toBe(0);
    });
  });
});
