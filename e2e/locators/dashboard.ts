/**
 * The Dashboard page and its widgets.
 *
 * Widget readouts are tagged `tnTestIdType="text"` and keyed by the widget's type, plus the entity
 * the widget's settings pick where there is one, as `e2e/CLAUDE.md` describes for dashboard
 * widgets. So a widget-level id is static, and a pool- or NIC-keyed one is a function. Neither
 * depends on which group or slot the widget sits in. Each readout holds the value alone, without
 * its label.
 */
import { kebabTestSegment } from './test-id';

export const dashboardLocators = {
  /** In the page header; replaced by the editing controls while the layout is being edited. */
  configure: '[data-test="button-configure-dashboard"]',

  /**
   * Configure mode's page controls. Their own ids are the bare `button-save` and `button-cancel`,
   * which the Card Editor's panel Save and the shared dialogs' Cancel also emit, so each is scoped
   * inside the container that holds them.
   */
  edit: {
    add: '[data-test="dashboard-edit-actions"] [data-test="button-add-group"]',
    save: '[data-test="dashboard-edit-actions"] [data-test="button-save"]',
    cancel: '[data-test="dashboard-edit-actions"] [data-test="button-cancel"]',
    /** Restores the default cards. Rendered only while the layout on screen differs from the default. */
    reset: '[data-test="dashboard-edit-actions"] [data-test="button-reset"]',
    /**
     * A group's Delete, by its index in the layout. Keyed by position, which `e2e/CLAUDE.md` rules
     * out for readouts, not for controls on a layout the test wrote itself.
     */
    deleteGroup: (index: number): string => `[data-test="button-delete-group-widget-${index}"]`,
    /** A group's Move down, by index. Visible only at phone width; hidden, not absent, on a desktop. */
    moveGroupDown: (index: number): string => `[data-test="button-move-down-widget-${index}"]`,
    /** The handle a group is dragged by, by index. */
    dragHandle: (index: number): string => `[data-test="button-drag-handle-widget-${index}"]`,
  },

  /** The Card Editor, opened by Add in the shared form side panel. */
  cardEditor: {
    panel: '[data-test="side-panel-widget-group-editor"]',
    /** A layout toggle, keyed by its label: `One large card` is the Full layout. */
    fullLayout: '[data-test="button-toggle-one-large-card"]',
    /** `Two half cards, one below another`: two Half slots. */
    halvesLayout: '[data-test="button-toggle-two-half-cards-one-below-another"]',
    /** `Four quarter cards in a two-by-two grid`: four Quarter slots. */
    quartersLayout: '[data-test="button-toggle-four-quarter-cards-in-a-two-by-two-grid"]',
    /** Slot 0 keeps the bare `button-slot`; later slots are `button-slot-<n>`. */
    firstSlot: '[data-test="button-slot"]',
    category: '[data-test="select-category"]',
    /** The CPU category. The option id comes from its label, `CPU`. */
    categoryCpu: '[data-test="option-category-cpu"]',
    type: '[data-test="select-type"]',
    /** The option labelled with the CPU widget's name, `CPU Overview`. */
    typeCpuOverview: '[data-test="option-type-cpu-overview"]',
    /** The Apps category, labelled `Apps`. */
    categoryApps: '[data-test="option-category-apps"]',
    /** The option labelled with the App Updates widget's name. */
    typeAppUpdates: '[data-test="option-type-app-updates"]',
    /** The panel's own Save, `[testId]="'save'"` in form-side-panel-container. */
    save: '[data-test="side-panel-widget-group-editor"] [data-test="button-save"]',
  },

  systemInfo: {
    /**
     * The appliance's hostname. On iX hardware it moves from the list to under the product image,
     * keeping the same id, and only one of the two is ever rendered.
     */
    hostname: '[data-test="text-system-info-active-hostname"]',
    /** The version string alone; the `rendered()` call beside it in the template emits nothing. */
    version: '[data-test="text-system-info-active-version"]',
    /**
     * The version's copy button. Every `ix-copy-button` emits this same static id, so it names one
     * button only on a layout holding a single System Information card.
     */
    copyVersion: '[data-test="button-copy-to-clipboard"]',
    /** Check for Updates, or Updates Available when the check found one. Both keep this id. */
    update: '[data-test="button-widget-sysinfo-update"]',
  },

  /** The CPU card, `cpu` in the registry and CPU Overview in the Card Editor. */
  cpu: {
    title: '[data-test="text-cpu-title"]',
  },

  cpuUsageBar: {
    title: '[data-test="text-cpu-usage-bar-title"]',
  },

  cpuTemperatureBar: {
    title: '[data-test="text-cpu-temperature-bar-title"]',
  },

  cpuUsageGauge: {
    title: '[data-test="text-cpu-usage-gauge-title"]',
  },

  cpuUsageRecent: {
    title: '[data-test="text-cpu-usage-recent-title"]',
  },

  /** Rendered by `ix-widget-datapoint`, which scopes `title` and `value` under the widget's type. */
  cpuModel: {
    title: '[data-test="text-cpu-model-widget-title"]',
    value: '[data-test="text-cpu-model-widget-value"]',
  },

  memory: {
    title: '[data-test="text-memory-title"]',
  },

  /** One tile per pool, the first six pools only. */
  storage: {
    reports: '[data-test="button-storage-reports"]',
    poolName: (pool: string): string => `[data-test="text-storage-${kebabTestSegment(pool)}-name"]`,
    /** The raw `pool.query` status, or "Unhealthy" for a pool that is ONLINE and not healthy. */
    poolStatus: (pool: string): string => `[data-test="text-storage-${kebabTestSegment(pool)}-status"]`,
    /** The Last Scrub (or Last Resilver) value: a date, a running scan's percentage, or "Never". */
    poolScan: (pool: string): string => `[data-test="text-storage-${kebabTestSegment(pool)}-scan"]`,
  },

  backupTasks: {
    title: '[data-test="text-backup-tasks-title"]',
  },

  /** The IPv4 Address card. Without a NIC in its settings it shows the first one. */
  ipv4Address: {
    title: (nic: string): string => `[data-test="text-ipv4-address-${kebabTestSegment(nic)}-title"]`,
    /** Every IPv4 alias, joined with newlines. An HA appliance renders a list instead. */
    value: (nic: string): string => `[data-test="text-ipv4-address-${kebabTestSegment(nic)}-value"]`,
  },

  /** The Interface card. Without a NIC in its settings it shows the first one. */
  interface: {
    name: (nic: string): string => `[data-test="text-interface-${kebabTestSegment(nic)}-name"]`,
    /** `linkStateLabelMap`'s label, rendered untranslated: `LINK STATE UP`. */
    linkState: (nic: string): string => `[data-test="text-interface-${kebabTestSegment(nic)}-link-state"]`,
  },

  /**
   * The App Updates card, `widget-app-updates.component.html`: the installed apps with
   * `upgrade_available`, by name. Full shows each app's row with its own Update; Half shows rows
   * without one; Quarter shows only the count. Update All is in Full's footer, Half's header and
   * Quarter's footer, under the one id. An app's ids go through the library's normalizer.
   */
  appUpdates: {
    title: '[data-test="text-app-updates-title"]',
    /** Beside the title at Full and Half: "<n> updates", or "Up to date". Absent while no app is installed. */
    status: '[data-test="text-app-updates-status"]',
    /** "All <n> apps are up to date" ("<n> app is …" for one) at Full and Half, "Up to date" at Quarter. */
    upToDate: '[data-test="text-app-updates-up-to-date"]',
    /** Quarter only: how many apps have an update, as a bare number. */
    count: '[data-test="text-app-updates-count"]',
    /** The header icon that opens Installed Apps. */
    installedApps: '[data-test="link-go-to-installed-apps"]',
    /** The no-apps state's link to Discover. */
    discoverApps: '[data-test="link-discover-apps"]',
    updateAll: '[data-test="button-app-updates-update-all"]',
    /** An app's row: its name, a link to the app's details. */
    app: (name: string): string => `[data-test="link-app-updates-${kebabTestSegment(name)}"]`,
    /** "1.0.5 → 1.1.0", "Revision 1.0.5 → 1.0.6", or "New image for the same tag". */
    change: (name: string): string => `[data-test="text-app-updates-${kebabTestSegment(name)}-change"]`,
    /** Full only. Opens the app's Update dialog. */
    update: (name: string): string => `[data-test="button-app-updates-${kebabTestSegment(name)}-update"]`,
  },

  /**
   * The chart buttons in the card headers, each opening its Reporting tab. The Storage card's is
   * `storage.reports`. The Interface card renders its header, and so this button, only at full size.
   */
  reportButtons: {
    cpu: '[data-test="button-cpu-go-to-reports"]',
    memory: '[data-test="button-memory-go-to-reports"]',
    network: '[data-test="button-network-reports"]',
    systemInfo: '[data-test="button-system-go-to-reports"]',
  },

  help: {
    documentation: '[data-test="link-documentation"]',
    forums: '[data-test="link-forums"]',
    newsletter: '[data-test="link-newsletter"]',
    /**
     * The card's copyright line. Scoped inside the card, because the sidebar renders the same
     * `ix-copyright-line`, and with it the same `link-copyright`.
     */
    copyright: '[data-test="card-help"] [data-test="link-copyright"]',
  },
} as const;
