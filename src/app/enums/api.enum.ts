export enum ApiErrorName {
  NotAuthenticated = 'ENOTAUTHENTICATED',
  NoAccess = 'EACCES',
  NoMemory = 'ENOMEM',
  NoNetwork = 'ENONET',
  AlreadyExists = 'EEXIST',
  Again = 'EAGAIN',
  Fault = 'EFAULT',
  Validation = 'EINVAL',
  NotSupported = 'ENOTSUP', // Also `errno.EOPNOTSUPP`, the same number on Linux.
  ConnectionReset = 'ECONNRESET',
  TimedOut = 'ETIMEDOUT',
  NetworkUnreachable = 'ENETUNREACH',
}

export const apiErrorNames = new Map<ApiErrorName, string>([
  [ApiErrorName.NotAuthenticated, 'Not Authenticated'],
  [ApiErrorName.NoAccess, 'Access Error'],
  [ApiErrorName.NoMemory, 'No Memory'],
  [ApiErrorName.AlreadyExists, 'Already Exists'],
  [ApiErrorName.Again, 'Try Again'],
  [ApiErrorName.Validation, 'Validation Error'],
]);

export enum JsonRpcErrorCode {
  InvalidRequest = -32600,
  MethodNotFound = -32601,
  InvalidParams = -32602,
  InternalError = -32603,
  TooManyConcurrentCalls = -32000,
  CallError = -32001,
}

export enum CollectionChangeType {
  Changed = 'changed',
  Added = 'added',
  Removed = 'removed',
}

export enum ShellMessageType {
  Connected = 'connected',
  Failed = 'failed',
}

/**
 * Error codes the shell endpoint reports in a `failed` message.
 */
export enum ShellErrorCode {
  NoAccess = 13,
  NotAuthenticated = 207,
}
