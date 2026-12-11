import 'dotenv/config';
import express from 'express';
import compression from 'compression';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import bcrypt from 'bcryptjs';
import {
  getPool,
  sql,
  initDatabase,
  ROOT_DIR,
  UPLOADS_DIR,
  DOCS_UPLOAD_DIR,
  SIGS_UPLOAD_DIR,
  getCurrentYearVN,
  previewNextDocNumber,
  allocateNextDocNumber,
  reconcileResignedEmployees,
  getNhanSuEmployeeByCode,
  isNhanSuResignedStatus,
} from './db.js';
import {
  signToken,
  requireAuth,
  requireAdmin,
  requireAdminOrImpersonator,
  getUserWithCompany,
  invalidateAuthCache,
} from './auth.js';
import { stampSignatureOnPdf, generateOfficialPdf } from './pdfService.js';
import { trimPngBuffer, trimPngFileInPlace } from './pngTrim.js';
import {
  buildGoogleAuthUrl,
  exchangeCodeAndSaveTokens,
  disconnectGoogleDrive,
  getDriveStatusSummary,
  syncAllExistingFilesToDrive,
  syncFileInBackground,
  ensureLocalFileFromDrive,
  trashCloudFiles,
  getRedirectUri,
} from './googleDrive.js';

const app = express();
app.set('trust proxy', 1);
const PORT = Number(process.env.PORT || 4000);

app.use(compression());
app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use('/uploads', async (req, res, next) => {
  try {
    await ensureLocalFileFromDrive(`/uploads${req.path}`);
  } catch {}
  next();
});
app.use(
  '/uploads',
  express.static(UPLOADS_DIR, {
    etag: true,
    maxAge: '1d',
    setHeaders: (res, filePath) => {
      const base = path.basename(filePath || '');
      if (base.startsWith('preview_')) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }
    },
  })
);

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      if (file.fieldname === 'signatureFile') {
        cb(null, SIGS_UPLOAD_DIR);
      } else {
        cb(null, DOCS_UPLOAD_DIR);
      }
    },
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase() || '.bin';
      const prefix = file.fieldname === 'signatureFile' ? 'sig' : 'doc';
      cb(null, `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
    },
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
});

function saveDataUrlImage(dataUrl, prefix = 'sig') {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/i.exec(dataUrl || '');
  if (!match) return null;
  const ext = match[1].toLowerCase() === 'jpeg' ? 'jpg' : match[1].toLowerCase();
  const rawBuf = Buffer.from(match[2], 'base64');
  const buf = ext === 'png' ? trimPngBuffer(rawBuf, 6) : rawBuf;
  const fileName = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const fullPath = path.join(SIGS_UPLOAD_DIR, fileName);
  fs.writeFileSync(fullPath, buf);
  return `/uploads/signatures/${fileName}`;
}

function urlToDiskPath(urlPath) {
  if (!urlPath) return null;
  const rel = urlPath.replace(/^\/+/, '');
  return path.join(ROOT_DIR, rel);
}

function formatVNDateTime(date = new Date()) {
  return date.toLocaleString('vi-VN', { hour12: false });
}

function getTodayVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function normalizeIsoDate(val) {
  if (!val) return null;
  const s = String(val).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function formatIsoToVN(isoStr) {
  if (!isoStr) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoStr));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(isoStr);
}

/**
 * Evaluates document validity against today's date (Asia/Ho_Chi_Minh):
 * - If manually_expired = 1 -> EXPIRED (for indefinite docs manually ended)
 * - If finite (!is_indefinite && effective_end_date):
 *     today > effective_end_date -> EXPIRED
 *     today < effective_start_date -> UPCOMING
 *     otherwise -> ACTIVE
 * - If indefinite (is_indefinite = 1 && !manually_expired):
 *     today < effective_start_date -> UPCOMING
 *     otherwise -> ACTIVE
 */
function computeDocumentValidity(doc, todayIso = getTodayVN()) {
  if (doc.status === 'CANCELLED') {
    return {
      validity_status: 'CANCELLED',
      today_iso: todayIso,
    };
  }
  const startIso = normalizeIsoDate(doc.effective_start_date);
  const endIso = normalizeIsoDate(doc.effective_end_date);
  const isIndefinite = Boolean(doc.is_indefinite);
  const manuallyExpired = Boolean(doc.manually_expired);

  let validity_status = 'ACTIVE';
  if (manuallyExpired) {
    validity_status = 'EXPIRED';
  } else if (!isIndefinite && endIso) {
    if (todayIso > endIso) {
      validity_status = 'EXPIRED';
    } else if (startIso && todayIso < startIso) {
      validity_status = 'UPCOMING';
    } else {
      validity_status = 'ACTIVE';
    }
  } else if (startIso && todayIso < startIso) {
    validity_status = 'UPCOMING';
  }

  return {
    validity_status,
    today_iso: todayIso,
  };
}

function parseIdArray(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(Number).filter((n) => n > 0);
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(Number).filter((n) => n > 0) : [];
  } catch {
    return [];
  }
}

async function syncUserCompanies(pool, userId, companyIds, primaryCompanyId = null) {
  await pool
    .request()
    .input('uid', sql.Int, userId)
    .query('DELETE FROM dbo.user_companies WHERE user_id = @uid');

  const uniqueIds = [...new Set(companyIds.map(Number).filter((n) => n > 0))];
  const primaryId = primaryCompanyId || uniqueIds[0] || null;

  for (const cid of uniqueIds) {
    await pool
      .request()
      .input('uid', sql.Int, userId)
      .input('cid', sql.Int, cid)
      .input('isPrimary', sql.Bit, cid === primaryId ? 1 : 0)
      .query(`
        INSERT INTO dbo.user_companies (user_id, company_id, is_primary)
        VALUES (@uid, @cid, @isPrimary)
      `);
  }
}

// ==================== PUBLIC & AUTH ROUTES ====================

let metadataCache = { data: null, expiresAt: 0 };
let usersDirectoryCache = { active: null, all: null, expiresAt: 0 };

function clearDirectoryCaches(userId = null) {
  metadataCache = { data: null, expiresAt: 0 };
  usersDirectoryCache = { active: null, all: null, expiresAt: 0 };
  invalidateAuthCache(userId);
}

// Auto-invalidate RAM caches immediately after any user/profile/company/doc-type mutation
app.use('/api', (req, res, next) => {
  if (
    req.method !== 'GET' &&
    /^\/(companies|doc-types|admin\/users|auth\/profile)/.test(req.path)
  ) {
    res.on('finish', () => {
      if (res.statusCode >= 200 && res.statusCode < 400) {
        clearDirectoryCaches();
      }
    });
  }
  next();
});

app.get('/api/public/metadata', async (req, res) => {
  try {
    if (metadataCache.data && Date.now() < metadataCache.expiresAt) {
      return res.json(metadataCache.data);
    }
    const pool = await getPool();
    const [companiesRes, docTypesRes] = await Promise.all([
      pool
        .request()
        .query('SELECT * FROM dbo.companies WHERE active = 1 ORDER BY is_headquarters DESC, id ASC'),
      pool.request().query('SELECT * FROM dbo.doc_types WHERE active = 1 ORDER BY id ASC'),
    ]);

    const payload = {
      companies: companiesRes.recordset,
      docTypes: docTypesRes.recordset,
    };
    metadataCache = { data: payload, expiresAt: Date.now() + 30_000 };
    res.json(payload);
  } catch (err) {
    console.error('Metadata error:', err);
    res.status(500).json({ error: 'Không thể tải danh mục từ SQL Server.' });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ error: 'Vui lòng nhập tên đăng nhập và mật khẩu.' });
    }
    const pool = await getPool();
    await reconcileResignedEmployees(pool, true);
    const cleanInput = String(username).trim().toLowerCase();
    const userRes = await pool
      .request()
      .input('u', sql.NVarChar(255), cleanInput)
      .query('SELECT * FROM dbo.users WHERE username = @u OR LOWER(email) = @u');

    const row = userRes.recordset[0];
    if (!row) {
      return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    }
    if (!row.active) {
      if (row.employee_code) {
        const emp = await getNhanSuEmployeeByCode(pool, row.employee_code).catch(() => null);
        if (emp?.isResigned) {
          return res.status(403).json({
            error: `Tài khoản đã tự động khóa do nhân sự (${emp.maNhanVien} - ${emp.hoTen}) có trạng thái Đã nghỉ việc.`,
          });
        }
      }
      return res.status(403).json({ error: 'Tài khoản này đã bị tạm khóa bởi Quản trị viên.' });
    }
    if (!bcrypt.compareSync(password, row.password_hash)) {
      return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không chính xác.' });
    }
    const user = await getUserWithCompany(row.id);
    const token = signToken(user);
    res.json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Lỗi kết nối cơ sở dữ liệu.' });
  }
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/change-password', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      return res.status(403).json({
        error: 'Tài khoản chỉ có quyền xem văn bản đã ban hành, không được phép thực hiện thao tác.',
      });
    }
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.' });
    }
    if (String(newPassword).length < 4) {
      return res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 4 ký tự.' });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Mật khẩu xác nhận không khớp với mật khẩu mới.' });
    }

    const pool = await getPool();
    const rowRes = await pool
      .request()
      .input('id', sql.Int, req.user.id)
      .query('SELECT password_hash FROM dbo.users WHERE id = @id');

    const row = rowRes.recordset[0];
    if (!row || !bcrypt.compareSync(currentPassword, row.password_hash)) {
      return res.status(400).json({ error: 'Mật khẩu hiện tại không chính xác.' });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    await pool
      .request()
      .input('id', sql.Int, req.user.id)
      .input('hash', sql.NVarChar(255), newHash)
      .query('UPDATE dbo.users SET password_hash = @hash WHERE id = @id');

    res.json({ ok: true, message: 'Đổi mật khẩu thành công!' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Không thể đổi mật khẩu.' });
  }
});

app.put('/api/auth/profile', requireAuth, upload.single('signatureFile'), async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      return res.status(403).json({
        error: 'Tài khoản chỉ có quyền xem văn bản đã ban hành, không được phép cập nhật hồ sơ.',
      });
    }
    const { full_name, email, department, position_title, signatureDataUrl } = req.body;
    let sigUrl = req.user.signature_image;
    if (req.file) {
      sigUrl = `/uploads/signatures/${req.file.filename}`;
    } else if (signatureDataUrl) {
      const saved = saveDataUrlImage(signatureDataUrl, 'sig');
      if (saved) sigUrl = saved;
    }

    const pool = await getPool();
    await pool
      .request()
      .input('id', sql.Int, req.user.id)
      .input('full_name', sql.NVarChar(255), full_name || req.user.full_name)
      .input('email', sql.NVarChar(255), email ?? req.user.email)
      .input('department', sql.NVarChar(255), department ?? req.user.department)
      .input('position_title', sql.NVarChar(255), position_title || req.user.position_title)
      .input('signature_image', sql.NVarChar(500), sigUrl)
      .query(`
        UPDATE dbo.users
        SET full_name = @full_name,
            email = @email,
            department = @department,
            position_title = @position_title,
            signature_image = @signature_image
        WHERE id = @id
      `);

    clearDirectoryCaches(req.user.id);
    const updated = await getUserWithCompany(req.user.id, true);
    if (sigUrl && sigUrl !== req.user.signature_image) {
      syncFileInBackground(sigUrl, {
        username: updated.username,
        fullName: updated.full_name,
      });
    }
    if (req.user.impersonated_by_admin) {
      updated.impersonated_by_admin = true;
      updated.impersonator_id = req.user.impersonator_id;
      updated.impersonator_username = req.user.impersonator_username;
      updated.impersonator_name = req.user.impersonator_name;
    }
    res.json({ user: updated });
  } catch (err) {
    console.error('Update profile error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hồ sơ.' });
  }
});

// ==================== ADMIN: COMPANIES & DOC TYPES ====================

app.get('/api/companies', requireAuth, requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT c.*,
             (
               SELECT COUNT(DISTINCT u.id)
               FROM dbo.users u
               LEFT JOIN dbo.user_companies uc ON uc.user_id = u.id
               WHERE u.active = 1 AND (uc.company_id = c.id OR u.company_id = c.id)
             ) AS user_count,
             (SELECT COUNT(*) FROM dbo.documents d WHERE d.company_id = c.id) AS doc_count
      FROM dbo.companies c
      ORDER BY c.is_headquarters DESC, c.id ASC
    `);
    res.json({ companies: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tải danh sách công ty.' });
  }
});

app.post('/api/companies', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { code, name, short_name, tax_code, phone, address, is_headquarters, sealDataUrl } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Mã công ty và Tên công ty là bắt buộc.' });
    }
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-ZĐ0-9]/g, '');
    if (!cleanCode) {
      return res.status(400).json({ error: 'Mã công ty chỉ gồm chữ cái in hoa và số (VD: TĐNT, NTRG).' });
    }

    const pool = await getPool();
    const exist = await pool
      .request()
      .input('code', sql.NVarChar(50), cleanCode)
      .query('SELECT id FROM dbo.companies WHERE code = @code');

    if (exist.recordset.length > 0) {
      return res.status(400).json({ error: `Mã công ty "${cleanCode}" đã tồn tại.` });
    }

    const safePrefix = `seal_${cleanCode.replace(/[^A-Z0-9]/gi, '').toLowerCase() || 'comp'}`;
    const sealUrl = sealDataUrl ? saveDataUrlImage(sealDataUrl, safePrefix) : null;

    const ins = await pool
      .request()
      .input('code', sql.NVarChar(50), cleanCode)
      .input('name', sql.NVarChar(255), String(name).trim())
      .input('short_name', sql.NVarChar(255), String(short_name || name).trim())
      .input('tax_code', sql.NVarChar(50), tax_code ? String(tax_code).trim() : null)
      .input('phone', sql.NVarChar(50), phone ? String(phone).trim() : null)
      .input('address', sql.NVarChar(500), String(address || '').trim())
      .input('hq', sql.Bit, is_headquarters ? 1 : 0)
      .input('seal', sql.NVarChar(500), sealUrl)
      .query(`
        INSERT INTO dbo.companies (code, name, short_name, tax_code, phone, address, is_headquarters, seal_image)
        OUTPUT INSERTED.*
        VALUES (@code, @name, @short_name, @tax_code, @phone, @address, @hq, @seal)
      `);

    if (sealUrl) {
      syncFileInBackground(sealUrl, { companyCode: cleanCode });
    }

    res.status(201).json({ company: ins.recordset[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tạo công ty mới.' });
  }
});

app.put('/api/companies/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const compId = Number(req.params.id);
    const {
      code,
      name,
      short_name,
      tax_code,
      phone,
      address,
      is_headquarters,
      active,
      sealDataUrl,
      remove_seal,
    } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Mã công ty và Tên công ty là bắt buộc.' });
    }
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-ZĐ0-9]/g, '');

    const pool = await getPool();
    const curRes = await pool
      .request()
      .input('id', sql.Int, compId)
      .query('SELECT * FROM dbo.companies WHERE id = @id');
    const currentComp = curRes.recordset[0];
    if (!currentComp) {
      return res.status(404).json({ error: 'Không tìm thấy công ty.' });
    }

    const dup = await pool
      .request()
      .input('code', sql.NVarChar(50), cleanCode)
      .input('id', sql.Int, compId)
      .query('SELECT id FROM dbo.companies WHERE code = @code AND id <> @id');

    if (dup.recordset.length > 0) {
      return res.status(400).json({ error: `Mã công ty "${cleanCode}" đã được sử dụng.` });
    }

    let nextSealUrl = currentComp.seal_image || null;
    if (sealDataUrl) {
      const safePrefix = `seal_${cleanCode.replace(/[^A-Z0-9]/gi, '').toLowerCase() || 'comp'}`;
      const saved = saveDataUrlImage(sealDataUrl, safePrefix);
      if (saved) nextSealUrl = saved;
    } else if (remove_seal === true || remove_seal === 'true') {
      nextSealUrl = null;
    }

    const upd = await pool
      .request()
      .input('id', sql.Int, compId)
      .input('code', sql.NVarChar(50), cleanCode)
      .input('name', sql.NVarChar(255), String(name).trim())
      .input('short_name', sql.NVarChar(255), String(short_name || name).trim())
      .input('tax_code', sql.NVarChar(50), tax_code ? String(tax_code).trim() : null)
      .input('phone', sql.NVarChar(50), phone ? String(phone).trim() : null)
      .input('address', sql.NVarChar(500), String(address || '').trim())
      .input('hq', sql.Bit, is_headquarters ? 1 : 0)
      .input('active', sql.Bit, active === false ? 0 : 1)
      .input('seal', sql.NVarChar(500), nextSealUrl)
      .query(`
        UPDATE dbo.companies
        SET code = @code, name = @name, short_name = @short_name,
            tax_code = @tax_code, phone = @phone, address = @address,
            is_headquarters = @hq, active = @active, seal_image = @seal
        OUTPUT INSERTED.*
        WHERE id = @id
      `);

    if (nextSealUrl && nextSealUrl !== currentComp.seal_image) {
      syncFileInBackground(nextSealUrl, { companyCode: cleanCode });
    }

    res.json({ company: upd.recordset[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể cập nhật công ty.' });
  }
});

