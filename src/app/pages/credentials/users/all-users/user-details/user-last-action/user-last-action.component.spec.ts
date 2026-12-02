import { PRIMARY_OUTLET, RouterLink } from '@angular/router';
import { byText } from '@ngneat/spectator';
import { createComponentFactory, Spectator } from '@ngneat/spectator/jest';
import { CallResponse } from '@truenas/api-client';
import { MockComponent } from 'ng-mocks';
import { mockApi, mockCall } from 'app/core/testing/utils/mock-api.utils';
import { AuditEvent } from 'app/enums/audit.enum';
import { AuditEntry } from 'app/interfaces/audit/audit.interface';
import { IxDateComponent } from 'app/modules/dates/pipes/ix-date/ix-date.component';
import { ApiService } from 'app/modules/websocket/api.service';
import { WebUiApiDirectory } from 'app/modules/websocket/typed-api/typed-api-client.token';
import { UserLastActionComponent } from 'app/pages/credentials/users/all-users/user-details/user-last-action/user-last-action.component';

describe('UserLastActionComponent', () => {
  let spectator: Spectator<UserLastActionComponent>;

  const createComponent = createComponentFactory({
    component: UserLastActionComponent,
    imports: [
      MockComponent(IxDateComponent),
    ],
    providers: [
      mockApi([
        mockCall('audit.query', [{
          event: AuditEvent.Login,
          message_timestamp: 1749822469,
        }] as AuditEntry[] as unknown as CallResponse<WebUiApiDirectory, 'audit.query'>),
      ]),
    ],
  });

  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('loads last action lazily and displays it', async () => {
    spectator = createComponent({ props: { username: 'john' } });

    expect(spectator.query('ngx-skeleton-loader')).toBeTruthy();

    await jest.advanceTimersByTimeAsync(500);
    spectator.detectChanges();

    expect(spectator.inject(ApiService).call).toHaveBeenCalledWith('audit.query', [{
      'query-filters': [['username', '=', 'john']],
      'query-options': { limit: 1, order_by: ['-message_timestamp'] },
    }]);
    expect(spectator.query('ngx-skeleton-loader')).toBeNull();
    expect(spectator.query('.label')).toHaveText('Last Action:');
    expect(spectator.query('.value')).toHaveText('LOGIN');
    expect(spectator.query(IxDateComponent, { parentSelector: '.value' }).date).toBe(1749822469 * 1000);
  });

  it('only queries the user that is left selected when switching users quickly', async () => {
    spectator = createComponent({ props: { username: 'john' } });

    await jest.advanceTimersByTimeAsync(100);
    spectator.setInput('username', 'mary');
    await jest.advanceTimersByTimeAsync(500);

    const api = spectator.inject(ApiService);
    expect(api.call).toHaveBeenCalledTimes(1);
    expect(api.call).toHaveBeenCalledWith('audit.query', [{
      'query-filters': [['username', '=', 'mary']],
      'query-options': { limit: 1, order_by: ['-message_timestamp'] },
    }]);
  });

  it('has a Search Logs link that takes user to the audit page', async () => {
    spectator = createComponent({ props: { username: 'john' } });

    await jest.runAllTimersAsync();
    spectator.detectChanges();

    expect(spectator.query(byText('See Logs'))).toExist();
    const urlTree = spectator.query(RouterLink)!.urlTree!;

    expect(urlTree.root.children[PRIMARY_OUTLET].segments.map((segment) => segment.path)).toEqual(['system', 'audit']);
    expect(urlTree.queryParams).toEqual({ filters: '[["username","=","john"]]' });
  });
});
