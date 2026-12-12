import { describe, expect, it } from 'vitest';
import './helpers/setupTestEnv';
import request from 'supertest';
import { app } from '../src/app';

function directives(header: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of header.split(';')) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (name) map.set(name, values.join(' '));
  }
  return map;
}

describe('Content-Security-Policy', () => {
  // An unknown route answers 404 without touching the database, but still gets helmet's headers.
  async function csp(): Promise<Map<string, string>> {
    const res = await request(app).get('/api/v1/__csp_probe__');
    const header = res.headers['content-security-policy'];
    expect(typeof header).toBe('string');
    return directives(String(header));
  }

  it('allows the OpenStreetMap tile host for images only', async () => {
    const map = await csp();
    expect(map.get('img-src')).toBe("'self' data: https://tile.openstreetmap.org");
  });

  it('allows Nominatim address search in connect-src and nothing else besides self', async () => {
    const map = await csp();
    expect(map.get('connect-src')).toBe("'self' https://nominatim.openstreetmap.org");
  });

  it('keeps the helmet defaults for the other directives', async () => {
    const map = await csp();
    expect(map.get('default-src')).toBe("'self'");
    expect(map.get('script-src')).toBe("'self'");
    expect(map.get('object-src')).toBe("'none'");
    expect(map.get('frame-ancestors')).toBe("'self'");
  });
});
