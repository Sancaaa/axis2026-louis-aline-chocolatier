import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { Env } from './db/client';
import { storefrontRoutes } from './routes/storefront';
import { orderRoutes } from './routes/orders';
import { adminAuthRoutes } from './routes/admin/auth';
import { adminAnalyticsRoutes } from './routes/admin/analytics';
import { adminInventoryRoutes } from './routes/admin/inventory';
import { adminIngredientsRoutes } from './routes/admin/ingredients';
import { adminOrdersRoutes } from './routes/admin/orders';
import { adminFinanceRoutes } from './routes/admin/finance';
import { adminStudioRoutes } from './routes/admin/studio';
import { adminExpiryRoutes } from './routes/admin/expiry';

const app = new Hono<{ Bindings: Env }>();

app.use(
  '/api/*',
  cors({
    origin: '*',
    allowMethods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization'],
  })
);

app.get('/api/health', (c) =>
  c.json({
    ok: true,
    service: 'louis-aline-api',
    timestamp: new Date().toISOString(),
  })
);

app.route('/api/storefront', storefrontRoutes);
app.route('/api/orders', orderRoutes);
app.route('/api/admin/auth', adminAuthRoutes);
app.route('/api/admin/analytics', adminAnalyticsRoutes);
app.route('/api/admin/inventory', adminInventoryRoutes);
app.route('/api/admin/ingredients', adminIngredientsRoutes);
app.route('/api/admin/orders', adminOrdersRoutes);
app.route('/api/admin/finance', adminFinanceRoutes);
app.route('/api/admin/studio', adminStudioRoutes);
app.route('/api/admin/expiry', adminExpiryRoutes);

app.onError((err, c) => {
  console.error('Unhandled Worker error:', err);
  return c.json({ error: err.message || 'Internal Server Error' }, 500);
});

export default app;
