import { ShellErrorCode } from 'app/enums/api.enum';

export interface ShellConnectedEvent {
  id?: string;
  connected: boolean;
}

export type ResizeShellRequest = [
  connectionId: string,
  cols: number,
  rows: number,
];

export interface ShellFailedEvent {
  error: ShellErrorCode;
  reason: string;
}
