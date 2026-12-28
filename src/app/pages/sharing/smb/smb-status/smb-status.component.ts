import {
  ChangeDetectionStrategy, Component, computed, input, inject, viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import {
  TnButtonComponent, TnTabComponent, TnTabsComponent, type TabChangeEvent,
} from '@truenas/ui-components';
import { UiSearchDirective } from 'app/directives/ui-search.directive';
import { PageHeaderComponent } from 'app/modules/page-header/page-title-header/page-header.component';
import { SmbStatusTab } from 'app/pages/sharing/smb/smb-status/smb-status-tab.enum';
import { smbStatusElements } from 'app/pages/sharing/smb/smb-status/smb-status.elements';
import { SmbLockListComponent } from './components/smb-lock-list/smb-lock-list.component';
import { SmbNotificationListComponent } from './components/smb-notification-list/smb-notification-list.component';
import { SmbSessionListComponent } from './components/smb-session-list/smb-session-list.component';
import { SmbShareListComponent } from './components/smb-share-list/smb-share-list.component';

const smbStatusTabs = Object.values(SmbStatusTab) as string[];

function toSmbStatusTab(slug: string): SmbStatusTab {
  return smbStatusTabs.includes(slug) ? slug as SmbStatusTab : SmbStatusTab.Sessions;
}

@Component({
  selector: 'ix-smb-status',
  templateUrl: './smb-status.component.html',
  styleUrls: ['./smb-status.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PageHeaderComponent,
    TnButtonComponent,
    TranslateModule,
    TnTabsComponent,
    TnTabComponent,
    SmbSessionListComponent,
    UiSearchDirective,
    SmbLockListComponent,
    SmbShareListComponent,
    SmbNotificationListComponent,
  ],
})
export class SmbStatusComponent {
  private translate = inject(TranslateService);
  private router = inject(Router);

  // The `:activeTab` route param matches any string; an unknown slug falls back to Sessions.
  readonly activeTab = input(SmbStatusTab.Sessions, { transform: toSmbStatusTab });
  protected readonly SmbStatusTab = SmbStatusTab;

  // One tab's list is mounted at a time, so at most one of these is set.
  private readonly sessionList = viewChild(SmbSessionListComponent);
  private readonly lockList = viewChild(SmbLockListComponent);
  private readonly shareList = viewChild(SmbShareListComponent);
  private readonly notificationList = viewChild(SmbNotificationListComponent);

  protected readonly navLinks = [{
    label: this.translate.instant('Sessions'),
    path: '/sharing/smb/status/sessions',
    slug: SmbStatusTab.Sessions,
  }, {
    label: this.translate.instant('Locks'),
    path: '/sharing/smb/status/locks',
    slug: SmbStatusTab.Locks,
  }, {
    label: this.translate.instant('Shares'),
    path: '/sharing/smb/status/shares',
    slug: SmbStatusTab.Shares,
  }, {
    label: this.translate.instant('Notifications'),
    path: '/sharing/smb/status/notifications',
    slug: SmbStatusTab.Notifications,
  }];

  protected readonly activeTabIndex = computed(() => {
    const index = this.navLinks.findIndex((link) => link.slug === this.activeTab());
    return index === -1 ? 0 : index;
  });

  protected onTabChange(event: TabChangeEvent): void {
    // tn-tabs re-emits the current index while initializing (index === previousIndex)
    // and the route-driven [selectedIndex] binding already reflects router state — only
    // a genuine user tab switch should navigate.
    if (event.index === event.previousIndex || event.index === this.activeTabIndex()) {
      return;
    }
    const link = this.navLinks[event.index];
    if (link) {
      this.router.navigate([link.path]);
    }
  }

  protected refresh(): void {
    (this.sessionList() ?? this.lockList() ?? this.shareList() ?? this.notificationList())?.loadData();
  }

  protected readonly searchableElements = smbStatusElements;
}
