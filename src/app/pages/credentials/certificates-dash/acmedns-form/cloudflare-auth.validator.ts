import { ValidationError } from '@angular/forms/signals';
import { TranslateService } from '@ngx-translate/core';

export enum CloudflareAuthProblem {
  InvalidEmail = 'cloudflareEmailInvalid',
  MutuallyExclusive = 'cloudflareMutuallyExclusive',
  MissingApiKey = 'cloudflareApiKey',
  MissingEmail = 'cloudflareEmailRequired',
  Missing = 'cloudflareAuth',
}

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isCloudflareAuthProblem(kind: string): boolean {
  return Object.values<string>(CloudflareAuthProblem).includes(kind);
}

/**
 * Cloudflare takes either an API token, or an email with the global API key. Returns the first problem with what
 * was filled in, or `null`.
 */
export function findCloudflareAuthProblem(
  attributes: Record<string, unknown>,
  translate: TranslateService,
): ValidationError | null {
  const email = getText(attributes.cloudflare_email);
  const apiKey = getText(attributes.api_key);
  const apiToken = getText(attributes.api_token);

  if (email && !emailRegex.test(email)) {
    return {
      kind: CloudflareAuthProblem.InvalidEmail,
      message: translate.instant('Cloudflare Email must be a valid email address'),
    };
  }
  if (apiToken && apiKey) {
    return {
      kind: CloudflareAuthProblem.MutuallyExclusive,
      message: translate.instant(
        'You can use either an API Token or the combination of Cloudflare Email + API Key, but not both',
      ),
    };
  }
  if (email && !apiKey) {
    return {
      kind: CloudflareAuthProblem.MissingApiKey,
      message: translate.instant('Cloudflare Email requires Global API Key'),
    };
  }
  if (apiKey && !email) {
    return {
      kind: CloudflareAuthProblem.MissingEmail,
      message: translate.instant('API Key requires Cloudflare Email'),
    };
  }
  if (!apiToken && !apiKey) {
    return {
      kind: CloudflareAuthProblem.Missing,
      message: translate.instant('Either API Token or Cloudflare Email + API Key must be provided'),
    };
  }
  return null;
}

function getText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}
