import { Router, type NextFunction, type Response } from 'express';
import { pool } from '../db/index.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { requireCsrf } from '../middleware/security.ts';

// Owner-only private merchant list (Mahmoud's personal page).
// Data lives only in PostgreSQL, keyed to the owner account id.
// Nothing here is seeded from code or shipped in the public bundle.

let tableEnsured = false;
async function ensureTable(): Promise<void> {
  if (tableEnsured) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS owner_private_merchants (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      owner_user_id UUID NOT NULL,
      name VARCHAR(255) NOT NULL,
      phone VARCHAR(32) NOT NULL,
      area VARCHAR(120) NOT NULL DEFAULT 'ما محددة',
      business VARCHAR(255) NOT NULL DEFAULT '',
      contacted BOOLEAN NOT NULL DEFAULT FALSE,
      contacted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (owner_user_id, phone)
    )`);
  await pool.query(`ALTER TABLE owner_private_merchants ADD COLUMN IF NOT EXISTS business VARCHAR(255) NOT NULL DEFAULT ''`);
  tableEnsured = true;
}

function requireOwner(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.roleCode !== 'owner') {
    res.status(403).json({
      error: 'Forbidden: owner only.',
      errorAr: 'هذه الصفحة خاصة بالمالك فقط.',
    });
    return;
  }
  next();
}

export function normalizeUaePhone(raw: unknown): string | null {
  let d = String(raw ?? '').replace(/\D/g, '');
  if (d.startsWith('971')) d = '0' + d.slice(3);
  else if (d.startsWith('5') && d.length === 9) d = '0' + d;
  if (/^05\d{8}$/.test(d) || /^0[246]\d{7}$/.test(d)) return d;
  return null;
}

export function createOwnerMerchantsRouter(): Router {
  const router = Router();
  const guard = [requireAuth, requireOwner];

  router.get('/owner/merchants', ...guard, async (req: AuthRequest, res) => {
    try {
      await ensureTable();
      const { rows } = await pool.query(
        `SELECT id, name, phone, area, business, contacted, contacted_at
           FROM owner_private_merchants
          WHERE owner_user_id = $1
          ORDER BY area, name`,
        [req.authUser!.id],
      );
      res.json({ merchants: rows, total: rows.length });
    } catch {
      res.status(500).json({ error: 'Failed to load private merchants.' });
    }
  });

  router.post('/owner/merchants/import', requireCsrf, ...guard, async (req: AuthRequest, res) => {
    try {
      await ensureTable();
      const list = Array.isArray(req.body?.merchants) ? req.body.merchants : [];
      if (list.length === 0 || list.length > 5000) {
        res.status(400).json({ error: 'merchants array required (1-5000).' });
        return;
      }
      const best = new Map<string, { name: string; area: string; business: string }>();
      let invalid = 0;
      for (const item of list) {
        const phone = normalizeUaePhone(item?.phone ?? item?.p);
        if (!phone) { invalid += 1; continue; }
        const name = String(item?.name ?? item?.n ?? '').trim().slice(0, 255) || 'بدون اسم';
        const area = String(item?.area ?? item?.a ?? '').trim().slice(0, 120) || 'ما محددة';
        const business = String(item?.business ?? item?.b ?? '').trim().slice(0, 255);
        const cur = best.get(phone);
        const score = (x: { name: string; area: string; business: string }) =>
          (x.area !== 'ما محددة' ? 1000 : 0) + (x.business ? 500 : 0) + x.name.length;
        if (!cur || score({ name, area, business }) > score(cur)) best.set(phone, { name, area, business });
      }
      let inserted = 0;
      let updated = 0;
      for (const [phone, v] of best) {
        const r = await pool.query(
          `INSERT INTO owner_private_merchants (owner_user_id, name, phone, area, business)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (owner_user_id, phone)
           DO UPDATE SET name = EXCLUDED.name, area = EXCLUDED.area, business = CASE WHEN EXCLUDED.business <> '' THEN EXCLUDED.business ELSE owner_private_merchants.business END, updated_at = NOW()
           RETURNING (xmax = 0) AS is_insert`,
          [req.authUser!.id, v.name, phone, v.area, v.business],
        );
        if (r.rows[0]?.is_insert) inserted += 1; else updated += 1;
      }
      const { rows } = await pool.query(
        'SELECT COUNT(*)::int AS total FROM owner_private_merchants WHERE owner_user_id = $1',
        [req.authUser!.id],
      );
      res.json({
        received: list.length,
        unique: best.size,
        duplicatesRemoved: list.length - invalid - best.size,
        invalid,
        inserted,
        updated,
        total: rows[0].total,
      });
    } catch {
      res.status(500).json({ error: 'Import failed.' });
    }
  });

  router.patch('/owner/merchants/:id/contacted', requireCsrf, ...guard, async (req: AuthRequest, res) => {
    try {
      await ensureTable();
      const contacted = req.body?.contacted === true;
      const r = await pool.query(
        `UPDATE owner_private_merchants
            SET contacted = $3,
                contacted_at = CASE WHEN $3 THEN NOW() ELSE NULL END,
                updated_at = NOW()
          WHERE id = $1 AND owner_user_id = $2
          RETURNING id, contacted, contacted_at`,
        [req.params.id, req.authUser!.id, contacted],
      );
      if (!r.rows[0]) { res.status(404).json({ error: 'Not found.' }); return; }
      res.json(r.rows[0]);
    } catch {
      res.status(500).json({ error: 'Update failed.' });
    }
  });

  return router;
}