app.delete('/api/companies/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const compId = Number(req.params.id);
    const pool = await getPool();
    const check = await pool
      .request()
      .input('id', sql.Int, compId)
      .query(`
        SELECT
          (SELECT COUNT(*) FROM dbo.documents WHERE company_id = @id) AS doc_count,
          (SELECT COUNT(*) FROM dbo.users WHERE company_id = @id) AS primary_user_count
      `);
    const { doc_count, primary_user_count } = check.recordset[0];
    if (doc_count > 0 || primary_user_count > 0) {
      return res.status(400).json({
        error: 'Không thể xóa công ty đã phát sinh văn bản hoặc đang gắn nhân sự chính (hãy chuyển trạng thái sang Tạm ngưng).',
      });
    }
    await pool.request().input('id', sql.Int, compId).query('DELETE FROM dbo.user_companies WHERE company_id = @id');
    await pool.request().input('id', sql.Int, compId).query('DELETE FROM dbo.companies WHERE id = @id');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể xóa công ty.' });
  }
});

app.get('/api/doc-types', requireAuth, requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const result = await pool.request().query(`
      SELECT dt.*,
             (SELECT COUNT(*) FROM dbo.documents d WHERE d.doc_type_id = dt.id) AS doc_count
      FROM dbo.doc_types dt
      ORDER BY dt.id ASC
    `);
    res.json({ docTypes: result.recordset });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tải danh mục loại văn bản.' });
  }
});

app.post('/api/doc-types', requireAuth, requireAdmin, async (req, res) => {
  try {
    const { code, name, description, skip_dept_head } = req.body;
    if (!code || !name) {
      return res.status(400).json({ error: 'Mã loại văn bản và Tên loại văn bản là bắt buộc.' });
    }
    const cleanCode = String(code).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanCode) {
      return res.status(400).json({ error: 'Mã loại văn bản không hợp lệ (VD: CV, TB, QD).' });
    }

    const pool = await getPool();
    const exist = await pool
      .request()
      .input('code', sql.NVarChar(50), cleanCode)
      .query('SELECT id FROM dbo.doc_types WHERE code = @code');

    if (exist.recordset.length > 0) {
      return res.status(400).json({ error: `Mã loại văn bản "${cleanCode}" đã tồn tại.` });
    }

    const ins = await pool
      .request()
      .input('code', sql.NVarChar(50), cleanCode)
      .input('name', sql.NVarChar(255), String(name).trim())
      .input('description', sql.NVarChar(500), String(description || '').trim())
      .input('skipDept', sql.Bit, skip_dept_head === true || skip_dept_head === 'true' ? 1 : 0)
      .query(`
        INSERT INTO dbo.doc_types (code, name, description, skip_dept_head)
        OUTPUT INSERTED.*
        VALUES (@code, @name, @description, @skipDept)
      `);

    res.status(201).json({ docType: ins.recordset[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể thêm loại văn bản.' });
  }
});

app.put('/api/doc-types/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const dtId = Number(req.params.id);
    const { code, name, description, skip_dept_head, active } = req.body;
    const cleanCode = String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanCode || !name) {
      return res.status(400).json({ error: 'Mã và tên loại văn bản là bắt buộc.' });
    }

    const pool = await getPool();
    const upd = await pool
      .request()
      .input('id', sql.Int, dtId)
      .input('code', sql.NVarChar(50), cleanCode)
      .input('name', sql.NVarChar(255), String(name).trim())
      .input('description', sql.NVarChar(500), String(description || '').trim())
      .input('skipDept', sql.Bit, skip_dept_head === true || skip_dept_head === 'true' ? 1 : 0)
      .input('active', sql.Bit, active === false ? 0 : 1)
      .query(`
        UPDATE dbo.doc_types
        SET code = @code, name = @name, description = @description,
            skip_dept_head = @skipDept, active = @active
        OUTPUT INSERTED.*
        WHERE id = @id
      `);

    res.json({ docType: upd.recordset[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể cập nhật loại văn bản.' });
  }
});

app.delete('/api/doc-types/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const dtId = Number(req.params.id);
    const pool = await getPool();
    const check = await pool
      .request()
      .input('id', sql.Int, dtId)
      .query('SELECT COUNT(*) AS doc_count FROM dbo.documents WHERE doc_type_id = @id');
    if (check.recordset[0].doc_count > 0) {
      return res.status(400).json({
        error: 'Không thể xóa loại văn bản đã được sử dụng trên các văn bản đã tạo.',
      });
    }
    await pool.request().input('id', sql.Int, dtId).query('DELETE FROM dbo.doc_types WHERE id = @id');
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể xóa loại văn bản.' });
  }
});

// ==================== USERS & MULTI-COMPANY RBAC ====================

async function hydrateUsersWithCompanies(pool, includeInactive = false) {
  const lockedIds = await reconcileResignedEmployees(pool, includeInactive);
  if (lockedIds.length > 0) {
    clearDirectoryCaches();
  }

  const cacheKey = includeInactive ? 'all' : 'active';
  if (usersDirectoryCache[cacheKey] && Date.now() < usersDirectoryCache.expiresAt) {
    return usersDirectoryCache[cacheKey];
  }

  const [usersRes, ucRes, allCompaniesRes, nvStatusRes] = await Promise.all([
    pool.request().query(`
      SELECT u.id, u.username, u.email, u.full_name, u.employee_code, u.role, u.department,
             u.position_title, u.company_id, u.can_all_companies, u.signature_image, u.active,
             FORMAT(u.created_at, 'dd/MM/yyyy HH:mm') AS created_at,
             c.code AS company_code, c.name AS company_name
      FROM dbo.users u
      LEFT JOIN dbo.companies c ON c.id = u.company_id
      ${includeInactive ? '' : 'WHERE u.active = 1'}
      ORDER BY
        CASE u.role
          WHEN 'ADMIN' THEN 1
          WHEN 'CHAIRMAN' THEN 2
          WHEN 'DIRECTOR' THEN 3
          WHEN 'DEPT_HEAD' THEN 4
          ELSE 5
        END,
        u.full_name ASC
    `),
    pool.request().query(`
      SELECT uc.user_id, uc.company_id, uc.is_primary, c.code, c.name
      FROM dbo.user_companies uc
      JOIN dbo.companies c ON c.id = uc.company_id
      WHERE c.active = 1
      ORDER BY uc.is_primary DESC, c.id ASC
    `),
    pool
      .request()
      .query('SELECT id, code, name FROM dbo.companies WHERE active = 1 ORDER BY is_headquarters DESC, id ASC'),
    pool
      .request()
      .query(`
        IF DB_ID(N'nhansu-namthang') IS NOT NULL
        BEGIN
          SELECT DISTINCT
            UPPER(LTRIM(RTRIM(u.employee_code))) AS emp_code,
            nv.trangThai,
            nv.loaiNghiViec,
            nv.ngayNghiViec
          FROM dbo.users u
          JOIN [nhansu-namthang].[dbo].[nhanVien] nv
            ON UPPER(LTRIM(RTRIM(nv.maNhanVien))) = UPPER(LTRIM(RTRIM(u.employee_code)))
          WHERE u.employee_code IS NOT NULL AND LTRIM(RTRIM(u.employee_code)) <> N'';
        END
      `)
      .catch(() => ({ recordset: [] })),
  ]);
  const allCompanies = allCompaniesRes.recordset;

  const hrStatusByCode = new Map();
  for (const row of nvStatusRes.recordset || []) {
    const code = row.emp_code;
    const isRes = isNhanSuResignedStatus(row.trangThai);
    const prev = hrStatusByCode.get(code);
    // Prefer active row if duplicate maNhanVien exists
    if (!prev || (prev.hr_resigned && !isRes)) {
      hrStatusByCode.set(code, {
        hr_status: isRes ? 'ĐÃ NGHỈ VIỆC' : row.trangThai || 'ĐANG LÀM VIỆC',
        hr_resigned: isRes,
        hr_resigned_date: row.ngayNghiViec || null,
      });
    }
  }

  const ucByUser = new Map();
  for (const row of ucRes.recordset) {
    if (!ucByUser.has(row.user_id)) ucByUser.set(row.user_id, []);
    ucByUser.get(row.user_id).push({
      id: row.company_id,
      code: row.code,
      name: row.name,
      is_primary: Boolean(row.is_primary),
    });
  }

  const result = usersRes.recordset.map((u) => {
    const isGlobal = u.role === 'ADMIN' || u.role === 'CHAIRMAN' || Boolean(u.can_all_companies);
    let assigned = ucByUser.get(u.id) || [];
    if (assigned.length === 0 && u.company_id) {
      const found = allCompanies.find((c) => c.id === u.company_id);
      if (found) assigned = [{ ...found, is_primary: true }];
    }
    const effectiveCompanies = isGlobal ? allCompanies : assigned;
    const cleanEmpCode = u.employee_code ? String(u.employee_code).trim().toUpperCase() : null;
    const hrMeta = cleanEmpCode ? hrStatusByCode.get(cleanEmpCode) || null : null;
    return {
      ...u,
      employee_code: cleanEmpCode,
      hr_status: hrMeta?.hr_status || null,
      hr_resigned: Boolean(hrMeta?.hr_resigned),
      hr_resigned_date: hrMeta?.hr_resigned_date || null,
      can_all_companies: isGlobal,
      assigned_companies: assigned,
      assigned_company_ids: assigned.map((c) => c.id),
      managed_companies: effectiveCompanies,
      managed_company_ids: effectiveCompanies.map((c) => c.id),
    };
  });

  usersDirectoryCache[cacheKey] = result;
  usersDirectoryCache.expiresAt = Date.now() + 20_000;
  return result;
}

// Active users directory (used for selecting Dept Heads, Directors, Chairman in workflow)
app.get('/api/users', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      return res.json({ users: [] });
    }
    const pool = await getPool();
    let users = await hydrateUsersWithCompanies(pool, false);
    users = users.filter((u) => u.role !== 'VIEWER');
    const { company_id, role } = req.query;

    if (role) {
      users = users.filter((u) => u.role === String(role));
    }
    if (company_id) {
      const cid = Number(company_id);
      users = users.filter((u) => u.can_all_companies || u.managed_company_ids.includes(cid));
    }
    res.json({ users });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tải danh sách nhân sự.' });
  }
});

// Searchable NhanSu employee directory for picking employee_code & auto-filling full_name
app.get('/api/admin/nhansu-employees', requireAuth, requireAdmin, async (req, res) => {
  try {
    const search = String(req.query.search || '').trim();
    const includeResigned = req.query.include_resigned === 'true' || req.query.include_resigned === '1';
    const exactCode = String(req.query.exact_code || '').trim().toUpperCase();

    const pool = await getPool();
    const [compRes, linkedRes] = await Promise.all([
      pool.request().query('SELECT id, code, is_headquarters FROM dbo.companies WHERE active = 1'),
      pool
        .request()
        .query("SELECT id, username, full_name, employee_code FROM dbo.users WHERE employee_code IS NOT NULL AND LTRIM(RTRIM(employee_code)) <> N''"),
    ]);

    const compByCode = new Map();
    let tdntId = null;
    for (const c of compRes.recordset) {
      const code = String(c.code || '').trim().toUpperCase();
      compByCode.set(code, c.id);
      if (code === 'TĐNT' || code === 'TDNT' || c.is_headquarters) tdntId = c.id;
    }

    const linkedByCode = new Map();
    for (const u of linkedRes.recordset) {
      const c = String(u.employee_code || '').trim().toUpperCase();
      if (c && !linkedByCode.has(c)) linkedByCode.set(c, u);
    }

    const reqSql = pool.request();
    reqSql.input('kw', sql.NVarChar(200), `%${search}%`);
    reqSql.input('kwPrefix', sql.NVarChar(200), `${search}%`);
    reqSql.input('hasSearch', sql.Bit, search ? 1 : 0);
    reqSql.input('incResigned', sql.Bit, includeResigned ? 1 : 0);
    reqSql.input('exactCode', sql.NVarChar(100), exactCode);

    const nvRes = await reqSql.query(`
      IF DB_ID(N'nhansu-namthang') IS NOT NULL
      BEGIN
        SELECT TOP 80
          UPPER(LTRIM(RTRIM(nv.maNhanVien))) AS maNhanVien,
          LTRIM(RTRIM(nv.hoTen)) AS hoTen,
          nv.email,
          nv.soDienThoai,
          nv.trangThai,
          nv.loaiNghiViec,
          nv.ngayNghiViec,
          ct.ma AS congtyMa,
          ct.ten AS congtyTen,
          cn.ten AS chinhanhTen,
          pb.ten AS phongbanTen,
          cv.ten AS chucvuTen,
          vt.ten AS vitriTen
        FROM [nhansu-namthang].[dbo].[nhanVien] nv
        LEFT JOIN [nhansu-namthang].[dbo].[congTy] ct ON ct.id = nv.idCongTy
        LEFT JOIN [nhansu-namthang].[dbo].[chiNhanh] cn ON cn.id = nv.idChiNhanh
        LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] pb ON pb.id = nv.idPhongBan
        LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] cv ON cv.id = nv.idChucVu
        LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] vt ON vt.id = nv.idViTriCongViec
        WHERE nv.maNhanVien IS NOT NULL
          AND LTRIM(RTRIM(nv.maNhanVien)) <> N''
          AND (
            (@exactCode <> N'' AND UPPER(LTRIM(RTRIM(nv.maNhanVien))) = @exactCode)
            OR (
              (@hasSearch = 0 OR nv.maNhanVien LIKE @kw OR nv.hoTen LIKE @kw OR ct.ma LIKE @kw OR cn.ten LIKE @kw)
              AND (
                @incResigned = 1
                OR UPPER(LTRIM(RTRIM(ISNULL(nv.trangThai, N'')))) NOT IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
              )
            )
          )
        ORDER BY
          CASE WHEN @exactCode <> N'' AND UPPER(LTRIM(RTRIM(nv.maNhanVien))) = @exactCode THEN 0 ELSE 1 END ASC,
          CASE WHEN @hasSearch = 1 AND (nv.maNhanVien LIKE @kwPrefix OR nv.hoTen LIKE @kwPrefix) THEN 0 ELSE 1 END ASC,
          CASE
            WHEN UPPER(LTRIM(RTRIM(ISNULL(nv.trangThai, N'')))) IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
            THEN 1 ELSE 0
          END ASC,
          nv.maNhanVien ASC;
      END
    `);

    const seen = new Set();
    const employees = [];
    for (const r of nvRes.recordset || []) {
      if (!r.maNhanVien || seen.has(r.maNhanVien)) continue;
      seen.add(r.maNhanVien);
      const isResigned = isNhanSuResignedStatus(r.trangThai);
      const ctCode = String(r.congtyMa || '').trim().toUpperCase();
      const mappedCompanyId =
        compByCode.get(ctCode) || (ctCode === 'HHNT' ? tdntId : null) || null;
      const linked = linkedByCode.get(r.maNhanVien);
      employees.push({
        maNhanVien: r.maNhanVien,
        hoTen: r.hoTen,
        email: r.email && String(r.email).includes('@') ? String(r.email).trim() : '',
        soDienThoai: r.soDienThoai || '',
        trangThai: isResigned ? 'ĐÃ NGHỈ VIỆC' : r.trangThai || 'ĐANG LÀM VIỆC',
        isResigned,
        ngayNghiViec: r.ngayNghiViec || null,
        congtyMa: ctCode || '',
        congtyTen: r.congtyTen || '',
        mappedCompanyId,
        chinhanhTen: r.chinhanhTen || '',
        phongbanTen: r.phongbanTen || '',
        chucvuTen: r.chucvuTen || '',
        vitriTen: r.vitriTen || '',
        linkedUserId: linked?.id || null,
        linkedUsername: linked?.username || null,
      });
    }

    res.json({ employees });
  } catch (err) {
    console.error('Search nhansu employees error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách nhân viên từ DB Nhân sự: ' + err.message });
  }
});

