import { marker as T } from '@biesbjerg/ngx-translate-extract-marker';
import { WidgetCategory } from 'app/pages/dashboard/types/widget-category.enum';
import { dashboardWidget } from 'app/pages/dashboard/types/widget-component.interface';
import { SlotSize } from 'app/pages/dashboard/types/widget.interface';
import { WidgetAppUpdatesComponent } from 'app/pages/dashboard/widgets/apps/widget-app-updates/widget-app-updates.component';

export const appUpdatesWidget = dashboardWidget({
  name: T('App Updates'),
  supportedSizes: [SlotSize.Full, SlotSize.Half, SlotSize.Quarter],
  category: WidgetCategory.Apps,
  component: WidgetAppUpdatesComponent,
});
