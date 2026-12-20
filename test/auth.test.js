import { describe, it, expect } from 'vitest';
import {
  adminConfigured, checkCredentials, constantTimeEqual, createAdminToken, verifyAdminToken, bearerToken, TOKEN_TTL_MS,
} from '../src/auth.js';
import { ADMIN_TOKEN_RE } from '../public/js/shared/validate.js';

const SECRET = 's'.repeat(40);
const env = { ADMIN_USER: 'anfitrion', ADMIN_PASS: 'clave-secreta', SESSION_SECRET: SECRET };
const NOW = 1_800_000_000_000;

describe('adminConfigured', () => {
  it('exige los tres secretos y un SESSION_SECRET de 32+ caracteres', () => {
    expect(adminConfigured(env)).toBe(true);
    expect(adminConfigured({ ...env, ADMIN_PASS: '' })).toBe(false);
    expect(adminConfigured({ ...env, ADMIN_USER: undefined })).toBe(false);
    expect(adminConfigured({ ...env, SESSION_SECRET: 'corto' })).toBe(false);
  });
});

describe('checkCredentials', () => {
  it('acepta solo usuario y contraseña exactos', async () => {
    expect(await checkCredentials(env, 'anfitrion', 'clave-secreta')).toBe(true);
    expect(await checkCredentials(env, 'anfitrion', 'clave-secret')).toBe(false);
    expect(await checkCredentials(env, 'Anfitrion', 'clave-secreta')).toBe(false);
    expect(await checkCredentials(env, '', '')).toBe(false);
  });

  it('falla siempre si el servidor no está configurado', async () => {
    expect(await checkCredentials({ ...env, SESSION_SECRET: '' }, 'anfitrion', 'clave-secreta')).toBe(false);
  });
});

describe('constantTimeEqual', () => {
  it('compara bytes', () => {
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(constantTimeEqual(new Uint8Array([1]), new Uint8Array([1, 2]))).toBe(false);
  });
});

describe('tokens de admin', () => {
  it('un token recién creado es válido y tiene el formato esperado', async () => {
    const { token, exp } = await createAdminToken(SECRET, NOW);
    expect(token).toMatch(ADMIN_TOKEN_RE);
    expect(exp).toBe(NOW + TOKEN_TTL_MS);
    expect(await verifyAdminToken(SECRET, token, NOW + 1000)).toEqual({ ok: true, exp });
  });

  it('caduca', async () => {
    const { token, exp } = await createAdminToken(SECRET, NOW);
    expect(await verifyAdminToken(SECRET, token, exp)).toEqual({ ok: false, reason: 'expired' });
  });

  it('rechaza tokens firmados con otro secreto (cambiar el secreto cierra las sesiones)', async () => {
    const { token } = await createAdminToken('x'.repeat(40), NOW);
    expect(await verifyAdminToken(SECRET, token, NOW)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rechaza tokens manipulados', async () => {
    const { token } = await createAdminToken(SECRET, NOW);
    const [v, payload, sig] = token.split('.');
    // Alargar la caducidad sin volver a firmar
    const forged = btoa(JSON.stringify({ sub: 'admin', iat: NOW, exp: NOW + 10 * TOKEN_TTL_MS }))
      .replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
    expect((await verifyAdminToken(SECRET, `${v}.${forged}.${sig}`, NOW)).ok).toBe(false);
    const flipped = sig[0] === 'A' ? 'B' + sig.slice(1) : 'A' + sig.slice(1);
    expect(await verifyAdminToken(SECRET, `${v}.${payload}.${flipped}`, NOW)).toEqual({ ok: false, reason: 'signature' });
  });

  it('rechaza basura y configuración incompleta', async () => {
    for (const bad of [undefined, '', 'abc', 'v2.a.b', 'v1.a', 'v1.a.b.c', 'v1.@@.##', 'x'.repeat(2000)]) {
      expect((await verifyAdminToken(SECRET, bad, NOW)).ok).toBe(false);
    }
    const { token } = await createAdminToken(SECRET, NOW);
    expect(await verifyAdminToken(undefined, token, NOW)).toEqual({ ok: false, reason: 'config' });
  });

  it('rechaza tokens emitidos en el futuro', async () => {
    const { token } = await createAdminToken(SECRET, NOW + 60 * 60 * 1000);
    expect(await verifyAdminToken(SECRET, token, NOW)).toEqual({ ok: false, reason: 'expired' });
  });
});

describe('bearerToken', () => {
  it('lee Authorization: Bearer', () => {
    const r = (h) => new Request('https://x/', { headers: h ? { Authorization: h } : {} });
    expect(bearerToken(r('Bearer abc.def'))).toBe('abc.def');
    expect(bearerToken(r('bearer   abc'))).toBe('abc');
    expect(bearerToken(r('Basic abc'))).toBeNull();
    expect(bearerToken(r(null))).toBeNull();
  });
});
