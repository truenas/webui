import { ShellErrorCode } from 'app/enums/api.enum';

export interface ShellConnectedEvent {
  id?: string;
  connected: boolean;
}

export interface ShellFailedEvent {
  error: ShellErrorCode;
  reason: string;
}
