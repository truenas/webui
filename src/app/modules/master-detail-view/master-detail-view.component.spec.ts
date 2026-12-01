import { BreakpointObserver } from '@angular/cdk/layout';
import { Router } from '@angular/router';
import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { MockDirective } from 'ng-mocks';
import { BehaviorSubject, Subject } from 'rxjs';
import { DetailsHeightDirective } from 'app/directives/details-height/details-height.directive';
import { LayoutService } from 'app/modules/layout/layout.service';
import { MasterDetailViewComponent } from 'app/modules/master-detail-view/master-detail-view.component';

describe('MasterDetailViewComponent', () => {
  let spectator: Spectator<MasterDetailViewComponent<string>>;
  let layoutService: LayoutService;
  const breakpoint$ = new BehaviorSubject({ matches: true, breakpoints: {} });

  const createComponent = createComponentFactory({
    component: MasterDetailViewComponent<string>,
    overrideComponents: [
      [
        MasterDetailViewComponent,
        {
          remove: { imports: [DetailsHeightDirective] },
          add: { imports: [MockDirective(DetailsHeightDirective)] },
        },
      ],
    ],
    providers: [
      mockProvider(LayoutService),
      mockProvider(Router, { events: new Subject() }),
      mockProvider(BreakpointObserver, { observe: jest.fn(() => breakpoint$) }),
    ],
  });

  function setMobileView(matches: boolean): void {
    breakpoint$.next({ matches, breakpoints: {} });
    spectator = createComponent({ props: { selectedItem: 'item' } });
    layoutService = spectator.inject(LayoutService);
    jest.mocked(layoutService.setMobileDetailsOpen).mockClear();
  }

  function toggle(value: boolean): void {
    spectator.component.toggleShowMobileDetails(value);
    spectator.detectChanges();
  }

  describe('in mobile view', () => {
    beforeEach(() => setMobileView(true));

    it('locks the page scroller while the details are open', () => {
      toggle(true);
      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(true);

      toggle(false);
      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(false);
    });

    it('unlocks the page scroller when the selected item goes away', () => {
      toggle(true);

      spectator.setInput('selectedItem', null);

      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(false);
    });

    it('unlocks the page scroller when the component is destroyed', () => {
      toggle(true);

      spectator.fixture.destroy();

      expect(layoutService.setMobileDetailsOpen).toHaveBeenLastCalledWith(false);
    });
  });

  describe('in desktop view', () => {
    beforeEach(() => setMobileView(false));

    it('does not lock the page scroller when the details open', () => {
      toggle(true);

      expect(layoutService.setMobileDetailsOpen).not.toHaveBeenCalledWith(true);
    });
  });
});
