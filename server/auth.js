import jwt from 'jsonwebtoken';
import { getPool, sql, reconcileResignedEmployees } from './db.js';

export const JWT_SECRET = process.env.JWT_SECRET || 'namthang-group-eoffice-secret-2026';

// Short-lived RAM cache (20s TTL) to eliminate repetitive WAN SQL roundtrips on every API request
const USER_CACHE_TTL_MS = 20_000;
const userCache = new Map();
let companiesCache = { rows: null, expiresAt: 0 };

export function invalidateAuthCache(userId = null) {
  if (userId != null) {
    userCache.delete(Number(userId));
  } else {
    userCache.clear();
    companiesCache = { rows: null, expiresAt: 0 };
  }
}

async function getActiveCompaniesCached(pool) {
  if (companiesCache.rows && Date.now() < companiesCache.expiresAt) {
    return companiesCache.rows;
  }
  const res = await pool
    .request()
    .query(
      'SELECT id, code, name, short_name, address, is_headquarters FROM dbo.companies WHERE active = 1 ORDER BY is_headquarters DESC, id ASC'
    );
  companiesCache = { rows: res.recordset, expiresAt: Date.now() + USER_CACHE_TTL_MS };
  return res.recordset;
}

export function signToken(user, impersonatorId = null) {
  const payload = {
    id: user.id,
    username: user.username,
    role: user.role,
  };
  if (impersonatorId && Number(impersonatorId) !== Number(user.id)) {
    payload.impersonatorId = Number(impersonatorId);
  }
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export async function getUserWithCompany(userId, bypassCache = false) {
  const numId = Number(userId);
  if (!bypassCache) {
    const cached = userCache.get(numId);
    if (cached && Date.now() < cached.expiresAt) {
      return { ...cached.data };
    }
  }

  const pool = await getPool();
  await reconcileResignedEmployees(pool, false);
  const res = await pool
    .request()
    .input('id', sql.Int, numId)
    .query(`
      SELECT u.id, u.username, u.email, u.full_name, u.employee_code, u.role, u.department,
             u.position_title, u.company_id, u.can_all_companies, u.signature_image, u.active,
             FORMAT(u.created_at, 'dd/MM/yyyy HH:mm') AS created_at,
             c.code AS company_code, c.name AS company_name
      FROM dbo.users u
      LEFT JOIN dbo.companies c ON c.id = u.company_id
      WHERE u.id = @id
    `);

  const user = res.recordset[0];
  if (!user) {
    userCache.delete(numId);
    return null;
  }

  const isGlobalAccess =
    user.role === 'ADMIN' || user.role === 'CHAIRMAN' || Boolean(user.can_all_companies);

  let managedCompanies = [];
  if (isGlobalAccess) {
    const allComp = await getActiveCompaniesCached(pool);
    managedCompanies = allComp.map((c) => ({
      ...c,
      is_primary: c.id === user.company_id,
    }));
  } else {
    const ucRes = await pool
      .request()
      .input('uid', sql.Int, user.id)
      .query(`
        SELECT c.id, c.code, c.name, c.short_name, c.address, c.is_headquarters, uc.is_primary
        FROM dbo.user_companies uc
        JOIN dbo.companies c ON c.id = uc.company_id
        WHERE uc.user_id = @uid AND c.active = 1
        ORDER BY uc.is_primary DESC, c.id ASC
      `);
    managedCompanies = ucRes.recordset;

    if (managedCompanies.length === 0 && user.company_id) {
      const allComp = await getActiveCompaniesCached(pool);
      const found = allComp.find((c) => c.id === user.company_id);
      if (found) {
        managedCompanies = [{ ...found, is_primary: true }];
      }
    }
  }

  const hydrated = {
    ...user,
    can_all_companies: isGlobalAccess,
    managed_companies: managedCompanies,
    managed_company_ids: managedCompanies.map((c) => c.id),
  };

  userCache.set(numId, { data: hydrated, expiresAt: Date.now() + USER_CACHE_TTL_MS });
  return { ...hydrated };
}

export async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) {
    return res.status(401).json({ error: 'Vui lòng đăng nhập để tiếp tục.' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = await getUserWithCompany(payload.id);
    if (!user || !user.active) {
      return res.status(401).json({ error: 'Tài khoản không tồn tại hoặc đã bị khóa.' });
    }

    if (payload.impersonatorId) {
      const adminUser = await getUserWithCompany(payload.impersonatorId);
      if (adminUser && adminUser.active && adminUser.role === 'ADMIN') {
        user.impersonated_by_admin = true;
        user.impersonator_id = adminUser.id;
        user.impersonator_username = adminUser.username;
        user.impersonator_name = adminUser.full_name;
      }
    }

    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: 'Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.' });
  }
}

export function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Chỉ Quản trị viên Hệ thống (Admin) mới có quyền thực hiện chức năng này.',
    });
  }
  next();
}

export function requireAdminOrImpersonator(req, res, next) {
  if (!req.user || (req.user.role !== 'ADMIN' && !req.user.impersonated_by_admin)) {
    return res.status(403).json({
      error: 'Chỉ Quản trị viên (Admin) mới có quyền chuyển đổi qua lại tài khoản người dùng.',
    });
  }
  next();
}