// Admin full user list (includes locked accounts & full company assignments)
app.get('/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  try {
    const pool = await getPool();
    const users = await hydrateUsersWithCompanies(pool, true);
    res.json({ users });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tải danh sách tài khoản hệ thống.' });
  }
});

async function syncSubUsersFromNhanSuDb() {
  const pool = await getPool();

  const companiesRes = await pool
    .request()
    .query('SELECT id, code, name, is_headquarters FROM dbo.companies WHERE active = 1');
  const compByCode = new Map();
  let tdntId = null;
  for (const c of companiesRes.recordset) {
    const code = String(c.code || '').trim().toUpperCase();
    compByCode.set(code, c.id);
    if (code === 'TĐNT' || code === 'TDNT' || c.is_headquarters) {
      tdntId = c.id;
    }
  }

  const mapNhanSuCodeToCompanyId = (rawCode) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!code) return null;
    if (compByCode.has(code)) return compByCode.get(code);
    if (code === 'HHNT' && tdntId) return tdntId;
    if (code === 'TDNT' && tdntId) return tdntId;
    return null;
  };

  const inferCompanyIdFromUsername = (uname) => {
    const u = String(uname || '').trim().toLowerCase();
    if (u.startsWith('rga') || u.startsWith('pqa')) return compByCode.get('NTRG') || null;
    if (u.startsWith('aga')) return compByCode.get('NTAG') || null;
    if (u.startsWith('cma')) return compByCode.get('BGCM') || null;
    if (u.startsWith('bla') || u.startsWith('blu') || u.startsWith('sta')) return compByCode.get('NTBL') || null;
    if (u.startsWith('vla') || u.startsWith('vlo') || u.startsWith('cta')) return compByCode.get('NTVL') || null;
    if (u.startsWith('hhn') || u.startsWith('hha')) return tdntId;
    return tdntId;
  };

  const [ndRes, vtRes, existingRes] = await Promise.all([
    pool.request().query(`
      SELECT
        nd.id AS nd_id,
        nd.email AS username_raw,
        nd.matKhauMaHoa AS password_hash,
        nd.hoTen AS full_name,
        nd.laQuanTriHeThong AS is_sys_admin,
        nd.dangHoatDong AS active,
        nv.maNhanVien AS nv_code,
        nv.trangThai AS nv_trang_thai,
        nv.loaiNghiViec AS nv_loai_nghi,
        nv.email AS nv_email,
        ct.ma AS nv_congty_ma,
        cn.ten AS chinhanh_ten,
        pb.ten AS phongban_ten,
        cv.ten AS chucvu_ten,
        vtcv.ten AS vitri_ten
      FROM [nhansu-namthang].[dbo].[nguoiDung] nd
      LEFT JOIN [nhansu-namthang].[dbo].[nhanVien] nv ON nv.idNguoiDung = nd.id
      LEFT JOIN [nhansu-namthang].[dbo].[congTy] ct ON ct.id = nv.idCongTy
      LEFT JOIN [nhansu-namthang].[dbo].[chiNhanh] cn ON cn.id = nv.idChiNhanh
      LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] pb ON pb.id = nv.idPhongBan
      LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] cv ON cv.id = nv.idChucVu
      LEFT JOIN [nhansu-namthang].[dbo].[danhMuc] vtcv ON vtcv.id = nv.idViTriCongViec
      ORDER BY nd.email ASC
    `),
    pool.request().query(`
      SELECT v.idNguoiDung, v.vaiTro, ct.ma AS congty_ma
      FROM [nhansu-namthang].[dbo].[vaiTroNguoiDungCongTy] v
      JOIN [nhansu-namthang].[dbo].[congTy] ct ON ct.id = v.idCongTy
    `),
    pool.request().query('SELECT id, username, role FROM dbo.users'),
  ]);

  const vtByNd = new Map();
  for (const row of vtRes.recordset) {
    if (!vtByNd.has(row.idNguoiDung)) vtByNd.set(row.idNguoiDung, []);
    vtByNd.get(row.idNguoiDung).push(row);
  }

  const existingByUsername = new Map();
  for (const u of existingRes.recordset) {
    existingByUsername.set(String(u.username || '').trim().toLowerCase(), u);
  }

  // Deduplicate by username_raw in case nhanVien LEFT JOIN returns >1 row for any user
  const seenNd = new Set();
  let inserted = 0;
  let updated = 0;
  let skippedFunctional = 0;
  let skippedAdmin = 0;

  for (const row of ndRes.recordset) {
    const cleanUsername = String(row.username_raw || '').trim().toLowerCase();
    if (!cleanUsername || seenNd.has(cleanUsername)) continue;
    seenNd.add(cleanUsername);

    if (row.is_sys_admin || cleanUsername === 'admin' || cleanUsername === 'admin@system.com') {
      skippedAdmin++;
      continue;
    }

    const passwordHash = String(row.password_hash || '').trim();
    if (!passwordHash) continue;

    const existing = existingByUsername.get(cleanUsername);
    if (existing && existing.role !== 'VIEWER') {
      // Preserve functional workflow accounts (HR, DEPT_HEAD, DEPUTY_DIRECTOR, DIRECTOR, CHAIRMAN, ADMIN, CORP_CLERK)
      skippedFunctional++;
      continue;
    }

    const vts = vtByNd.get(row.nd_id) || [];
    const mappedVtCompIds = [...new Set(vts.map((v) => mapNhanSuCodeToCompanyId(v.congty_ma)).filter(Boolean))];
    const nvCompId = mapNhanSuCodeToCompanyId(row.nv_congty_ma);
    const primaryCompId =
      nvCompId || mappedVtCompIds[0] || inferCompanyIdFromUsername(cleanUsername) || tdntId;

    const assignedSet = new Set();
    if (primaryCompId) assignedSet.add(primaryCompId);
    for (const cid of mappedVtCompIds) assignedSet.add(cid);
    // Include Tập Đoàn Nam Thắng (TĐNT) so every employee can also read published group-wide notices & regulations
    if (tdntId) assignedSet.add(tdntId);

    const canAll = vts.length >= 5;
    const fullName = String(row.full_name || cleanUsername).trim();
    const validEmail =
      row.nv_email && String(row.nv_email).includes('@') ? String(row.nv_email).trim() : null;
    const dept = String(
      row.phongban_ten || (row.chinhanh_ten ? `Chi nhánh ${row.chinhanh_ten}` : 'Nhân viên / Các Phòng ban')
    ).trim();
    const posTitle = String(
      row.vitri_ten || row.chucvu_ten || vts[0]?.vaiTro || 'Nhân viên (Chỉ xem VB ban hành)'
    ).trim();
    const empCode = row.nv_code ? String(row.nv_code).trim().toUpperCase() : null;
    const empResigned = isNhanSuResignedStatus(row.nv_trang_thai);
    const isActive = empResigned || row.active === false || row.active === 0 ? 0 : 1;

    let userId = existing?.id || null;
    if (!existing) {
      const ins = await pool
        .request()
        .input('username', sql.NVarChar(100), cleanUsername)
        .input('email', sql.NVarChar(255), validEmail)
        .input('password_hash', sql.NVarChar(255), passwordHash)
        .input('full_name', sql.NVarChar(255), fullName)
        .input('emp_code', sql.NVarChar(100), empCode)
        .input('role', sql.NVarChar(50), 'VIEWER')
        .input('department', sql.NVarChar(255), dept)
        .input('position_title', sql.NVarChar(255), posTitle)
        .input('company_id', sql.Int, primaryCompId)
        .input('can_all', sql.Bit, canAll ? 1 : 0)
        .input('active', sql.Bit, isActive)
        .query(`
          INSERT INTO dbo.users (
            username, email, password_hash, full_name, employee_code, role,
            department, position_title, company_id, can_all_companies, active
          )
          OUTPUT INSERTED.id
          VALUES (
            @username, @email, @password_hash, @full_name, @emp_code, @role,
            @department, @position_title, @company_id, @can_all, @active
          )
        `);
      userId = ins.recordset[0]?.id;
      inserted++;
    } else {
      await pool
        .request()
        .input('id', sql.Int, existing.id)
        .input('email', sql.NVarChar(255), validEmail)
        .input('password_hash', sql.NVarChar(255), passwordHash)
        .input('full_name', sql.NVarChar(255), fullName)
        .input('emp_code', sql.NVarChar(100), empCode)
        .input('department', sql.NVarChar(255), dept)
        .input('position_title', sql.NVarChar(255), posTitle)
        .input('company_id', sql.Int, primaryCompId)
        .input('can_all', sql.Bit, canAll ? 1 : 0)
        .input('active', sql.Bit, isActive)
        .query(`
          UPDATE dbo.users
          SET email = COALESCE(@email, email),
              password_hash = @password_hash,
              full_name = @full_name,
              employee_code = COALESCE(@emp_code, employee_code),
              department = @department,
              position_title = @position_title,
              company_id = @company_id,
              can_all_companies = @can_all,
              active = @active
          WHERE id = @id AND role = N'VIEWER'
        `);
      updated++;
    }

    if (userId) {
      await pool.request().input('uid', sql.Int, userId).query('DELETE FROM dbo.user_companies WHERE user_id = @uid');
      for (const cid of assignedSet) {
        await pool
          .request()
          .input('uid', sql.Int, userId)
          .input('cid', sql.Int, cid)
          .input('pri', sql.Bit, cid === primaryCompId ? 1 : 0)
          .query('INSERT INTO dbo.user_companies (user_id, company_id, is_primary) VALUES (@uid, @cid, @pri)');
      }
    }
  }

  clearDirectoryCaches();
  return {
    totalSource: seenNd.size,
    inserted,
    updated,
    skippedFunctional,
    skippedAdmin,
  };
}

app.post('/api/admin/users/sync-nhansu', requireAuth, requireAdmin, async (req, res) => {
  try {
    const summary = await syncSubUsersFromNhanSuDb();
    res.json({ success: true, summary });
  } catch (err) {
    console.error('Sync nhansu users error:', err);
    res.status(500).json({ error: 'Không thể đồng bộ user con từ DB Nhân sự: ' + err.message });
  }
});

// Admin account switcher: list all active accounts Admin can switch between
app.get('/api/admin/switchable-users', requireAuth, requireAdminOrImpersonator, async (req, res) => {
  try {
    const pool = await getPool();
    const users = await hydrateUsersWithCompanies(pool, false);
    res.json({ users });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Không thể tải danh sách tài khoản chuyển đổi.' });
  }
});

// Admin switches into another user account (or switches back to Admin)
app.post('/api/admin/switch-user', requireAuth, requireAdminOrImpersonator, async (req, res) => {
  try {
    const { targetUserId } = req.body;
    if (!targetUserId) {
      return res.status(400).json({ error: 'Thiếu targetUserId.' });
    }

    const realAdminId = req.user.role === 'ADMIN' ? req.user.id : req.user.impersonator_id;
    const adminCheck = await getUserWithCompany(realAdminId);
    if (!adminCheck || !adminCheck.active || adminCheck.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Phiên Quản trị viên không hợp lệ.' });
    }

    const targetUser = await getUserWithCompany(Number(targetUserId));
    if (!targetUser || !targetUser.active) {
      return res.status(404).json({ error: 'Tài khoản đích không tồn tại hoặc đang tạm khóa.' });
    }

    const isReturningToAdmin = targetUser.role === 'ADMIN';
    const token = signToken(targetUser, isReturningToAdmin ? null : realAdminId);

    if (!isReturningToAdmin) {
      targetUser.impersonated_by_admin = true;
      targetUser.impersonator_id = adminCheck.id;
      targetUser.impersonator_username = adminCheck.username;
      targetUser.impersonator_name = adminCheck.full_name;
    }

    res.json({ token, user: targetUser });
  } catch (err) {
    console.error('Admin switch user error:', err);
    res.status(500).json({ error: 'Không thể chuyển đổi tài khoản.' });
  }
});

// Admin creates user account & assigns 1 or multiple companies + role
app.post('/api/admin/users', requireAuth, requireAdmin, upload.single('signatureFile'), async (req, res) => {
  try {
    const {
      username,
      password,
      email,
      full_name,
      employee_code,
      role,
      department,
      position_title,
      can_all_companies,
      company_ids,
      signatureDataUrl,
    } = req.body;

    const cleanEmpCode = employee_code ? String(employee_code).trim().toUpperCase() : null;
    const pool = await getPool();
    const linkedEmp = cleanEmpCode ? await getNhanSuEmployeeByCode(pool, cleanEmpCode).catch(() => null) : null;
    const resolvedFullName = String(full_name || linkedEmp?.hoTen || '').trim();

    if (!username || !password || !resolvedFullName || !role || !position_title) {
      return res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Tên đăng nhập, Mật khẩu, Họ tên (hoặc chọn Mã nhân viên), Vai trò và Chức danh.',
      });
    }

    const cleanUsername = String(username).trim().toLowerCase();

    const exist = await pool
      .request()
      .input('u', sql.NVarChar(100), cleanUsername)
      .query('SELECT id FROM dbo.users WHERE username = @u');

    if (exist.recordset.length > 0) {
      return res.status(400).json({ error: `Tên đăng nhập "${cleanUsername}" đã tồn tại.` });
    }

    const validRoles = [
      'VIEWER',
      'HR',
      'CORP_CLERK',
      'DEPT_HEAD',
      'DEPUTY_DIRECTOR',
      'DIRECTOR',
      'DEPUTY_CEO',
      'CHAIRMAN_ASSISTANT',
      'CHAIRMAN',
      'ADMIN',
    ];
    const finalRole = validRoles.includes(role) ? role : 'HR';
    const isGlobal =
      finalRole === 'ADMIN' ||
      finalRole === 'CHAIRMAN' ||
      can_all_companies === true ||
      can_all_companies === 'true';

    const parsedCompanyIds = parseIdArray(company_ids);
    if (!isGlobal && parsedCompanyIds.length === 0) {
      return res.status(400).json({
        error: 'Vui lòng phân quyền ít nhất 1 Công ty / Chi nhánh (hoặc chọn Quản lý Toàn Tập đoàn).',
      });
    }

    let signatureUrl = null;
    if (req.file) {
      signatureUrl = `/uploads/signatures/${req.file.filename}`;
    } else if (signatureDataUrl) {
      signatureUrl = saveDataUrlImage(signatureDataUrl, 'sig');
    }

    const primaryCompId = parsedCompanyIds[0] || null;
    const passwordHash = bcrypt.hashSync(String(password), 10);
    const initialActiveBit = linkedEmp?.isResigned && finalRole !== 'ADMIN' ? 0 : 1;

    const ins = await pool
      .request()
      .input('username', sql.NVarChar(100), cleanUsername)
      .input('email', sql.NVarChar(255), email ? String(email).trim() : null)
      .input('password_hash', sql.NVarChar(255), passwordHash)
      .input('full_name', sql.NVarChar(255), resolvedFullName)
      .input('employee_code', sql.NVarChar(100), cleanEmpCode)
      .input('role', sql.NVarChar(50), finalRole)
      .input('department', sql.NVarChar(255), String(department || '').trim())
      .input('position_title', sql.NVarChar(255), String(position_title).trim())
      .input('company_id', sql.Int, primaryCompId)
      .input('can_all', sql.Bit, isGlobal ? 1 : 0)
      .input('signature_image', sql.NVarChar(500), signatureUrl)
      .input('active', sql.Bit, initialActiveBit)
      .query(`
        INSERT INTO dbo.users (
          username, email, password_hash, full_name, employee_code, role, department,
          position_title, company_id, can_all_companies, signature_image, active
        )
        OUTPUT INSERTED.id
        VALUES (
          @username, @email, @password_hash, @full_name, @employee_code, @role, @department,
          @position_title, @company_id, @can_all, @signature_image, @active
        )
      `);

    const newUserId = ins.recordset[0].id;
    await syncUserCompanies(pool, newUserId, parsedCompanyIds, primaryCompId);

    const createdUser = await getUserWithCompany(newUserId);
    if (signatureUrl) {
      syncFileInBackground(signatureUrl, {
        username: createdUser.username,
        fullName: createdUser.full_name,
      });
    }
    res.status(201).json({ user: createdUser });
  } catch (err) {
    console.error('Admin create user error:', err);
    res.status(500).json({ error: 'Không thể tạo tài khoản: ' + err.message });
  }
});

