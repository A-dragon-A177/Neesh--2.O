import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('Issue 5: Dev auth secrets and production isolation', () => {
  const srcRoot = path.resolve(__dirname, '../../../');

  it('devAuth.ts must not contain hardcoded personal email, real user ID, or dummy_jwt_secret literal', () => {
    const devAuthSrc = fs.readFileSync(path.join(srcRoot, 'lib/devAuth.ts'), 'utf8');
    expect(devAuthSrc).not.toContain('aabhishekg031@gmail.com');
    expect(devAuthSrc).not.toContain('be245461-817b-44c6-afae-04268248b19a');
    expect(devAuthSrc).not.toContain('dummy_jwt_secret');
  });

  it('Login.tsx must not statically import devAuth at module top level', () => {
    const loginSrc = fs.readFileSync(path.join(srcRoot, 'pages/Login.tsx'), 'utf8');
    expect(loginSrc).not.toMatch(/^import\s+.*from\s+["']@\/lib\/devAuth["']/m);
  });
});
