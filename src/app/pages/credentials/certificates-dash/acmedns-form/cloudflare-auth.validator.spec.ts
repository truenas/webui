import { TranslateService } from '@ngx-translate/core';
import { CloudflareAuthProblem, findCloudflareAuthProblem } from './cloudflare-auth.validator';

describe('findCloudflareAuthProblem', () => {
  const translate = { instant: (key: string) => key } as TranslateService;

  function find(attributes: Record<string, unknown>): string | undefined {
    return findCloudflareAuthProblem(attributes, translate)?.kind;
  }

  it('accepts an API token, or an email with an API key', () => {
    expect(find({ api_token: 'token' })).toBeUndefined();
    expect(find({ cloudflare_email: 'test@example.com', api_key: 'key' })).toBeUndefined();
  });

  it('asks for one of the two when neither is given', () => {
    expect(findCloudflareAuthProblem({ cloudflare_email: '', api_key: '', api_token: '' }, translate)).toEqual({
      kind: CloudflareAuthProblem.Missing,
      message: 'Either API Token or Cloudflare Email + API Key must be provided',
    });
  });

  it('refuses a token together with a key', () => {
    expect(find({ api_token: 'token', api_key: 'key' })).toBe(CloudflareAuthProblem.MutuallyExclusive);
  });

  it('refuses an email without a key, and a key without an email', () => {
    expect(find({ cloudflare_email: 'test@example.com' })).toBe(CloudflareAuthProblem.MissingApiKey);
    expect(find({ api_key: 'key' })).toBe(CloudflareAuthProblem.MissingEmail);
  });

  it('reports an invalid email before anything else, then a token together with a key', () => {
    expect(find({ cloudflare_email: 'nope', api_key: 'key', api_token: 'token' }))
      .toBe(CloudflareAuthProblem.InvalidEmail);
    expect(find({ cloudflare_email: 'test@example.com', api_key: 'key', api_token: 'token' }))
      .toBe(CloudflareAuthProblem.MutuallyExclusive);
  });

  it('counts whitespace, null and a missing attribute as blank', () => {
    expect(find({ cloudflare_email: '  ', api_key: null })).toBe(CloudflareAuthProblem.Missing);
    expect(find({ cloudflare_email: '  test@example.com  ', api_key: ' key ' })).toBeUndefined();
  });
});
