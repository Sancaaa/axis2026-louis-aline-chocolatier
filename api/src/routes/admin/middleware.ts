import { createMiddleware } from 'hono/factory';
import { Env } from '../../db/client';
import { AdminTokenPayload, verifyAdminToken } from '../../lib/auth';

export const requireAdmin = createMiddleware<{
  Bindings: Env;
  Variables: { admin: AdminTokenPayload };
}>(async (c, next) => {
  const auth = c.req.header('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!token) {
    return c.json({ error: 'Unauthorized. Admin login required.' }, 401);
  }
  const secret = c.env.JWT_SECRET || 'louis-aline-axis-2026-dev-secret-change-in-prod';
  const payload = await verifyAdminToken(token, secret);
  if (!payload) {
    return c.json({ error: 'Invalid or expired admin session.' }, 401);
  }
  c.set('admin', payload);
  await next();
});
