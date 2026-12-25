import { Hono } from 'hono';
import { eq } from 'drizzle-orm';
import { Env, getDb } from '../../db/client';
import { adminUsers } from '../../db/schema';
import { ensureSeeded } from '../../db/seed';
import { hashPassword, signAdminToken } from '../../lib/auth';
import { requireAdmin } from './middleware';

export const adminAuthRoutes = new Hono<{ Bindings: Env }>();

adminAuthRoutes.post('/login', async (c) => {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid request body.' }, 400);
  }

  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) {
    return c.json({ error: 'Email and password are required.' }, 400);
  }

  const db = getDb(c.env.DB);
  await ensureSeeded(c.env.DB, db);

  const rows = await db.select().from(adminUsers).where(eq(adminUsers.email, email));
  const user = rows[0];
  if (!user) return c.json({ error: 'Invalid email or password.' }, 401);

  const hash = await hashPassword(password);
  if (hash !== user.passwordHash) return c.json({ error: 'Invalid email or password.' }, 401);

  const secret = c.env.JWT_SECRET || 'louis-aline-axis-2026-dev-secret-change-in-prod';
  const token = await signAdminToken({ sub: user.id, email: user.email, name: user.name, role: user.role }, secret);

  return c.json({
    token,
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
  });
});

adminAuthRoutes.get('/me', requireAdmin, (c) => {
  const admin = c.get('admin');
  return c.json({ user: { id: admin.sub, email: admin.email, name: admin.name, role: admin.role } });
});
