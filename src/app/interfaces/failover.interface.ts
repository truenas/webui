export interface FailoverConfig {
  disabled: boolean;
  id: number;
  master: boolean;
  timeout: number;
}

// Middleware ignores `master` on update since NAS-145913 and keeps it only for backwards compatibility.
export type FailoverUpdate = Omit<FailoverConfig, 'id' | 'master'>;

export interface FailoverUpgradeParams {
  resume?: boolean;
  resume_manual?: boolean;
}