// Admin updates user role, multi-company assignments, status, signature, or resets password
app.put('/api/admin/users/:id', requireAuth, requireAdmin, upload.single('signatureFile'), async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    const {
      email,
      full_name,
      employee_code,
      role,
      department,
      position_title,
      can_all_companies,
      company_ids,
      new_password,
      active,
      signatureDataUrl,
    } = req.body;

    const pool = await getPool();
    const existRes = await pool
      .request()
      .input('id', sql.Int, targetId)
      .query('SELECT * FROM dbo.users WHERE id = @id');

    const existing = existRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản.' });
    }

    if (existing.username === 'admin' && (active === false || active === 'false')) {
      return res.status(400).json({ error: 'Không thể khóa tài khoản admin gốc.' });
    }

    const validRoles = [
      'VIEWER',
      'HR',
      'CORP_CLERK',
      'DEPT_HEAD',
      'DEPUTY_DIRECTOR',
      'DIRECTOR',
      'DEPUTY_CEO',
      'CHAIRMAN_ASSISTANT',
      'CHAIRMAN',
      'ADMIN',
    ];
    const finalRole = validRoles.includes(role) ? role : existing.role;
    const isGlobal =
      finalRole === 'ADMIN' ||
      finalRole === 'CHAIRMAN' ||
      can_all_companies === true ||
      can_all_companies === 'true';

    const parsedCompanyIds =
      company_ids !== undefined ? parseIdArray(company_ids) : null;

    if (!isGlobal && parsedCompanyIds !== null && parsedCompanyIds.length === 0) {
      return res.status(400).json({
        error: 'Vui lòng chọn ít nhất 1 Công ty / Chi nhánh quản lý.',
      });
    }

    let sigUrl = existing.signature_image;
    if (req.file) {
      sigUrl = `/uploads/signatures/${req.file.filename}`;
    } else if (signatureDataUrl) {
      const saved = saveDataUrlImage(signatureDataUrl, 'sig');
      if (saved) sigUrl = saved;
    }

    const finalEmpCode =
      employee_code !== undefined
        ? employee_code && String(employee_code).trim()
          ? String(employee_code).trim().toUpperCase()
          : null
        : existing.employee_code
          ? String(existing.employee_code).trim().toUpperCase()
          : null;

    const linkedEmp = finalEmpCode
      ? await getNhanSuEmployeeByCode(pool, finalEmpCode).catch(() => null)
      : null;

    const primaryCompId =
      parsedCompanyIds !== null ? parsedCompanyIds[0] || null : existing.company_id;
    let isActiveBit = active === false || active === 'false' ? 0 : 1;
    if (linkedEmp?.isResigned && finalRole !== 'ADMIN' && existing.username !== 'admin') {
      isActiveBit = 0;
    }

    const resolvedFullName = full_name
      ? String(full_name).trim()
      : linkedEmp?.hoTen || existing.full_name;

    await pool
      .request()
      .input('id', sql.Int, targetId)
      .input('email', sql.NVarChar(255), email !== undefined ? (email ? String(email).trim() : null) : existing.email)
      .input('full_name', sql.NVarChar(255), resolvedFullName)
      .input('employee_code', sql.NVarChar(100), finalEmpCode)
      .input('role', sql.NVarChar(50), finalRole)
      .input('department', sql.NVarChar(255), department !== undefined ? String(department).trim() : existing.department)
      .input('position_title', sql.NVarChar(255), position_title ? String(position_title).trim() : existing.position_title)
      .input('company_id', sql.Int, primaryCompId)
      .input('can_all', sql.Bit, isGlobal ? 1 : 0)
      .input('signature_image', sql.NVarChar(500), sigUrl)
      .input('active', sql.Bit, isActiveBit)
      .query(`
        UPDATE dbo.users
        SET email = @email, full_name = @full_name, employee_code = @employee_code, role = @role,
            department = @department, position_title = @position_title,
            company_id = @company_id, can_all_companies = @can_all,
            signature_image = @signature_image, active = @active
        WHERE id = @id
      `);

    if (new_password && String(new_password).trim()) {
      const newHash = bcrypt.hashSync(String(new_password).trim(), 10);
      await pool
        .request()
        .input('id', sql.Int, targetId)
        .input('hash', sql.NVarChar(255), newHash)
        .query('UPDATE dbo.users SET password_hash = @hash WHERE id = @id');
    }

    if (parsedCompanyIds !== null) {
      await syncUserCompanies(pool, targetId, parsedCompanyIds, primaryCompId);
    }

    const updated = await getUserWithCompany(targetId);
    if (sigUrl && sigUrl !== existing.signature_image) {
      syncFileInBackground(sigUrl, {
        username: updated.username,
        fullName: updated.full_name,
      });
    }
    res.json({ user: updated });
  } catch (err) {
    console.error('Admin update user error:', err);
    res.status(500).json({ error: 'Không thể cập nhật tài khoản: ' + err.message });
  }
});

// Admin deletes a user account safely (preserving existing company documents)
app.delete('/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!targetId) {
      return res.status(400).json({ error: 'ID tài khoản không hợp lệ.' });
    }
    if (targetId === req.user.id) {
      return res.status(400).json({ error: 'Không thể tự xóa tài khoản đang đăng nhập.' });
    }

    const pool = await getPool();
    const existRes = await pool
      .request()
      .input('id', sql.Int, targetId)
      .query('SELECT id, username, full_name FROM dbo.users WHERE id = @id');

    const existing = existRes.recordset[0];
    if (!existing) {
      return res.status(404).json({ error: 'Không tìm thấy tài khoản cần xóa.' });
    }
    if (existing.username === 'admin') {
      return res.status(400).json({ error: 'Không thể xóa tài khoản Quản trị hệ thống gốc (admin).' });
    }

    // Find in-progress documents where this user was a PENDING approver
    const affRes = await pool
      .request()
      .input('uid', sql.Int, targetId)
      .query(`
        SELECT DISTINCT d.id, d.revision, d.status
        FROM dbo.documents d
        JOIN dbo.document_approvers da ON da.document_id = d.id AND da.revision = d.revision
        WHERE da.user_id = @uid AND da.status = 'PENDING' AND d.status LIKE 'PENDING_%'
      `);
    const affectedDocs = affRes.recordset;

    // Detach / reassign references so historical documents & audit logs remain intact
    await pool
      .request()
      .input('id', sql.Int, targetId)
      .input('adminId', sql.Int, req.user.id)
      .query(`
        UPDATE dbo.documents SET director_id = NULL WHERE director_id = @id;
        UPDATE dbo.documents SET chairman_id = NULL WHERE chairman_id = @id;
        UPDATE dbo.documents SET returned_by_id = NULL WHERE returned_by_id = @id;
        UPDATE dbo.documents SET published_by_id = NULL WHERE published_by_id = @id;
        UPDATE dbo.documents SET cancelled_by_id = NULL WHERE cancelled_by_id = @id;
        UPDATE dbo.documents SET creator_id = @adminId WHERE creator_id = @id;
        UPDATE dbo.document_logs SET actor_id = @adminId WHERE actor_id = @id;
        DELETE FROM dbo.document_approvers WHERE user_id = @id;
        DELETE FROM dbo.user_companies WHERE user_id = @id;
      `);

    // Reconcile any in-progress documents whose pending approver was just deleted
    for (const d of affectedDocs) {
      const remRes = await pool
        .request()
        .input('docId', sql.Int, d.id)
        .input('rev', sql.Int, d.revision)
        .query(`
          SELECT stage, step_order
          FROM dbo.document_approvers
          WHERE document_id = @docId AND revision = @rev AND stage <> 'HR' AND status = 'PENDING'
          ORDER BY step_order ASC, id ASC
        `);

      if (remRes.recordset.length > 0) {
        const nextTier = STAGE_BY_ROLE[remRes.recordset[0].stage];
        if (nextTier) {
          await pool
            .request()
            .input('docId', sql.Int, d.id)
            .input('st', sql.NVarChar(50), nextTier.status)
            .query('UPDATE dbo.documents SET status = @st, updated_at = SYSDATETIME() WHERE id = @docId');
        }
      } else {
        const signedCheck = await pool
          .request()
          .input('docId', sql.Int, d.id)
          .input('rev', sql.Int, d.revision)
          .query(`
            SELECT COUNT(*) AS cnt
            FROM dbo.document_approvers
            WHERE document_id = @docId AND revision = @rev AND stage <> 'HR' AND status = 'SIGNED'
          `);

        if (signedCheck.recordset[0].cnt > 0) {
          await pool
            .request()
            .input('docId', sql.Int, d.id)
            .query(`
              UPDATE dbo.documents
              SET status = 'PENDING_PUBLISH', updated_at = SYSDATETIME()
              WHERE id = @docId
            `);
        } else {
          await pool
            .request()
            .input('docId', sql.Int, d.id)
            .input('retBy', sql.Int, req.user.id)
            .input(
              'note',
              sql.NVarChar(sql.MAX),
              `Tài khoản người nhận duyệt (${existing.full_name}) đã bị xóa bởi Quản trị viên — Vui lòng chọn lại người nhận trình ký.`
            )
            .query(`
              UPDATE dbo.documents
              SET status = 'RETURNED', return_note = @note, returned_by_id = @retBy,
                  returned_at = SYSDATETIME(), updated_at = SYSDATETIME()
              WHERE id = @docId
            `);
        }
      }
    }

    await pool
      .request()
      .input('id', sql.Int, targetId)
      .query('DELETE FROM dbo.users WHERE id = @id');

    res.json({ success: true, deletedId: targetId });
  } catch (err) {
    console.error('Admin delete user error:', err);
    res.status(500).json({ error: 'Không thể xóa tài khoản: ' + err.message });
  }
});

// ==================== GOOGLE DRIVE CLOUD STORAGE (ADMIN) ====================

app.get('/api/admin/gdrive/status', requireAuth, requireAdmin, async (req, res) => {
  try {
    const summary = await getDriveStatusSummary(req);
    res.json(summary);
  } catch (err) {
    console.error('gdrive status error:', err);
    res.status(500).json({ error: 'Không thể kiểm tra trạng thái Google Drive: ' + err.message });
  }
});

app.get('/api/admin/gdrive/auth-url', requireAuth, requireAdmin, async (req, res) => {
  try {
    const authUrl = buildGoogleAuthUrl(req);
    res.json({ authUrl, redirectUri: getRedirectUri(req) });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.get('/api/admin/gdrive/callback', async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error) {
      return res.redirect(`/admin/gdrive?error=${encodeURIComponent(String(error))}`);
    }
    if (!code) {
      return res.redirect('/admin/gdrive?error=missing_code');
    }

    const redirectUri = getRedirectUri(req);
    await exchangeCodeAndSaveTokens(String(code), redirectUri);

    // Immediately kick off full background sync of existing PDFs & Signatures
    syncAllExistingFilesToDrive().catch((err) => {
      console.error('[GoogleDrive Initial Sync Error]', err.message);
    });

    return res.redirect('/admin/gdrive?connected=1');
  } catch (err) {
    console.error('Google Drive OAuth callback error:', err);
    return res.redirect(`/admin/gdrive?error=${encodeURIComponent(err.message)}`);
  }
});

app.post('/api/admin/gdrive/sync-all', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await syncAllExistingFilesToDrive();
    const summary = await getDriveStatusSummary(req);
    res.json({ ...result, status: summary });
  } catch (err) {
    console.error('gdrive sync-all error:', err);
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/admin/gdrive/disconnect', requireAuth, requireAdmin, async (req, res) => {
  try {
    await disconnectGoogleDrive();
    const summary = await getDriveStatusSummary(req);
    res.json({ ok: true, status: summary });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== DOCUMENT NUMBERING & COMPOSE PREVIEW ====================

app.get('/api/documents/next-number', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      return res.status(403).json({
        error: 'Tài khoản chỉ có quyền xem văn bản đã ban hành.',
      });
    }
    const { company_id, doc_type_id, year } = req.query;
    if (!company_id || !doc_type_id) {
      return res.status(400).json({ error: 'Thiếu company_id hoặc doc_type_id.' });
    }
    const pool = await getPool();
    const compRes = await pool
      .request()
      .input('id', sql.Int, Number(company_id))
      .query('SELECT * FROM dbo.companies WHERE id = @id');
    const dtRes = await pool
      .request()
      .input('id', sql.Int, Number(doc_type_id))
      .query('SELECT * FROM dbo.doc_types WHERE id = @id');

    const company = compRes.recordset[0];
    const docType = dtRes.recordset[0];
    if (!company || !docType) {
      return res.status(404).json({ error: 'Không tìm thấy công ty hoặc loại văn bản.' });
    }

    const targetYear =
      year && Number.isInteger(Number(year)) && Number(year) >= 2000 && Number(year) <= 2100
        ? Number(year)
        : getCurrentYearVN();

    const preview = await previewNextDocNumber(company.code, docType.code, targetYear);
    res.json({
      ...preview,
      companyCode: company.code,
      companyName: company.name,
      docTypeCode: docType.code,
      docTypeName: docType.name,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi khi tính số văn bản tiếp theo.' });
  }
});

app.post('/api/documents/preview-compose', requireAuth, async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      return res.status(403).json({
        error: 'Tài khoản chỉ có quyền xem văn bản đã ban hành.',
      });
    }
    const {
      company_id,
      doc_type_id,
      doc_number,
      title,
      content,
      location_date_text,
      include_chairman_slot,
    } = req.body;

    const pool = await getPool();
    const compRes = await pool
      .request()
      .input('id', sql.Int, Number(company_id))
      .query('SELECT * FROM dbo.companies WHERE id = @id');
    const dtRes = await pool
      .request()
      .input('id', sql.Int, Number(doc_type_id))
      .query('SELECT * FROM dbo.doc_types WHERE id = @id');

    const company = compRes.recordset[0];
    const docType = dtRes.recordset[0];
    if (!company || !docType) {
      return res.status(400).json({ error: 'Vui lòng chọn Công ty và Loại văn bản.' });
    }

    const previewNum =
      doc_number ||
      (await previewNextDocNumber(company.code, docType.code, getCurrentYearVN())).docNumber;
    const tempName = `preview_${req.user.id}_${Date.now()}.pdf`;
    const tempFull = path.join(DOCS_UPLOAD_DIR, tempName);

    await generateOfficialPdf({
      outputPdfPath: tempFull,
      companyName: company.name,
      docNumber: previewNum,
      docTypeName: docType.name,
      locationDateText: location_date_text || '',
      title: title || 'Trích yếu nội dung văn bản',
      content: content || 'Nội dung chi tiết văn bản...',
      includeChairmanSlot: Boolean(include_chairman_slot),
    });

    res.json({ previewUrl: `/uploads/docs/${tempName}`, docNumber: previewNum });
  } catch (err) {
    console.error('Preview compose error:', err);
    res.status(500).json({ error: 'Không thể tạo bản xem trước PDF.' });
  }
});

// ==================== DOCUMENT WORKFLOW HELPERS ====================

const APPROVAL_STAGES = [
  { stage: 'DEPT_HEAD', stepOrder: 2, status: 'PENDING_DEPT', label: 'Trưởng phòng' },
  {
    stage: 'DEPUTY_DIRECTOR',
    stepOrder: 3,
    status: 'PENDING_DEPUTY_DIRECTOR',
    label: 'Phó Giám đốc',
  },
  { stage: 'DIRECTOR', stepOrder: 4, status: 'PENDING_DIRECTOR', label: 'Giám đốc' },
  { stage: 'DEPUTY_CEO', stepOrder: 5, status: 'PENDING_DEPUTY_CEO', label: 'Phó Tổng Giám đốc' },
  {
    stage: 'CHAIRMAN_ASSISTANT',
    stepOrder: 6,
    status: 'PENDING_CHAIRMAN_ASSISTANT',
    label: 'Trợ lý Chủ tịch',
  },
  { stage: 'CHAIRMAN', stepOrder: 7, status: 'PENDING_CHAIRMAN', label: 'Chủ tịch' },
];

const STAGE_BY_ROLE = Object.fromEntries(APPROVAL_STAGES.map((s) => [s.stage, s]));
const STAGE_BY_STATUS = Object.fromEntries(APPROVAL_STAGES.map((s) => [s.status, s]));
const PENDING_STATUSES = APPROVAL_STAGES.map((s) => s.status);

