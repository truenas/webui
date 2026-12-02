import { inject } from '@angular/core';
import { Router, Routes } from '@angular/router';
import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { AuditComponent } from 'app/pages/audit/audit.component';
import { auditPagePath, legacyAuditQueryParams } from 'app/pages/audit/utils/audit-query-params.utils';

export const auditRoutes: Routes = [
  {
    path: '',
    data: { title: T('Audit') },
    component: AuditComponent,
    pathMatch: 'full',
  },
  {
    // Links made before the state moved to query parameters carry it as one JSON segment.
    path: ':options',
    pathMatch: 'full',
    redirectTo: ({ params }) => inject(Router).createUrlTree([auditPagePath], {
      queryParams: legacyAuditQueryParams(params.options as string),
    }),
  },
];
