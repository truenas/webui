import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { auditRoutes } from 'app/pages/audit/audit.routes';

@Component({
  selector: 'ix-audit-stub',
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class AuditStubComponent {}

describe('auditRoutes', () => {
  beforeEach(() => {
    const legacyRoute = auditRoutes.find((route) => route.path === ':options') as Route;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{
          path: 'system/audit',
          children: [
            { path: '', component: AuditStubComponent, pathMatch: 'full' },
            legacyRoute,
          ],
        }]),
      ],
    });
  });

  it('replaces a legacy JSON segment with the equivalent query params', async () => {
    const segment = JSON.stringify({
      service: 'SMB',
      sorting: { propertyName: 'username', direction: 'asc', active: 1 },
      pagination: { pageNumber: 2, pageSize: 50 },
      searchQuery: { isBasicQuery: true, query: 'bob' },
    });

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/system/audit/${encodeURIComponent(segment)}`);

    expect(TestBed.inject(Router).url).toBe('/system/audit?service=SMB&sort=username&page=2&search=bob');
  });

  it('opens the page with its defaults when the legacy segment cannot be read', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(`/system/audit/${encodeURIComponent('{"pagination":{"pageSi')}`);

    expect(TestBed.inject(Router).url).toBe('/system/audit');
  });
});