async function resolveSelectedApprovers(pool, body) {
  const {
    approver_ids,
    dept_head_ids,
    director_id,
    director_ids,
    deputy_ceo_ids,
    chairman_assistant_ids,
    require_chairman,
    chairman_id,
  } = body;

  let rawIds = [];
  if (approver_ids !== undefined) {
    rawIds = parseIdArray(approver_ids);
  } else {
    rawIds.push(...parseIdArray(dept_head_ids));
    if (director_ids !== undefined) {
      rawIds.push(...parseIdArray(director_ids));
    } else if (director_id) {
      rawIds.push(Number(director_id));
    }
    rawIds.push(...parseIdArray(deputy_ceo_ids));
    rawIds.push(...parseIdArray(chairman_assistant_ids));
    const needCh =
      require_chairman === 'true' ||
      require_chairman === true ||
      (require_chairman === undefined && Boolean(chairman_id));
    if (needCh && chairman_id) {
      rawIds.push(Number(chairman_id));
    }
  }

  const uniqueIds = [...new Set(rawIds.map((x) => Number(x)).filter((x) => x > 0))];
  if (uniqueIds.length === 0) {
    return {
      sortedApprovers: [],
      firstPendingStatus: null,
      primaryDirectorId: null,
      targetChairmanId: null,
    };
  }

  const idListSql = uniqueIds.join(',');
  const uRes = await pool.request().query(`
    SELECT id, full_name, role, position_title
    FROM dbo.users
    WHERE active = 1 AND id IN (${idListSql})
  `);

  const sortedApprovers = uRes.recordset
    .filter((u) => Boolean(STAGE_BY_ROLE[u.role]))
    .map((u) => ({
      ...u,
      stage: u.role,
      stepOrder: STAGE_BY_ROLE[u.role].stepOrder,
    }))
    .sort((a, b) => a.stepOrder - b.stepOrder || a.id - b.id);

  const firstPendingStatus =
    sortedApprovers.length > 0 ? STAGE_BY_ROLE[sortedApprovers[0].stage].status : null;
  const primaryDirectorId = sortedApprovers.find((u) => u.stage === 'DIRECTOR')?.id || null;
  const targetChairmanId = sortedApprovers.find((u) => u.stage === 'CHAIRMAN')?.id || null;

  return {
    sortedApprovers,
    firstPendingStatus,
    primaryDirectorId,
    targetChairmanId,
  };
}

function computeDocumentPermissions(doc, approvers, user) {
  if (user.role === 'VIEWER') {
    return {
      canSign: false,
      signStage: null,
      sameStagePendingCount: 0,
      totalPendingApprovers: 0,
      isFinalSigner: false,
      canReject: false,
      canRecall: false,
      signedNonHrCount: 0,
      canEditAndResubmit: false,
      canPublish: false,
      canCancelPublished: false,
      canManageValidity: false,
    };
  }

  const isCreator = doc.creator_id === user.id;
  const currentApprovers = approvers.filter((a) => a.revision === doc.revision);
  const signedNonHrCount = currentApprovers.filter(
    (a) => a.stage !== 'HR' && a.status === 'SIGNED'
  ).length;
  const totalPendingApprovers = currentApprovers.filter(
    (a) => a.stage !== 'HR' && a.status === 'PENDING'
  ).length;

  let canSign = false;
  let signStage = null;

  const activeTier = STAGE_BY_STATUS[doc.status] || null;
  if (activeTier) {
    const stageRows = currentApprovers.filter((a) => a.stage === activeTier.stage);
    const myPending = stageRows.find(
      (a) => a.user_id === user.id && a.status === 'PENDING'
    );
    if (
      myPending ||
      (activeTier.stage === 'DIRECTOR' && stageRows.length === 0 && doc.director_id === user.id) ||
      (activeTier.stage === 'CHAIRMAN' && stageRows.length === 0 && doc.chairman_id === user.id)
    ) {
      canSign = true;
      signStage = activeTier.stage;
    }
  }

  const sameStagePendingCount = signStage
    ? currentApprovers.filter((a) => a.stage === signStage && a.status === 'PENDING').length
    : 0;
  const isFinalSigner = canSign && totalPendingApprovers <= 1;
  const canReject = canSign;

  const isHrIssuer = Boolean(
    user.role === 'ADMIN' ||
      isCreator ||
      ((user.role === 'HR' || user.role === 'CORP_CLERK') &&
        (user.can_all_companies || user.managed_company_ids?.includes(doc.company_id)))
  );

  const canRecall = Boolean(
    (isCreator && PENDING_STATUSES.includes(doc.status) && signedNonHrCount === 0) ||
      (isHrIssuer && doc.status === 'PENDING_PUBLISH')
  );
  const canEditAndResubmit =
    (isCreator || isHrIssuer) && ['DRAFT', 'RETURNED', 'RECALLED'].includes(doc.status);
  const canPublish = Boolean(doc.status === 'PENDING_PUBLISH' && isHrIssuer);
  const canCancelPublished = Boolean(doc.status === 'PUBLISHED' && isHrIssuer);
  const canManageValidity = Boolean(isHrIssuer && doc.status !== 'CANCELLED');

  return {
    canSign,
    signStage,
    sameStagePendingCount,
    totalPendingApprovers,
    isFinalSigner,
    canReject,
    canRecall,
    signedNonHrCount,
    canEditAndResubmit,
    canPublish,
    canCancelPublished,
    canManageValidity,
  };
}

function userCanViewDocument(doc, approvers, user) {
  if (user.role === 'VIEWER') {
    if (doc.status !== 'PUBLISHED') return false;
    return Boolean(user.can_all_companies || user.managed_company_ids?.includes(doc.company_id));
  }
  if (user.can_all_companies) return true;
  if (user.managed_company_ids?.includes(doc.company_id)) return true;
  if (
    doc.creator_id === user.id ||
    doc.director_id === user.id ||
    doc.chairman_id === user.id
  ) {
    return true;
  }
  return approvers.some((a) => a.user_id === user.id);
}

async function getHydratedDocument(docId, currentUser) {
  const pool = await getPool();
  const docRes = await pool
    .request()
    .input('id', sql.Int, Number(docId))
    .query(`
      SELECT d.id, d.doc_number, d.seq_num, d.doc_year, d.company_id, d.doc_type_id,
             d.title, d.summary, d.status, d.creator_id, d.director_id, d.chairman_id,
             d.original_file_path, d.current_file_path, d.revision,
             d.return_note, d.returned_by_id,
             FORMAT(d.effective_start_date, 'yyyy-MM-dd') AS effective_start_date,
             FORMAT(d.effective_end_date, 'yyyy-MM-dd') AS effective_end_date,
             FORMAT(d.effective_start_date, 'dd/MM/yyyy') AS effective_start_vn,
             FORMAT(d.effective_end_date, 'dd/MM/yyyy') AS effective_end_vn,
             d.is_indefinite, d.manually_expired, d.expired_note,
             d.stamp_enabled, d.stamp_x_pct, d.stamp_y_pct,
             d.seal_page, d.seal_x_pct, d.seal_y_pct, d.seal_w_pct, d.seal_h_pct,
             d.published_by_id, d.cancelled_by_id, d.cancel_note,
             FORMAT(d.returned_at, 'dd/MM/yyyy HH:mm') AS returned_at,
             FORMAT(d.published_at, 'dd/MM/yyyy HH:mm') AS published_at,
             FORMAT(d.cancelled_at, 'dd/MM/yyyy HH:mm') AS cancelled_at,
             FORMAT(d.created_at, 'dd/MM/yyyy HH:mm') AS created_at,
             FORMAT(d.updated_at, 'dd/MM/yyyy HH:mm:ss') AS updated_at,
             c.code AS company_code, c.name AS company_name, c.seal_image AS company_seal_image,
             dt.code AS doc_type_code, dt.name AS doc_type_name,
             u_cr.full_name AS creator_name, u_cr.position_title AS creator_title, u_cr.department AS creator_dept, u_cr.role AS creator_role,
             u_dir.full_name AS director_name, u_dir.position_title AS director_title,
             u_ch.full_name AS chairman_name, u_ch.position_title AS chairman_title,
             u_ret.full_name AS returned_by_name, u_ret.position_title AS returned_by_title,
             u_pub.full_name AS published_by_name, u_pub.position_title AS published_by_title,
             u_can.full_name AS cancelled_by_name, u_can.position_title AS cancelled_by_title,
             cf.drive_web_link AS drive_web_link
      FROM dbo.documents d
      JOIN dbo.companies c ON c.id = d.company_id
      JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
      JOIN dbo.users u_cr ON u_cr.id = d.creator_id
      LEFT JOIN dbo.users u_dir ON u_dir.id = d.director_id
      LEFT JOIN dbo.users u_ch ON u_ch.id = d.chairman_id
      LEFT JOIN dbo.users u_ret ON u_ret.id = d.returned_by_id
      LEFT JOIN dbo.users u_pub ON u_pub.id = d.published_by_id
      LEFT JOIN dbo.users u_can ON u_can.id = d.cancelled_by_id
      LEFT JOIN dbo.cloud_files cf ON cf.rel_path = d.current_file_path
      WHERE d.id = @id
    `);

  const doc = docRes.recordset[0];
  if (!doc) return null;

  const [appRes, logRes] = await Promise.all([
    pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .query(`
        SELECT da.*, u.full_name, u.username, u.role, u.department, u.position_title, u.signature_image,
               c.code AS company_code
        FROM dbo.document_approvers da
        JOIN dbo.users u ON u.id = da.user_id
        LEFT JOIN dbo.companies c ON c.id = u.company_id
        WHERE da.document_id = @docId AND da.revision = @rev
        ORDER BY da.step_order ASC, da.id ASC
      `),
    pool
      .request()
      .input('docId', sql.Int, doc.id)
      .query(`
        SELECT dl.id, dl.document_id, dl.revision, dl.actor_id, dl.action, dl.from_status, dl.to_status, dl.note,
               FORMAT(dl.created_at, 'dd/MM/yyyy HH:mm') AS created_at,
               u.full_name AS actor_name, u.position_title AS actor_title, u.role AS actor_role
        FROM dbo.document_logs dl
        JOIN dbo.users u ON u.id = dl.actor_id
        WHERE dl.document_id = @docId
        ORDER BY dl.id DESC
      `),
  ]);

  const approvers = appRes.recordset;
  if (!userCanViewDocument(doc, approvers, currentUser)) {
    return null;
  }

  const logs = logRes.recordset;
  const permissions = computeDocumentPermissions(doc, approvers, currentUser);
  const validityInfo = computeDocumentValidity(doc);

  return {
    ...doc,
    ...validityInfo,
    approvers,
    logs,
    permissions,
  };
}

// ==================== DOCUMENT CRUD & WORKFLOW ROUTES ====================

app.get('/api/documents', requireAuth, async (req, res) => {
  try {
    const { company_id, doc_type_id, status, validity, search, tab } = req.query;
    const pool = await getPool();
    const request = pool.request();

    let query = `
      SELECT d.id, d.doc_number, d.seq_num, d.doc_year, d.company_id, d.doc_type_id,
             d.title, d.summary, d.status, d.creator_id, d.director_id, d.chairman_id,
             d.original_file_path, d.current_file_path, d.revision,
             d.return_note, d.returned_by_id,
             FORMAT(d.effective_start_date, 'yyyy-MM-dd') AS effective_start_date,
             FORMAT(d.effective_end_date, 'yyyy-MM-dd') AS effective_end_date,
             FORMAT(d.effective_start_date, 'dd/MM/yyyy') AS effective_start_vn,
             FORMAT(d.effective_end_date, 'dd/MM/yyyy') AS effective_end_vn,
             d.is_indefinite, d.manually_expired, d.expired_note,
             d.published_by_id, d.cancelled_by_id, d.cancel_note,
             FORMAT(d.published_at, 'dd/MM/yyyy HH:mm') AS published_at,
             FORMAT(d.cancelled_at, 'dd/MM/yyyy HH:mm') AS cancelled_at,
             FORMAT(d.created_at, 'dd/MM/yyyy HH:mm') AS created_at,
             FORMAT(d.updated_at, 'dd/MM/yyyy HH:mm') AS updated_at,
             c.code AS company_code, c.name AS company_name, c.seal_image AS company_seal_image,
             dt.code AS doc_type_code, dt.name AS doc_type_name,
             u_cr.full_name AS creator_name, u_cr.position_title AS creator_title,
             u_dir.full_name AS director_name,
             u_ch.full_name AS chairman_name,
             u_ret.full_name AS returned_by_name, u_ret.position_title AS returned_by_title,
             u_pub.full_name AS published_by_name, u_pub.position_title AS published_by_title,
             u_can.full_name AS cancelled_by_name, u_can.position_title AS cancelled_by_title,
             cf.drive_web_link AS drive_web_link
      FROM dbo.documents d
      JOIN dbo.companies c ON c.id = d.company_id
      JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
      JOIN dbo.users u_cr ON u_cr.id = d.creator_id
      LEFT JOIN dbo.users u_dir ON u_dir.id = d.director_id
      LEFT JOIN dbo.users u_ch ON u_ch.id = d.chairman_id
      LEFT JOIN dbo.users u_ret ON u_ret.id = d.returned_by_id
      LEFT JOIN dbo.users u_pub ON u_pub.id = d.published_by_id
      LEFT JOIN dbo.users u_can ON u_can.id = d.cancelled_by_id
      LEFT JOIN dbo.cloud_files cf ON cf.rel_path = d.current_file_path
      WHERE 1=1
    `;

    if (req.user.role === 'VIEWER') {
      query += " AND d.status = 'PUBLISHED'";
    }
    if (company_id) {
      query += ' AND d.company_id = @company_id';
      request.input('company_id', sql.Int, Number(company_id));
    }
    if (doc_type_id) {
      query += ' AND d.doc_type_id = @doc_type_id';
      request.input('doc_type_id', sql.Int, Number(doc_type_id));
    }
    if (status) {
      query += ' AND d.status = @status';
      request.input('status', sql.NVarChar(50), String(status));
    }
    if (search) {
      query += ' AND (d.doc_number LIKE @kw OR d.title LIKE @kw OR d.summary LIKE @kw)';
      request.input('kw', sql.NVarChar(255), `%${String(search).trim()}%`);
    }

    query += ' ORDER BY d.updated_at DESC, d.id DESC';
    const docsRes = await request.query(query);
    const allDocs = docsRes.recordset;

    const approversByDoc = new Map();
    if (allDocs.length > 0) {
      const appRes = await pool.request().query(`
        SELECT da.*, u.full_name, u.position_title, u.role
        FROM dbo.document_approvers da
        JOIN dbo.documents d ON d.id = da.document_id AND d.revision = da.revision
        JOIN dbo.users u ON u.id = da.user_id
        ORDER BY da.step_order ASC, da.id ASC
      `);
      for (const row of appRes.recordset) {
        if (!approversByDoc.has(row.document_id)) approversByDoc.set(row.document_id, []);
        approversByDoc.get(row.document_id).push(row);
      }
    }

    const todayIso = getTodayVN();

    // Scope documents to user's assigned companies or workflow participation
    const scopedDocs = allDocs
      .map((d) => ({ d, approvers: approversByDoc.get(d.id) || [] }))
      .filter(({ d, approvers }) => userCanViewDocument(d, approvers, req.user))
      .map(({ d, approvers }) => {
        const permissions = computeDocumentPermissions(d, approvers, req.user);
        const validityInfo = computeDocumentValidity(d, todayIso);
        return { ...d, ...validityInfo, approvers, permissions };
      });

    const counts = {
      actionRequired: scopedDocs.filter(
        (d) =>
          d.permissions.canSign ||
          d.permissions.canPublish ||
          (d.creator_id === req.user.id && ['RETURNED', 'RECALLED', 'DRAFT'].includes(d.status))
      ).length,
      inProgress: scopedDocs.filter(
        (d) => PENDING_STATUSES.includes(d.status) || d.status === 'PENDING_PUBLISH'
      ).length,
      published: scopedDocs.filter((d) => d.status === 'PUBLISHED').length,
      cancelled: scopedDocs.filter((d) => d.status === 'CANCELLED').length,
      myCreated: scopedDocs.filter((d) => d.creator_id === req.user.id).length,
      activeValidity: scopedDocs.filter((d) => d.validity_status === 'ACTIVE').length,
      expiredValidity: scopedDocs.filter((d) => d.validity_status === 'EXPIRED').length,
      total: scopedDocs.length,
    };

    let filtered = scopedDocs;
    if (tab === 'inbox') {
      filtered = scopedDocs.filter(
        (d) =>
          d.permissions.canSign ||
          d.permissions.canPublish ||
          (d.creator_id === req.user.id && ['RETURNED', 'RECALLED', 'DRAFT'].includes(d.status))
      );
    } else if (tab === 'published') {
      filtered = scopedDocs.filter((d) => d.status === 'PUBLISHED');
    } else if (tab === 'my_created') {
      filtered = scopedDocs.filter((d) => d.creator_id === req.user.id);
    } else if (tab === 'in_progress') {
      filtered = scopedDocs.filter(
        (d) => PENDING_STATUSES.includes(d.status) || d.status === 'PENDING_PUBLISH'
      );
    }

    if (validity === 'ACTIVE') {
      filtered = filtered.filter((d) => d.validity_status === 'ACTIVE');
    } else if (validity === 'EXPIRED') {
      filtered = filtered.filter((d) => d.validity_status === 'EXPIRED');
    } else if (validity === 'UPCOMING') {
      filtered = filtered.filter((d) => d.validity_status === 'UPCOMING');
    } else if (validity === 'CANCELLED') {
      filtered = filtered.filter((d) => d.validity_status === 'CANCELLED');
    } else if (validity === 'INDEFINITE') {
      filtered = filtered.filter(
        (d) => Boolean(d.is_indefinite) && !d.manually_expired && d.status !== 'CANCELLED'
      );
    }

    res.json({ documents: filtered, counts });
  } catch (err) {
    console.error('List documents error:', err);
    res.status(500).json({ error: 'Không thể tải danh sách văn bản.' });
  }
});

