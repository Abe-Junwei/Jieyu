import { describe, expect, it } from 'vitest';
import { allowedHelpExternal, helpCsp, resolveHelpFile } from './helpDocument';

describe('read-only help documents', () => {
  it('serves only the help root and explicit resource formats', () => {
    expect(resolveHelpFile('/bundle/help', 'jieyu-help://local/')).toMatchObject({
      file: '/bundle/help/index.html',
      mime: 'text/html; charset=utf-8',
    });
    expect(
      resolveHelpFile('/bundle/help', 'jieyu-help://local/save-recovery.html#close'),
    ).toMatchObject({ route: '/save-recovery.html' });
    for (const url of [
      'file:///etc/passwd',
      'jieyu-app://local/',
      'jieyu-help://other/',
      'jieyu-help://local/%2e%2e%2fsecret.html',
      'jieyu-help://local/%5csecret.html',
      'jieyu-help://local/readme.md',
      'jieyu-help://user@local/',
      'not-a-url',
    ])
      expect(resolveHelpFile('/bundle/help', url)).toBeNull();
  });

  it('does not grant script eval or arbitrary external navigation', () => {
    const csp = helpCsp(["'sha256-" + 'a'.repeat(43) + "='", "'unsafe-eval'"]);
    expect(csp).toContain("script-src 'self' 'sha256-");
    expect(csp).not.toContain('unsafe-eval');
    expect(allowedHelpExternal('https://github.com/Abe-Junwei/Jieyu')).toBe(true);
    for (const url of [
      'javascript:alert(1)',
      'file:///secret',
      'https://github.com.evil.test/',
      'https://user@github.com/',
    ])
      expect(allowedHelpExternal(url)).toBe(false);
  });
});
