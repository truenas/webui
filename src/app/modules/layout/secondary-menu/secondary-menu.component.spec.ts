import { createComponentFactory, mockProvider, Spectator } from '@ngneat/spectator/jest';
import { StoreModule } from '@ngrx/store';
import { of } from 'rxjs';
import { adapter, alertReducer, alertsInitialState } from 'app/modules/alerts/store/alert.reducer';
import { alertStateKey } from 'app/modules/alerts/store/alert.selectors';
import { SecondaryMenuComponent } from 'app/modules/layout/secondary-menu/secondary-menu.component';
import { DocsUrlService } from 'app/services/docs-url.service';

describe('SecondaryMenuComponent', () => {
  let spectator: Spectator<SecondaryMenuComponent>;
  const createComponent = createComponentFactory({
    component: SecondaryMenuComponent,
    imports: [
      StoreModule.forRoot({
        [alertStateKey]: alertReducer,
      }, {
        initialState: {
          [alertStateKey]: adapter.setAll([], alertsInitialState),
        },
      }),
    ],
    providers: [
      mockProvider(DocsUrlService, { versioned: jest.fn((url: string) => url) }),
    ],
  });

  beforeEach(() => {
    spectator = createComponent({
      props: {
        menuName: 'credentials',
      },
    });
  });

  it('renders a list of submenu items', () => {
    spectator.setInput({
      subMenuItems: [
        {
          name: 'Users',
          state: 'users',
        },
        {
          name: 'Groups',
          state: 'groups',
        },
      ],
    });

    const items = spectator.queryAll('.sidebar-list-item a');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveText('Users');
    expect(items[1]).toHaveText('Groups');
    expect(items[0]).toHaveAttribute('href', '/credentials/users');
    expect(items[1]).toHaveAttribute('href', '/credentials/groups');
  });

  it('does not render items that have isVisible$ resolve to false', () => {
    spectator.setInput({
      subMenuItems: [
        {
          name: 'Users',
          state: 'users',
        },
        {
          name: 'Groups',
          state: 'groups',
          isVisible$: of(false),
        },
      ],
    });

    const items = spectator.queryAll('.sidebar-list-item a');
    expect(items).toHaveLength(1);
    expect(items[0]).toHaveText('Users');
  });
});