app.get('/api/documents/:id', requireAuth, async (req, res) => {
  try {
    const doc = await getHydratedDocument(req.params.id, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản hoặc bạn không có quyền truy cập.' });
    }
    res.json({ document: doc });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi khi tải chi tiết văn bản.' });
  }
});

// Update validity / manually mark an indefinite document as expired with expiration date
app.put('/api/documents/:id/validity', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canManageValidity) {
      return res.status(403).json({
        error: 'Bạn không có quyền cập nhật trạng thái hiệu lực của văn bản này.',
      });
    }

    const { mode = 'EXPIRE', effective_start_date, effective_end_date, is_indefinite, note = '' } =
      req.body || {};

    const pool = await getPool();
    const cleanNote = String(note || '').trim();

    if (mode === 'EXPIRE') {
      const endIso = normalizeIsoDate(effective_end_date);
      if (!endIso) {
        return res.status(400).json({ error: 'Vui lòng chọn Ngày hết hiệu lực.' });
      }
      if (doc.effective_start_date && endIso < doc.effective_start_date) {
        return res.status(400).json({
          error: `Ngày hết hiệu lực (${formatIsoToVN(endIso)}) không được nhỏ hơn ngày bắt đầu hiệu lực (${doc.effective_start_vn}).`,
        });
      }

      await pool
        .request()
        .input('id', sql.Int, doc.id)
        .input('endIso', sql.VarChar(10), endIso)
        .input('expNote', sql.NVarChar(500), cleanNote || null)
        .query(`
          UPDATE dbo.documents
          SET manually_expired = 1,
              effective_end_date = TRY_CAST(@endIso AS DATE),
              expired_note = @expNote,
              updated_at = SYSDATETIME()
          WHERE id = @id
        `);

      const logMsg =
        `Đã chuyển trạng thái sang HẾT HIỆU LỰC (Ngày hết hiệu lực: ${formatIsoToVN(endIso)})` +
        (cleanNote ? ` — Ghi chú: ${cleanNote}` : '.');

      await pool
        .request()
        .input('docId', sql.Int, doc.id)
        .input('rev', sql.Int, doc.revision)
        .input('actorId', sql.Int, req.user.id)
        .input('st', sql.NVarChar(50), doc.status)
        .input('note', sql.NVarChar(sql.MAX), logMsg)
        .query(`
          INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
          VALUES (@docId, @rev, @actorId, 'EXPIRE_MANUAL', @st, @st, @note)
        `);
    } else {
      const startIso = normalizeIsoDate(effective_start_date) || doc.effective_start_date || getTodayVN();
      const indef = is_indefinite === true || is_indefinite === 'true';
      const endIso = indef ? null : normalizeIsoDate(effective_end_date);

      if (!indef && !endIso) {
        return res.status(400).json({
          error: 'Vui lòng nhập Ngày kết thúc hiệu lực hoặc chọn Không thời hạn.',
        });
      }
      if (!indef && startIso && endIso && endIso < startIso) {
        return res.status(400).json({
          error: 'Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng ngày bắt đầu hiệu lực.',
        });
      }

      await pool
        .request()
        .input('id', sql.Int, doc.id)
        .input('startIso', sql.VarChar(10), startIso)
        .input('endIso', sql.VarChar(10), endIso)
        .input('indef', sql.Bit, indef ? 1 : 0)
        .query(`
          UPDATE dbo.documents
          SET effective_start_date = TRY_CAST(@startIso AS DATE),
              effective_end_date = TRY_CAST(@endIso AS DATE),
              is_indefinite = @indef,
              manually_expired = 0,
              expired_note = NULL,
              updated_at = SYSDATETIME()
          WHERE id = @id
        `);

      const periodText = indef
        ? `Từ ${formatIsoToVN(startIso)} • Không thời hạn`
        : `Từ ${formatIsoToVN(startIso)} đến ${formatIsoToVN(endIso)}`;

      await pool
        .request()
        .input('docId', sql.Int, doc.id)
        .input('rev', sql.Int, doc.revision)
        .input('actorId', sql.Int, req.user.id)
        .input('st', sql.NVarChar(50), doc.status)
        .input(
          'note',
          sql.NVarChar(sql.MAX),
          `Đã cập nhật thời hạn hiệu lực văn bản (${periodText})` + (cleanNote ? ` — ${cleanNote}` : '.')
        )
        .query(`
          INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
          VALUES (@docId, @rev, @actorId, 'UPDATE_VALIDITY', @st, @st, @note)
        `);
    }

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error('Update document validity error:', err);
    res.status(500).json({ error: 'Không thể cập nhật hiệu lực văn bản: ' + err.message });
  }
});

// Admin deletes any document (published or unpublished) and syncs sequence counter
app.delete('/api/documents/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    if (!docId) {
      return res.status(400).json({ error: 'ID văn bản không hợp lệ.' });
    }

    const pool = await getPool();
    const existRes = await pool
      .request()
      .input('id', sql.Int, docId)
      .query(`
        SELECT d.id, d.doc_number, d.seq_num, d.doc_year, d.company_id, d.doc_type_id,
               d.original_file_path, d.current_file_path,
               c.code AS company_code, dt.code AS doc_type_code
        FROM dbo.documents d
        JOIN dbo.companies c ON c.id = d.company_id
        JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
        WHERE d.id = @id
      `);

    const doc = existRes.recordset[0];
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản cần xóa.' });
    }

    await pool
      .request()
      .input('id', sql.Int, docId)
      .query(`
        DELETE FROM dbo.document_logs WHERE document_id = @id;
        DELETE FROM dbo.document_approvers WHERE document_id = @id;
        DELETE FROM dbo.documents WHERE id = @id;
      `);

    // Recalculate current_seq for (year, company_code, doc_type_code) so deleting the latest doc frees its number
    const maxRes = await pool
      .request()
      .input('year', sql.Int, doc.doc_year)
      .input('compId', sql.Int, doc.company_id)
      .input('dtId', sql.Int, doc.doc_type_id)
      .query(`
        SELECT ISNULL(MAX(seq_num), 0) AS max_seq
        FROM dbo.documents
        WHERE doc_year = @year AND company_id = @compId AND doc_type_id = @dtId
      `);
    const maxSeq = maxRes.recordset[0]?.max_seq ?? 0;

    await pool
      .request()
      .input('year', sql.Int, doc.doc_year)
      .input('compCode', sql.NVarChar(50), doc.company_code.toUpperCase())
      .input('dtCode', sql.NVarChar(50), doc.doc_type_code.toUpperCase())
      .input('maxSeq', sql.Int, maxSeq)
      .query(`
        UPDATE dbo.doc_sequences
        SET current_seq = @maxSeq
        WHERE [year] = @year AND company_code = @compCode AND doc_type_code = @dtCode
      `);

    // Best-effort cleanup of PDF files on disk & Google Drive
    const filesToTrash = [doc.original_file_path, doc.current_file_path];
    try {
      const cfRes = await pool
        .request()
        .input('pref', sql.NVarChar(200), `/uploads/docs/doc_${docId}_%`)
        .query('SELECT rel_path FROM dbo.cloud_files WHERE rel_path LIKE @pref');
      for (const r of cfRes.recordset) {
        filesToTrash.push(r.rel_path);
      }
      for (const relUrl of [doc.original_file_path, doc.current_file_path]) {
        const diskPath = urlToDiskPath(relUrl);
        if (diskPath && fs.existsSync(diskPath)) {
          fs.unlinkSync(diskPath);
        }
      }
      if (fs.existsSync(DOCS_UPLOAD_DIR)) {
        const prefix = `doc_${docId}_`;
        for (const fn of fs.readdirSync(DOCS_UPLOAD_DIR)) {
          if (fn.startsWith(prefix)) {
            filesToTrash.push(`/uploads/docs/${fn}`);
            fs.unlinkSync(path.join(DOCS_UPLOAD_DIR, fn));
          }
        }
      }
    } catch {}
    trashCloudFiles(filesToTrash);

    res.json({ success: true, deletedId: docId, docNumber: doc.doc_number });
  } catch (err) {
    console.error('Admin delete document error:', err);
    res.status(500).json({ error: 'Không thể xóa văn bản: ' + err.message });
  }
});

app.post('/api/documents', requireAuth, upload.single('pdfFile'), async (req, res) => {
  try {
    if (req.user.role === 'VIEWER') {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {}
      }
      return res.status(403).json({
        error: 'Tài khoản chỉ có quyền xem văn bản đã ban hành, không được phép tạo văn bản.',
      });
    }
    const {
      company_id,
      doc_type_id,
      title,
      summary,
      mode,
      composed_content,
      location_date_text,
      include_chairman_slot,
      dept_head_ids,
      director_id,
      director_ids,
      require_chairman,
      chairman_id,
      creator_signs,
      save_as_draft,
      placement,
      doc_number_stamp,
      effective_start_date,
      effective_end_date,
      is_indefinite,
      custom_seq,
    } = req.body;

    if (!company_id || !doc_type_id || !title) {
      return res.status(400).json({ error: 'Vui lòng chọn Công ty, Loại văn bản và nhập Tiêu đề.' });
    }

    const startIso = normalizeIsoDate(effective_start_date) || getTodayVN();
    const indefBit = is_indefinite === true || is_indefinite === 'true';
    const endIso = indefBit ? null : normalizeIsoDate(effective_end_date);
    const isDraftCheck = save_as_draft === 'true' || save_as_draft === true;

    if (!isDraftCheck && !indefBit && !endIso) {
      return res.status(400).json({
        error: 'Vui lòng nhập Ngày kết thúc hiệu lực hoặc tích chọn "Không thời hạn".',
      });
    }
    if (!indefBit && startIso && endIso && endIso < startIso) {
      return res.status(400).json({
        error: 'Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu hiệu lực.',
      });
    }

    const targetCompId = Number(company_id);
    if (
      !req.user.can_all_companies &&
      !req.user.managed_company_ids?.includes(targetCompId)
    ) {
      return res.status(403).json({
        error: 'Tài khoản của bạn chưa được phân quyền phát hành văn bản cho công ty này.',
      });
    }

    const pool = await getPool();
    const compRes = await pool
      .request()
      .input('id', sql.Int, targetCompId)
      .query('SELECT * FROM dbo.companies WHERE id = @id');
    const dtRes = await pool
      .request()
      .input('id', sql.Int, Number(doc_type_id))
      .query('SELECT * FROM dbo.doc_types WHERE id = @id');

    const company = compRes.recordset[0];
    const docType = dtRes.recordset[0];
    if (!company || !docType) {
      return res.status(400).json({ error: 'Công ty hoặc Loại văn bản không hợp lệ.' });
    }

    const isDraft = save_as_draft === 'true' || save_as_draft === true;
    const willCreatorSign = creator_signs !== 'false' && creator_signs !== false;

    const {
      sortedApprovers,
      firstPendingStatus,
      primaryDirectorId,
      targetChairmanId,
    } = await resolveSelectedApprovers(pool, req.body);

    if (!isDraft) {
      if (sortedApprovers.length === 0) {
        return res.status(400).json({
          error: 'Vui lòng chọn ít nhất 1 người trong các cấp ký duyệt để gửi trình văn bản.',
        });
      }
      if (willCreatorSign && !req.user.signature_image) {
        return res.status(400).json({
          error: 'Tài khoản của bạn chưa có hình chữ ký. Vui lòng vào mục "Hồ sơ & Chữ ký số" để thêm chữ ký trước khi ký trình.',
        });
      }
    }

    let alloc;
    try {
      alloc = await allocateNextDocNumber(
        company.code,
        docType.code,
        getCurrentYearVN(),
        custom_seq !== undefined && custom_seq !== null && String(custom_seq).trim() !== ''
          ? custom_seq
          : null
      );
    } catch (allocErr) {
      if (req.file?.path && fs.existsSync(req.file.path)) {
        try {
          fs.unlinkSync(req.file.path);
        } catch {}
      }
      if (allocErr.isClientError) {
        return res.status(400).json({ error: allocErr.message });
      }
      throw allocErr;
    }

    let origFileName;
    let origFullPath;

    if (mode === 'compose') {
      origFileName = `doc_${Date.now()}_orig.pdf`;
      origFullPath = path.join(DOCS_UPLOAD_DIR, origFileName);
      await generateOfficialPdf({
        outputPdfPath: origFullPath,
        companyName: company.name,
        docNumber: alloc.docNumber,
        docTypeName: docType.name,
        locationDateText: location_date_text || '',
        title: String(title).trim(),
        content: composed_content || '',
        includeChairmanSlot: include_chairman_slot === 'true' || include_chairman_slot === true,
      });
    } else {
      if (!req.file) {
        return res.status(400).json({ error: 'Vui lòng chọn tệp văn bản PDF tải lên.' });
      }
      origFileName = req.file.filename;
      origFullPath = req.file.path;
    }

    const origUrl = `/uploads/docs/${origFileName}`;
    let currUrl = origUrl;

    const parsedPlacement =
      typeof placement === 'string' ? JSON.parse(placement || '{}') : placement || {};
    const parsedDocStamp =
      typeof doc_number_stamp === 'string'
        ? JSON.parse(doc_number_stamp || 'null')
        : doc_number_stamp || null;

    const signedTimeText = formatVNDateTime();

    if (!isDraft && (willCreatorSign || (parsedDocStamp && parsedDocStamp.enabled))) {
      const currFileName = `doc_${Date.now()}_signed_r1.pdf`;
      const currFullPath = path.join(DOCS_UPLOAD_DIR, currFileName);
      const sigDiskPath = willCreatorSign
        ? await ensureLocalFileFromDrive(req.user.signature_image)
        : null;

      await stampSignatureOnPdf({
        inputPdfPath: origFullPath,
        outputPdfPath: currFullPath,
        signatureImagePath: sigDiskPath,
        signerName: req.user.full_name,
        signerTitle: req.user.position_title,
        signedAtText: signedTimeText,
        placement: parsedPlacement,
        skipSignature: !willCreatorSign,
        docNumberStamp:
          parsedDocStamp && parsedDocStamp.enabled
            ? { ...parsedDocStamp, docNumber: alloc.docNumber }
            : null,
      });
      currUrl = `/uploads/docs/${currFileName}`;
    }

    const initialStatus = isDraft ? 'DRAFT' : firstPendingStatus;

    const docIns = await pool
      .request()
      .input('doc_number', sql.NVarChar(100), alloc.docNumber)
      .input('seq_num', sql.Int, alloc.seq)
      .input('doc_year', sql.Int, alloc.year)
      .input('company_id', sql.Int, company.id)
      .input('doc_type_id', sql.Int, docType.id)
      .input('title', sql.NVarChar(500), String(title).trim())
      .input('summary', sql.NVarChar(sql.MAX), String(summary || ''))
      .input('status', sql.NVarChar(50), initialStatus)
      .input('creator_id', sql.Int, req.user.id)
      .input('director_id', sql.Int, primaryDirectorId)
      .input('chairman_id', sql.Int, targetChairmanId)
      .input('original_file_path', sql.NVarChar(500), origUrl)
      .input('current_file_path', sql.NVarChar(500), currUrl)
      .input('eff_start', sql.VarChar(10), startIso)
      .input('eff_end', sql.VarChar(10), endIso)
      .input('is_indef', sql.Bit, indefBit ? 1 : 0)
      .input('stamp_en', sql.Bit, parsedDocStamp?.enabled ? 1 : 0)
      .input('stamp_x', sql.Float, parsedDocStamp?.xPct != null ? Number(parsedDocStamp.xPct) : null)
      .input('stamp_y', sql.Float, parsedDocStamp?.yPct != null ? Number(parsedDocStamp.yPct) : null)
      .query(`
        INSERT INTO dbo.documents (
          doc_number, seq_num, doc_year, company_id, doc_type_id, title, summary,
          status, creator_id, director_id, chairman_id, original_file_path, current_file_path, revision,
          effective_start_date, effective_end_date, is_indefinite, manually_expired,
          stamp_enabled, stamp_x_pct, stamp_y_pct
        )
        OUTPUT INSERTED.id
        VALUES (
          @doc_number, @seq_num, @doc_year, @company_id, @doc_type_id, @title, @summary,
          @status, @creator_id, @director_id, @chairman_id, @original_file_path, @current_file_path, 1,
          TRY_CAST(@eff_start AS DATE), TRY_CAST(@eff_end AS DATE), @is_indef, 0,
          @stamp_en, @stamp_x, @stamp_y
        )
      `);

    const docId = docIns.recordset[0].id;

    const addApproverRow = async (stage, userId, stepOrder, statusVal, sigMeta = null) => {
      await pool
        .request()
        .input('docId', sql.Int, docId)
        .input('stage', sql.NVarChar(50), stage)
        .input('userId', sql.Int, Number(userId))
        .input('stepOrder', sql.Int, stepOrder)
        .input('statusVal', sql.NVarChar(50), statusVal)
        .input('sigPage', sql.Int, sigMeta ? Number(sigMeta.page || 1) : null)
        .input('sigX', sql.Float, sigMeta ? Number(sigMeta.xPct ?? 0.08) : null)
        .input('sigY', sql.Float, sigMeta ? Number(sigMeta.yPct ?? 0.68) : null)
        .input('sigW', sql.Float, sigMeta ? Number(sigMeta.wPct ?? 0.21) : null)
        .input('sigH', sql.Float, sigMeta ? Number(sigMeta.hPct ?? 0.11) : null)
        .input('actedAt', sql.NVarChar(100), statusVal === 'SIGNED' ? signedTimeText : null)
        .query(`
          INSERT INTO dbo.document_approvers (
            document_id, revision, stage, user_id, step_order, status,
            sig_page, sig_x_pct, sig_y_pct, sig_w_pct, sig_h_pct, acted_at
          )
          VALUES (
            @docId, 1, @stage, @userId, @stepOrder, @statusVal,
            @sigPage, @sigX, @sigY, @sigW, @sigH, @actedAt
          )
        `);
    };

    if (!isDraft) {
      await addApproverRow('HR', req.user.id, 1, 'SIGNED', willCreatorSign ? parsedPlacement : null);
      for (const app of sortedApprovers) {
        await addApproverRow(app.stage, app.id, app.stepOrder, 'PENDING');
      }

      const actorLabel = req.user.role === 'CORP_CLERK' ? 'Văn thư Tổng' : 'Nhân sự';
      const stageNames = [
        ...new Set(sortedApprovers.map((a) => STAGE_BY_ROLE[a.stage]?.label || a.stage)),
      ];
      const submitDesc = `${actorLabel} đã khởi tạo số ${alloc.docNumber}${
        willCreatorSign ? ', ký văn bản' : ' (đăng tệp trình ký)'
      } và gửi trình luồng ký (${sortedApprovers.length} người: ${stageNames.join(' → ')} → Ban hành).`;

      await pool
        .request()
        .input('docId', sql.Int, docId)
        .input('actorId', sql.Int, req.user.id)
        .input('toStatus', sql.NVarChar(50), initialStatus)
        .input('note', sql.NVarChar(sql.MAX), submitDesc)
        .query(`
          INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
          VALUES (@docId, 1, @actorId, 'HR_SUBMIT', 'DRAFT', @toStatus, @note)
        `);
    } else {
      for (const app of sortedApprovers) {
        await addApproverRow(app.stage, app.id, app.stepOrder, 'PENDING');
      }
      await pool
        .request()
        .input('docId', sql.Int, docId)
        .input('actorId', sql.Int, req.user.id)
        .input('note', sql.NVarChar(sql.MAX), `Tạo bản nháp văn bản số ${alloc.docNumber}.`)
        .query(`
          INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
          VALUES (@docId, 1, @actorId, 'CREATE_DRAFT', NULL, 'DRAFT', @note)
        `);
    }

    syncFileInBackground(origUrl, {
      docNumber: alloc.docNumber,
      year: alloc.year,
      companyCode: company.code,
    });
    if (currUrl && currUrl !== origUrl) {
      syncFileInBackground(currUrl, {
        docNumber: alloc.docNumber,
        year: alloc.year,
        companyCode: company.code,
      });
    }

    const hydrated = await getHydratedDocument(docId, req.user);
    res.status(201).json({ document: hydrated });
  } catch (err) {
    console.error('Create document error:', err);
    res.status(500).json({ error: 'Lỗi hệ thống khi tạo văn bản: ' + err.message });
  }
});

app.post('/api/documents/:id/sign', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canSign) {
      return res.status(403).json({ error: 'Bạn không có quyền ký văn bản ở bước hiện tại.' });
    }
    if (!req.user.signature_image) {
      return res.status(400).json({
        error: 'Tài khoản chưa có chữ ký số. Vui lòng vào mục "Hồ sơ & Chữ ký số" để tải lên hoặc ký mẫu trước.',
      });
    }

    const {
      placement = {},
      note = '',
      nextAction = 'PUBLISH',
      chairmanId = null,
    } = req.body;

    const pool = await getPool();
    const stage = doc.permissions.signStage;

    const inputFullPath = await ensureLocalFileFromDrive(doc.current_file_path);
    const nextFileName = `doc_${doc.id}_rev${doc.revision}_${stage.toLowerCase()}_${Date.now()}.pdf`;
    const outputFullPath = path.join(DOCS_UPLOAD_DIR, nextFileName);
    const sigDiskPath = await ensureLocalFileFromDrive(req.user.signature_image);
    const signedTimeText = formatVNDateTime();

    await stampSignatureOnPdf({
      inputPdfPath: inputFullPath,
      outputPdfPath: outputFullPath,
      signatureImagePath: sigDiskPath,
      signerName: req.user.full_name,
      signerTitle: req.user.position_title,
      signedAtText: signedTimeText,
      placement,
      publishStamp: null,
    });

    const newFileUrl = `/uploads/docs/${nextFileName}`;
    syncFileInBackground(newFileUrl, {
      docNumber: doc.doc_number,
      year: doc.doc_year,
      companyCode: doc.company_code,
    });

    const existApp = await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('stage', sql.NVarChar(50), stage)
      .input('userId', sql.Int, req.user.id)
      .query(`
        SELECT id FROM dbo.document_approvers
        WHERE document_id = @docId AND revision = @rev AND stage = @stage AND user_id = @userId
      `);

    if (existApp.recordset[0]) {
      await pool
        .request()
        .input('id', sql.Int, existApp.recordset[0].id)
        .input('note', sql.NVarChar(sql.MAX), note || null)
        .input('page', sql.Int, Number(placement.page || 1))
        .input('x', sql.Float, Number(placement.xPct ?? 0.35))
        .input('y', sql.Float, Number(placement.yPct ?? 0.68))
        .input('w', sql.Float, Number(placement.wPct ?? 0.21))
        .input('h', sql.Float, Number(placement.hPct ?? 0.11))
        .input('actedAt', sql.NVarChar(100), signedTimeText)
        .query(`
          UPDATE dbo.document_approvers
          SET status = 'SIGNED', note = @note, sig_page = @page,
              sig_x_pct = @x, sig_y_pct = @y, sig_w_pct = @w, sig_h_pct = @h, acted_at = @actedAt
          WHERE id = @id
        `);
    } else {
      const stepOrd = STAGE_BY_ROLE[stage]?.stepOrder || 6;
      await pool
        .request()
        .input('docId', sql.Int, doc.id)
        .input('rev', sql.Int, doc.revision)
        .input('stage', sql.NVarChar(50), stage)
        .input('userId', sql.Int, req.user.id)
        .input('stepOrd', sql.Int, stepOrd)
        .input('note', sql.NVarChar(sql.MAX), note || null)
        .input('page', sql.Int, Number(placement.page || 1))
        .input('x', sql.Float, Number(placement.xPct ?? 0.72))
        .input('y', sql.Float, Number(placement.yPct ?? 0.68))
        .input('w', sql.Float, Number(placement.wPct ?? 0.22))
        .input('h', sql.Float, Number(placement.hPct ?? 0.12))
        .input('actedAt', sql.NVarChar(100), signedTimeText)
        .query(`
          INSERT INTO dbo.document_approvers (
            document_id, revision, stage, user_id, step_order, status, note,
            sig_page, sig_x_pct, sig_y_pct, sig_w_pct, sig_h_pct, acted_at
          )
          VALUES (
            @docId, @rev, @stage, @userId, @stepOrd, 'SIGNED', @note,
            @page, @x, @y, @w, @h, @actedAt
          )
        `);
    }

    // Sequential 5-tier check: find any remaining PENDING approvers in ascending step_order
    const remRes = await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .query(`
        SELECT id, stage, user_id, step_order
        FROM dbo.document_approvers
        WHERE document_id = @docId AND revision = @rev AND stage <> 'HR' AND status = 'PENDING'
        ORDER BY step_order ASC, id ASC
      `);
    const remainingApprovers = remRes.recordset;

    let nextStatus = doc.status;
    let logAction = 'SIGN';
    let logNote = note || '';

    if (remainingApprovers.length === 0) {
      // Every selected leader in the workflow has signed -> return to HR / Clerk to inspect & formally PUBLISH!
      nextStatus = 'PENDING_PUBLISH';
      logAction = 'FINAL_SIGN_TO_HR';
      logNote =
        (note ? `${note} — ` : '') +
        `${req.user.full_name} (${req.user.position_title}) đã ký phê duyệt hoàn tất. Toàn bộ các cấp lãnh đạo đã ký đủ — Chuyển về Nhân sự / Văn thư kiểm tra và ban hành chính thức.`;

      await pool
        .request()
        .input('id', sql.Int, doc.id)
        .input('file', sql.NVarChar(500), newFileUrl)
        .query(`
          UPDATE dbo.documents
          SET status = 'PENDING_PUBLISH', current_file_path = @file, updated_at = SYSDATETIME()
          WHERE id = @id
        `);
    } else {
      const nextStageCode = remainingApprovers[0].stage;
      const nextTier = STAGE_BY_ROLE[nextStageCode];
      nextStatus = nextTier ? nextTier.status : doc.status;
      const sameStageRemaining = remainingApprovers.filter((r) => r.stage === stage).length;

      if (sameStageRemaining > 0) {
        logAction = `${stage}_SIGN_PARTIAL`;
        logNote =
          (note ? `${note} — ` : '') +
          `${req.user.full_name} (${req.user.position_title}) đã ký duyệt (còn ${sameStageRemaining} người cùng cấp ${STAGE_BY_ROLE[stage]?.label || ''} chờ ký).`;
      } else {
        logAction = `${stage}_SIGN_NEXT`;
        logNote =
          (note ? `${note} — ` : '') +
          `${req.user.full_name} (${req.user.position_title}) đã ký duyệt. Tự động chuyển trình cấp tiếp theo: ${nextTier?.label || nextStageCode}.`;
      }

      await pool
        .request()
        .input('id', sql.Int, doc.id)
        .input('status', sql.NVarChar(50), nextStatus)
        .input('file', sql.NVarChar(500), newFileUrl)
        .query(`
          UPDATE dbo.documents
          SET status = @status, current_file_path = @file, updated_at = SYSDATETIME()
          WHERE id = @id
        `);
    }

    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('actorId', sql.Int, req.user.id)
      .input('action', sql.NVarChar(100), logAction)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('toSt', sql.NVarChar(50), nextStatus)
      .input('note', sql.NVarChar(sql.MAX), logNote)
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, @action, @fromSt, @toSt, @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error('Sign document error:', err);
    res.status(500).json({ error: 'Lỗi hệ thống khi ký số văn bản: ' + err.message });
  }
});

app.post('/api/documents/:id/reject', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canReject) {
      return res.status(403).json({ error: 'Bạn không có quyền trả về văn bản này ở bước hiện tại.' });
    }

    const { note } = req.body;
    if (!note || !String(note).trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập ghi chú lý do không ký để Nhân sự chỉnh sửa.' });
    }

    const pool = await getPool();
    const stage = doc.permissions.signStage;
    const cleanNote = String(note).trim();

    await pool
      .request()
      .input('note', sql.NVarChar(sql.MAX), cleanNote)
      .input('actedAt', sql.NVarChar(100), formatVNDateTime())
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('stage', sql.NVarChar(50), stage)
      .input('userId', sql.Int, req.user.id)
      .query(`
        UPDATE dbo.document_approvers
        SET status = 'REJECTED', note = @note, acted_at = @actedAt
        WHERE document_id = @docId AND revision = @rev AND stage = @stage AND user_id = @userId
      `);

    await pool
      .request()
      .input('id', sql.Int, doc.id)
      .input('note', sql.NVarChar(sql.MAX), cleanNote)
      .input('retBy', sql.Int, req.user.id)
      .query(`
        UPDATE dbo.documents
        SET status = 'RETURNED', return_note = @note, returned_by_id = @retBy,
            returned_at = SYSDATETIME(), updated_at = SYSDATETIME()
        WHERE id = @id
      `);

    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('actorId', sql.Int, req.user.id)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('note', sql.NVarChar(sql.MAX), `[${req.user.position_title} trả về không ký]: ${cleanNote}`)
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, 'RETURN_TO_HR', @fromSt, 'RETURNED', @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi khi trả về văn bản.' });
  }
});

app.post('/api/documents/:id/publish', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canPublish) {
      return res.status(403).json({
        error: 'Chỉ Nhân sự / Văn thư phụ trách đơn vị (hoặc Admin) mới có quyền ban hành văn bản đã ký đủ.',
      });
    }
    if (!doc.company_seal_image) {
      return res.status(400).json({
        error: `Đơn vị "${doc.company_name}" (${doc.company_code}) chưa được khai báo mẫu Mộc tròn pháp nhân. Vui lòng báo Quản trị viên tải mẫu Mộc tròn tại mục Quản lý Công ty / Chi nhánh trước khi ban hành.`,
      });
    }

    const sealDiskPath = await ensureLocalFileFromDrive(doc.company_seal_image);
    if (!sealDiskPath || !fs.existsSync(sealDiskPath)) {
      return res.status(400).json({
        error: `Không tìm thấy tệp hình Mộc tròn của công ty "${doc.company_code}". Vui lòng cập nhật lại mẫu Mộc tròn trong Quản lý Công ty / Chi nhánh.`,
      });
    }

    // Default seal position overlaps 1/3 left of the highest signed leader's signature if placement omitted
    const signedLeaders = (doc.approvers || [])
      .filter((a) => a.stage !== 'HR' && a.status === 'SIGNED' && a.sig_page != null)
      .sort((a, b) => (b.step_order || 0) - (a.step_order || 0));
    const lastSig = signedLeaders[0] || null;
    const rawPlacement = req.body?.placement || {};
    const sealPlacement = {
      page: Number(rawPlacement.page || lastSig?.sig_page || 1),
      xPct: Number(
        rawPlacement.xPct ?? (lastSig?.sig_x_pct != null ? Math.max(0.02, lastSig.sig_x_pct - 0.055) : 0.58)
      ),
      yPct: Number(
        rawPlacement.yPct ?? (lastSig?.sig_y_pct != null ? Math.max(0.02, lastSig.sig_y_pct - 0.035) : 0.72)
      ),
      wPct: Number(rawPlacement.wPct ?? 0.165),
      hPct: Number(rawPlacement.hPct ?? 0.118),
    };

    const inputFullPath = await ensureLocalFileFromDrive(doc.current_file_path);
    const pubFileName = `doc_${doc.id}_rev${doc.revision}_published_${Date.now()}.pdf`;
    const pubFullPath = path.join(DOCS_UPLOAD_DIR, pubFileName);

    await stampSignatureOnPdf({
      inputPdfPath: inputFullPath,
      outputPdfPath: pubFullPath,
      signatureImagePath: sealDiskPath,
      placement: sealPlacement,
      isSeal: true,
    });

    const pubFileUrl = `/uploads/docs/${pubFileName}`;
    syncFileInBackground(pubFileUrl, {
      docNumber: doc.doc_number,
      year: doc.doc_year,
      companyCode: doc.company_code,
    });

    const cleanNote = String(req.body?.note || '').trim();
    const actorLabel =
      req.user.role === 'CORP_CLERK'
        ? 'Văn thư Tổng'
        : req.user.role === 'ADMIN'
        ? 'Quản trị viên'
        : 'Nhân sự';

    const logNote =
      `${actorLabel} ${req.user.full_name} (${req.user.position_title}) đã đóng Mộc tròn pháp nhân [${doc.company_code}] lên trang ${sealPlacement.page} và xác nhận BAN HÀNH CHÍNH THỨC văn bản số ${doc.doc_number}` +
      (cleanNote ? ` — Ghi chú: ${cleanNote}` : '.');

    const pool = await getPool();
    await pool
      .request()
      .input('id', sql.Int, doc.id)
      .input('file', sql.NVarChar(500), pubFileUrl)
      .input('pubBy', sql.Int, req.user.id)
      .input('sPage', sql.Int, sealPlacement.page)
      .input('sX', sql.Float, sealPlacement.xPct)
      .input('sY', sql.Float, sealPlacement.yPct)
      .input('sW', sql.Float, sealPlacement.wPct)
      .input('sH', sql.Float, sealPlacement.hPct)
      .query(`
        UPDATE dbo.documents
        SET status = 'PUBLISHED',
            current_file_path = @file,
            published_at = SYSDATETIME(),
            published_by_id = @pubBy,
            seal_page = @sPage,
            seal_x_pct = @sX,
            seal_y_pct = @sY,
            seal_w_pct = @sW,
            seal_h_pct = @sH,
            cancelled_by_id = NULL,
            cancelled_at = NULL,
            cancel_note = NULL,
            updated_at = SYSDATETIME()
        WHERE id = @id
      `);

    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('actorId', sql.Int, req.user.id)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('note', sql.NVarChar(sql.MAX), logNote)
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, 'HR_PUBLISH', @fromSt, 'PUBLISHED', @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error('Publish document error:', err);
    res.status(500).json({ error: 'Không thể đóng mộc và ban hành văn bản: ' + err.message });
  }
});

app.post('/api/documents/:id/cancel', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canCancelPublished) {
      return res.status(403).json({
        error: 'Chỉ Nhân sự / Văn thư phụ trách đơn vị (hoặc Admin) mới có quyền hủy văn bản đã ban hành.',
      });
    }

    const cleanNote = String(req.body?.note || '').trim();
    if (!cleanNote) {
      return res.status(400).json({
        error: 'Vui lòng nhập lý do hủy văn bản đã ban hành để lưu nhật ký kiểm soát.',
      });
    }

    const actorLabel =
      req.user.role === 'CORP_CLERK'
        ? 'Văn thư Tổng'
        : req.user.role === 'ADMIN'
        ? 'Quản trị viên'
        : 'Nhân sự';

    const logNote = `[${actorLabel} hủy văn bản đã ban hành]: ${cleanNote}`;

    const pool = await getPool();
    await pool
      .request()
      .input('id', sql.Int, doc.id)
      .input('canBy', sql.Int, req.user.id)
      .input('note', sql.NVarChar(sql.MAX), cleanNote)
      .query(`
        UPDATE dbo.documents
        SET status = 'CANCELLED',
            cancelled_by_id = @canBy,
            cancelled_at = SYSDATETIME(),
            cancel_note = @note,
            updated_at = SYSDATETIME()
        WHERE id = @id
      `);

    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('actorId', sql.Int, req.user.id)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('note', sql.NVarChar(sql.MAX), logNote)
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, 'HR_CANCEL_PUBLISHED', @fromSt, 'CANCELLED', @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error('Cancel published document error:', err);
    res.status(500).json({ error: 'Không thể hủy văn bản đã ban hành: ' + err.message });
  }
});

app.post('/api/documents/:id/recall', requireAuth, async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canRecall) {
      return res.status(400).json({
        error: 'Không thể thu hồi văn bản này (chỉ thu hồi khi chưa có người ký hoặc khi đang chờ Nhân sự ban hành).',
      });
    }

    const pool = await getPool();
    const cleanNote = String(
      req.body.note || 'Nhân sự chủ động thu hồi văn bản để rà soát, chỉnh sửa nội dung.'
    ).trim();

    await pool
      .request()
      .input('id', sql.Int, doc.id)
      .input('note', sql.NVarChar(sql.MAX), cleanNote)
      .input('retBy', sql.Int, req.user.id)
      .query(`
        UPDATE dbo.documents
        SET status = 'RECALLED', return_note = @note, returned_by_id = @retBy,
            returned_at = SYSDATETIME(), updated_at = SYSDATETIME()
        WHERE id = @id
      `);

    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, doc.revision)
      .input('actorId', sql.Int, req.user.id)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('note', sql.NVarChar(sql.MAX), cleanNote)
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, 'HR_RECALL', @fromSt, 'RECALLED', @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Lỗi khi thu hồi văn bản.' });
  }
});

app.post('/api/documents/:id/resubmit', requireAuth, upload.single('pdfFile'), async (req, res) => {
  try {
    const docId = Number(req.params.id);
    const doc = await getHydratedDocument(docId, req.user);
    if (!doc) {
      return res.status(404).json({ error: 'Không tìm thấy văn bản.' });
    }
    if (!doc.permissions.canEditAndResubmit) {
      return res.status(403).json({ error: 'Văn bản không ở trạng thái cho phép chỉnh sửa trình lại.' });
    }

    const {
      title,
      summary,
      file_update_mode = 'keep',
      composed_content,
      location_date_text,
      include_chairman_slot,
      creator_signs,
      placement,
      doc_number_stamp,
      resubmit_note,
      effective_start_date,
      effective_end_date,
      is_indefinite,
      custom_seq,
    } = req.body;

    const startIso =
      normalizeIsoDate(effective_start_date) || doc.effective_start_date || getTodayVN();
    const indefBit =
      is_indefinite !== undefined
        ? is_indefinite === true || is_indefinite === 'true'
        : Boolean(doc.is_indefinite);
    const endIso = indefBit
      ? null
      : normalizeIsoDate(effective_end_date) || doc.effective_end_date || null;

    if (!indefBit && !endIso) {
      return res.status(400).json({
        error: 'Vui lòng nhập Ngày kết thúc hiệu lực hoặc tích chọn "Không thời hạn".',
      });
    }
    if (!indefBit && startIso && endIso && endIso < startIso) {
      return res.status(400).json({
        error: 'Ngày kết thúc hiệu lực phải lớn hơn hoặc bằng Ngày bắt đầu hiệu lực.',
      });
    }

    const willCreatorSign = creator_signs !== 'false' && creator_signs !== false;
    if (willCreatorSign && !req.user.signature_image) {
      return res.status(400).json({ error: 'Tài khoản chưa có hình chữ ký để ký trình lại.' });
    }

    const pool = await getPool();
    const {
      sortedApprovers,
      firstPendingStatus,
      primaryDirectorId,
      targetChairmanId,
    } = await resolveSelectedApprovers(pool, req.body);

    if (sortedApprovers.length === 0) {
      return res.status(400).json({
        error: 'Vui lòng chọn ít nhất 1 người trong các cấp ký duyệt để trình lại văn bản.',
      });
    }

    const nextSubmitStatus = firstPendingStatus;
    const targetDirectorId = primaryDirectorId;

    let origUrl = doc.original_file_path;
    let origFullPath = await ensureLocalFileFromDrive(origUrl);

    if (file_update_mode === 'upload') {
      if (!req.file) {
        return res.status(400).json({ error: 'Vui lòng chọn tệp PDF mới tải lên.' });
      }
      origUrl = `/uploads/docs/${req.file.filename}`;
      origFullPath = req.file.path;
    } else if (file_update_mode === 'compose') {
      const newOrigName = `doc_${doc.id}_orig_rev${doc.revision + 1}_${Date.now()}.pdf`;
      origFullPath = path.join(DOCS_UPLOAD_DIR, newOrigName);
      await generateOfficialPdf({
        outputPdfPath: origFullPath,
        companyName: doc.company_name,
        docNumber: doc.doc_number,
        docTypeName: doc.doc_type_name,
        locationDateText: location_date_text || '',
        title: String(title || doc.title).trim(),
        content: composed_content || '',
        includeChairmanSlot: include_chairman_slot === 'true' || include_chairman_slot === true,
      });
      origUrl = `/uploads/docs/${newOrigName}`;
    }

    const nextRevision = doc.status === 'DRAFT' ? doc.revision : doc.revision + 1;
    const parsedPlacement =
      typeof placement === 'string' ? JSON.parse(placement || '{}') : placement || {};
    const parsedDocStamp =
      typeof doc_number_stamp === 'string'
        ? JSON.parse(doc_number_stamp || 'null')
        : doc_number_stamp || null;
    const signedTimeText = formatVNDateTime();

    let currUrl = origUrl;
    if (willCreatorSign || (parsedDocStamp && parsedDocStamp.enabled)) {
      const signedFileName = `doc_${doc.id}_signed_rev${nextRevision}_${Date.now()}.pdf`;
      const signedFullPath = path.join(DOCS_UPLOAD_DIR, signedFileName);
      const sigDiskPath = willCreatorSign
        ? await ensureLocalFileFromDrive(req.user.signature_image)
        : null;

      await stampSignatureOnPdf({
        inputPdfPath: origFullPath,
        outputPdfPath: signedFullPath,
        signatureImagePath: sigDiskPath,
        signerName: req.user.full_name,
        signerTitle: req.user.position_title,
        signedAtText: signedTimeText,
        placement: parsedPlacement,
        skipSignature: !willCreatorSign,
        docNumberStamp:
          parsedDocStamp && parsedDocStamp.enabled
            ? { ...parsedDocStamp, docNumber: doc.doc_number }
            : null,
      });
      currUrl = `/uploads/docs/${signedFileName}`;
    }

    syncFileInBackground(origUrl, {
      docNumber: doc.doc_number,
      year: doc.doc_year,
      companyCode: doc.company_code,
    });
    if (currUrl && currUrl !== origUrl) {
      syncFileInBackground(currUrl, {
        docNumber: doc.doc_number,
        year: doc.doc_year,
        companyCode: doc.company_code,
      });
    }

    if (doc.status === 'DRAFT') {
      await pool
        .request()
        .input('docId', sql.Int, doc.id)
        .input('rev', sql.Int, nextRevision)
        .query('DELETE FROM dbo.document_approvers WHERE document_id = @docId AND revision = @rev');
    }

    await pool
      .request()
      .input('id', sql.Int, doc.id)
      .input('title', sql.NVarChar(500), String(title || doc.title).trim())
      .input('summary', sql.NVarChar(sql.MAX), String(summary ?? doc.summary))
      .input('nextStatus', sql.NVarChar(50), nextSubmitStatus)
      .input('directorId', sql.Int, targetDirectorId)
      .input('chairmanId', sql.Int, targetChairmanId)
      .input('origUrl', sql.NVarChar(500), origUrl)
      .input('currUrl', sql.NVarChar(500), currUrl)
      .input('rev', sql.Int, nextRevision)
      .input('effStart', sql.VarChar(10), startIso)
      .input('effEnd', sql.VarChar(10), endIso)
      .input('isIndef', sql.Bit, indefBit ? 1 : 0)
      .input('stampEn', sql.Bit, parsedDocStamp?.enabled ? 1 : 0)
      .input('stampX', sql.Float, parsedDocStamp?.xPct != null ? Number(parsedDocStamp.xPct) : null)
      .input('stampY', sql.Float, parsedDocStamp?.yPct != null ? Number(parsedDocStamp.yPct) : null)
      .query(`
        UPDATE dbo.documents
        SET title = @title, summary = @summary, status = @nextStatus,
            director_id = @directorId, chairman_id = @chairmanId,
            original_file_path = @origUrl, current_file_path = @currUrl, revision = @rev,
            effective_start_date = TRY_CAST(@effStart AS DATE),
            effective_end_date = TRY_CAST(@effEnd AS DATE),
            is_indefinite = @isIndef,
            manually_expired = 0,
            expired_note = NULL,
            stamp_enabled = @stampEn,
            stamp_x_pct = @stampX,
            stamp_y_pct = @stampY,
            return_note = NULL, returned_by_id = NULL, returned_at = NULL,
            updated_at = SYSDATETIME()
        WHERE id = @id
      `);

    const insertApp = async (stage, userId, stepOrder, statusVal, sigMeta = null) => {
      await pool
        .request()
        .input('docId', sql.Int, doc.id)
        .input('rev', sql.Int, nextRevision)
        .input('stage', sql.NVarChar(50), stage)
        .input('userId', sql.Int, Number(userId))
        .input('stepOrder', sql.Int, stepOrder)
        .input('statusVal', sql.NVarChar(50), statusVal)
        .input('page', sql.Int, sigMeta ? Number(sigMeta.page || 1) : null)
        .input('x', sql.Float, sigMeta ? Number(sigMeta.xPct ?? 0.08) : null)
        .input('y', sql.Float, sigMeta ? Number(sigMeta.yPct ?? 0.68) : null)
        .input('w', sql.Float, sigMeta ? Number(sigMeta.wPct ?? 0.21) : null)
        .input('h', sql.Float, sigMeta ? Number(sigMeta.hPct ?? 0.11) : null)
        .input('actedAt', sql.NVarChar(100), statusVal === 'SIGNED' ? signedTimeText : null)
        .query(`
          INSERT INTO dbo.document_approvers (
            document_id, revision, stage, user_id, step_order, status,
            sig_page, sig_x_pct, sig_y_pct, sig_w_pct, sig_h_pct, acted_at
          )
          VALUES (
            @docId, @rev, @stage, @userId, @stepOrder, @statusVal,
            @page, @x, @y, @w, @h, @actedAt
          )
        `);
    };

    await insertApp('HR', req.user.id, 1, 'SIGNED', willCreatorSign ? parsedPlacement : null);
    for (const app of sortedApprovers) {
      await insertApp(app.stage, app.id, app.stepOrder, 'PENDING');
    }

    const stageNames = [
      ...new Set(sortedApprovers.map((a) => STAGE_BY_ROLE[a.stage]?.label || a.stage)),
    ];
    await pool
      .request()
      .input('docId', sql.Int, doc.id)
      .input('rev', sql.Int, nextRevision)
      .input('actorId', sql.Int, req.user.id)
      .input('fromSt', sql.NVarChar(50), doc.status)
      .input('toSt', sql.NVarChar(50), nextSubmitStatus)
      .input(
        'note',
        sql.NVarChar(sql.MAX),
        resubmit_note
          ? `Chỉnh sửa & trình lại (Lần ${nextRevision}): ${resubmit_note}`
          : `Đã chỉnh sửa và trình lại luồng ký (${sortedApprovers.length} người: ${stageNames.join(' → ')} → Ban hành, Lần trình ${nextRevision}).`
      )
      .query(`
        INSERT INTO dbo.document_logs (document_id, revision, actor_id, action, from_status, to_status, note)
        VALUES (@docId, @rev, @actorId, 'HR_RESUBMIT', @fromSt, @toSt, @note)
      `);

    const updated = await getHydratedDocument(doc.id, req.user);
    res.json({ document: updated });
  } catch (err) {
    console.error('Resubmit error:', err);
    res.status(500).json({ error: 'Lỗi khi trình lại văn bản: ' + err.message });
  }
});

const distPath = path.join(ROOT_DIR, 'dist');
if (fs.existsSync(distPath)) {
  app.use(
    '/assets',
    express.static(path.join(distPath, 'assets'), {
      immutable: true,
      maxAge: '365d',
    })
  );
  app.use(express.static(distPath, { maxAge: 0 }));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

await initDatabase();

// Periodic background check (every 60s) to automatically lock accounts whose employee_code becomes "Đã Nghỉ Việc"
setInterval(async () => {
  const locked = await reconcileResignedEmployees(null, true);
  if (locked.length > 0) {
    clearDirectoryCaches();
    console.log(`[HR Resignation Auto-Lock] Automatically locked ${locked.length} resigned user account(s):`, locked);
  }
}, 60_000);

app.listen(PORT, () => {
  console.log(`Nam Thang eOffice Server running at http://localhost:${PORT}`);
});
