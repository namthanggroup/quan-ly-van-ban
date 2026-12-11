import fs from 'node:fs';
import path from 'node:path';
import { getPool, sql, ROOT_DIR, DOCS_UPLOAD_DIR, SIGS_UPLOAD_DIR } from './db.js';

const OAUTH_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';

const SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

let cachedAccessToken = null;
let cachedTokenExpiresAt = 0;
const folderCache = new Map();
const folderPending = new Map();

export function getDriveConfig() {
  return {
    clientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
    clientSecret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
    rootFolderId: (process.env.GOOGLE_DRIVE_FOLDER_ID || '').trim(),
  };
}

export async function getSystemSetting(key) {
  const pool = await getPool();
  const res = await pool
    .request()
    .input('k', sql.NVarChar(100), key)
    .query('SELECT setting_value FROM dbo.system_settings WHERE setting_key = @k');
  return res.recordset[0]?.setting_value ?? null;
}

export async function setSystemSetting(key, value) {
  const pool = await getPool();
  await pool
    .request()
    .input('k', sql.NVarChar(100), key)
    .input('v', sql.NVarChar(sql.MAX), value ?? null)
    .query(`
      IF EXISTS (SELECT 1 FROM dbo.system_settings WHERE setting_key = @k)
        UPDATE dbo.system_settings SET setting_value = @v, updated_at = SYSDATETIME() WHERE setting_key = @k;
      ELSE
        INSERT INTO dbo.system_settings (setting_key, setting_value) VALUES (@k, @v);
    `);
}

export function getRedirectUri(req) {
  if (process.env.GOOGLE_REDIRECT_URI) {
    return process.env.GOOGLE_REDIRECT_URI.trim();
  }
  const proto =
    req.headers['x-forwarded-proto']?.split(',')[0]?.trim() || req.protocol || 'http';
  const host =
    req.headers['x-forwarded-host']?.split(',')[0]?.trim() ||
    req.get('host') ||
    `localhost:${process.env.PORT || 4000}`;
  return `${proto}://${host}/api/admin/gdrive/callback`;
}

export function buildGoogleAuthUrl(req, state = 'namthang_gdrive') {
  const { clientId } = getDriveConfig();
  if (!clientId) {
    throw new Error('Chưa cấu hình GOOGLE_CLIENT_ID trong .env');
  }
  const redirectUri = getRedirectUri(req);
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `${OAUTH_AUTH_URL}?${params.toString()}`;
}

async function getRefreshToken() {
  const fromDb = await getSystemSetting('gdrive_refresh_token');
  if (fromDb) return fromDb.trim();
  if (process.env.GOOGLE_REFRESH_TOKEN) return process.env.GOOGLE_REFRESH_TOKEN.trim();
  return null;
}

export async function isDriveConnected() {
  const { clientId, clientSecret, rootFolderId } = getDriveConfig();
  if (!clientId || !clientSecret || !rootFolderId) return false;
  const rt = await getRefreshToken();
  return Boolean(rt);
}

async function getAccessToken() {
  if (cachedAccessToken && Date.now() < cachedTokenExpiresAt - 60_000) {
    return cachedAccessToken;
  }
  const { clientId, clientSecret } = getDriveConfig();
  const refreshToken = await getRefreshToken();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error('Google Drive chưa được kết nối OAuth Refresh Token.');
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });

  const resp = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    throw new Error(
      `Không thể làm mới token Google Drive: ${data.error_description || data.error || resp.status}`
    );
  }

  cachedAccessToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + Number(data.expires_in || 3500) * 1000;
  return cachedAccessToken;
}

export async function exchangeCodeAndSaveTokens(code, redirectUri) {
  const { clientId, clientSecret } = getDriveConfig();
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

  const resp = await fetch(OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await resp.json();
  if (!resp.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'Đổi mã OAuth thất bại.');
  }

  cachedAccessToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + Number(data.expires_in || 3500) * 1000;

  if (data.refresh_token) {
    await setSystemSetting('gdrive_refresh_token', data.refresh_token);
    // Best-effort persist into .env if writable
    try {
      const envPath = path.join(ROOT_DIR, '.env');
      if (fs.existsSync(envPath)) {
        let envText = fs.readFileSync(envPath, 'utf8');
        if (/^GOOGLE_REFRESH_TOKEN=/m.test(envText)) {
          envText = envText.replace(
            /^GOOGLE_REFRESH_TOKEN=.*$/m,
            `GOOGLE_REFRESH_TOKEN=${data.refresh_token}`
          );
        } else {
          envText = `${envText.trimEnd()}\nGOOGLE_REFRESH_TOKEN=${data.refresh_token}\n`;
        }
        fs.writeFileSync(envPath, envText, 'utf8');
      }
    } catch {}
  }

  // Fetch connected Google account profile
  const aboutResp = await fetch(
    `${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress),storageQuota(limit,usage)`,
    {
      headers: { Authorization: `Bearer ${data.access_token}` },
    }
  );
  if (aboutResp.ok) {
    const about = await aboutResp.json();
    if (about.user?.emailAddress) {
      await setSystemSetting('gdrive_email', about.user.emailAddress);
    }
    if (about.user?.displayName) {
      await setSystemSetting('gdrive_name', about.user.displayName);
    }
  }
  await setSystemSetting('gdrive_connected_at', new Date().toISOString());
  folderCache.clear();
  return true;
}

export async function disconnectGoogleDrive() {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  folderCache.clear();
  await setSystemSetting('gdrive_refresh_token', null);
  await setSystemSetting('gdrive_email', null);
  await setSystemSetting('gdrive_name', null);
  await setSystemSetting('gdrive_connected_at', null);
}

async function ensureSubfolder(parentId, folderName) {
  const cacheKey = `${parentId}::${folderName}`;
  if (folderCache.has(cacheKey)) {
    return folderCache.get(cacheKey);
  }
  if (folderPending.has(cacheKey)) {
    return folderPending.get(cacheKey);
  }

  const task = (async () => {
    const token = await getAccessToken();
    const escapedName = folderName.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const q = `'${parentId}' in parents and mimeType = 'application/vnd.google-apps.folder' and name = '${escapedName}' and trashed = false`;
    const listUrl = `${DRIVE_API_BASE}/files?q=${encodeURIComponent(
      q
    )}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`;

    const listResp = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (listResp.ok) {
      const listData = await listResp.json();
      if (listData.files && listData.files.length > 0) {
        const foundId = listData.files[0].id;
        folderCache.set(cacheKey, foundId);
        return foundId;
      }
    }

    const createResp = await fetch(`${DRIVE_API_BASE}/files?supportsAllDrives=true&fields=id`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId],
      }),
    });
    const created = await createResp.json();
    if (!createResp.ok || !created.id) {
      throw new Error(
        `Không thể tạo thư mục "${folderName}" trên Google Drive: ${
          created.error?.message || createResp.status
        }`
      );
    }
    folderCache.set(cacheKey, created.id);
    return created.id;
  })();

  folderPending.set(cacheKey, task);
  try {
    return await task;
  } finally {
    folderPending.delete(cacheKey);
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath || '').toLowerCase();
  if (ext === '.pdf') return 'application/pdf';
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.docx') return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (ext === '.doc') return 'application/msword';
  if (ext === '.pptx') return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (ext === '.ppt') return 'application/vnd.ms-powerpoint';
  if (ext === '.xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === '.xls') return 'application/vnd.ms-excel';
  return 'application/octet-stream';
}

function normalizeRelUrl(relUrl) {
  if (!relUrl) return null;
  const clean = String(relUrl).split('?')[0].trim();
  if (!clean.startsWith('/uploads/')) return null;
  return clean;
}

function relUrlToDisk(relUrl) {
  const norm = normalizeRelUrl(relUrl);
  if (!norm) return null;
  return path.join(ROOT_DIR, norm.replace(/^\/+/, ''));
}

async function resolveTargetDriveFolder(normRelUrl, meta = {}) {
  const { rootFolderId } = getDriveConfig();
  if (!rootFolderId) throw new Error('Thiếu GOOGLE_DRIVE_FOLDER_ID');

  if (normRelUrl.startsWith('/uploads/signatures/')) {
    const baseName = path.basename(normRelUrl);
    if (baseName.startsWith('seal_')) {
      return ensureSubfolder(rootFolderId, 'Moc_Tron_Cong_Ty');
    }
    return ensureSubfolder(rootFolderId, 'Chu_Ky_So');
  }

  const docsRoot = await ensureSubfolder(rootFolderId, 'Van_Ban_PDF');
  const yearStr = String(meta.year || new Date().getFullYear());
  const yearFolder = await ensureSubfolder(docsRoot, yearStr);
  const compCode = String(meta.companyCode || 'CHUNG').trim().toUpperCase();
  return ensureSubfolder(yearFolder, compCode);
}

function buildFriendlyDriveName(normRelUrl, meta = {}) {
  const baseName = path.basename(normRelUrl);
  if (normRelUrl.startsWith('/uploads/signatures/')) {
    if (meta.companyCode) {
      const safeComp = `MOC_TRON_${meta.companyCode}`.replace(/[\\/:*?"<>|]+/g, '-');
      return `${safeComp}__${baseName}`;
    }
    if (meta.username || meta.fullName) {
      const safeLabel = `${meta.fullName || ''} (${meta.username || ''})`
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '-');
      return `${safeLabel}__${baseName}`;
    }
    return baseName;
  }

  if (meta.docNumber) {
    const safeDocNum = String(meta.docNumber).replace(/[\\/:*?"<>|]+/g, '_');
    return `${safeDocNum}__${baseName}`;
  }
  return baseName;
}

/**
 * Uploads or updates a local `/uploads/...` file onto Google Drive and records its Drive ID in SQL Server.
 */
export async function syncLocalFileToDrive(relUrl, meta = {}) {
  const normRel = normalizeRelUrl(relUrl);
  if (!normRel) return null;
  const baseFile = path.basename(normRel);
  if (baseFile.startsWith('preview_')) return null;

  if (!(await isDriveConnected())) return null;

  const diskPath = relUrlToDisk(normRel);
  if (!diskPath || !fs.existsSync(diskPath)) return null;

  const fileBytes = fs.readFileSync(diskPath);
  const mimeType = getMimeType(diskPath);
  const token = await getAccessToken();
  const pool = await getPool();

  const existRes = await pool
    .request()
    .input('rp', sql.NVarChar(500), normRel)
    .query('SELECT drive_file_id FROM dbo.cloud_files WHERE rel_path = @rp');
  const existingDriveId = existRes.recordset[0]?.drive_file_id || null;

  const targetFolderId = await resolveTargetDriveFolder(normRel, meta);
  const friendlyName = buildFriendlyDriveName(normRel, meta);

  const boundary = `nt_gdrive_boundary_${Date.now()}_${Math.random().toString(36).slice(2)}`;
  const metadataObj = existingDriveId
    ? { name: friendlyName }
    : { name: friendlyName, parents: [targetFolderId] };

  const metaPart = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(
      metadataObj
    )}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8'
  );
  const endPart = Buffer.from(`\r\n--${boundary}--`, 'utf8');
  const multipartBody = Buffer.concat([metaPart, fileBytes, endPart]);

  const uploadUrl = existingDriveId
    ? `${DRIVE_UPLOAD_BASE}/files/${existingDriveId}?uploadType=multipart&fields=id,name,webViewLink,size&supportsAllDrives=true`
    : `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,webViewLink,size&supportsAllDrives=true`;

  let resp = await fetch(uploadUrl, {
    method: existingDriveId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body: multipartBody,
  });

  // If existing file was deleted on Drive, re-create via POST
  if (!resp.ok && existingDriveId && resp.status === 404) {
    const createMetaPart = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({
        name: friendlyName,
        parents: [targetFolderId],
      })}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      'utf8'
    );
    resp = await fetch(
      `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id,name,webViewLink,size&supportsAllDrives=true`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body: Buffer.concat([createMetaPart, fileBytes, endPart]),
      }
    );
  }

  const uploaded = await resp.json();
  if (!resp.ok || !uploaded.id) {
    throw new Error(
      `Lỗi tải tệp lên Google Drive (${normRel}): ${uploaded.error?.message || resp.status}`
    );
  }

  const webLink =
    uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`;

  await pool
    .request()
    .input('rp', sql.NVarChar(500), normRel)
    .input('fid', sql.NVarChar(200), uploaded.id)
    .input('dname', sql.NVarChar(300), uploaded.name || friendlyName)
    .input('wlink', sql.NVarChar(500), webLink)
    .input('mime', sql.NVarChar(100), mimeType)
    .input('fsize', sql.BigInt, fileBytes.length)
    .query(`
      IF EXISTS (SELECT 1 FROM dbo.cloud_files WHERE rel_path = @rp)
        UPDATE dbo.cloud_files
        SET drive_file_id = @fid, drive_name = @dname, drive_web_link = @wlink,
            mime_type = @mime, file_size = @fsize, synced_at = SYSDATETIME()
        WHERE rel_path = @rp;
      ELSE
        INSERT INTO dbo.cloud_files (rel_path, drive_file_id, drive_name, drive_web_link, mime_type, file_size)
        VALUES (@rp, @fid, @dname, @wlink, @mime, @fsize);
    `);

  return {
    rel_path: normRel,
    drive_file_id: uploaded.id,
    drive_web_link: webLink,
  };
}

export function syncFileInBackground(relUrl, meta = {}) {
  syncLocalFileToDrive(relUrl, meta).catch((err) => {
    console.error('[GoogleDrive Background Sync]', err.message);
  });
}

/**
 * Ensures the local file exists on disk; if missing (e.g. after publishing to a new server),
 * automatically downloads it from Google Drive into local cache.
 */
export async function ensureLocalFileFromDrive(relUrl) {
  const normRel = normalizeRelUrl(relUrl);
  if (!normRel) return null;
  const diskPath = relUrlToDisk(normRel);
  if (diskPath && fs.existsSync(diskPath)) {
    return diskPath;
  }

  try {
    if (!(await isDriveConnected())) return diskPath;
    const pool = await getPool();
    const rowRes = await pool
      .request()
      .input('rp', sql.NVarChar(500), normRel)
      .query('SELECT drive_file_id FROM dbo.cloud_files WHERE rel_path = @rp');

    const driveId = rowRes.recordset[0]?.drive_file_id;
    if (!driveId) return diskPath;

    const token = await getAccessToken();
    const dlResp = await fetch(
      `${DRIVE_API_BASE}/files/${driveId}?alt=media&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (!dlResp.ok) return diskPath;

    const buf = Buffer.from(await dlResp.arrayBuffer());
    fs.mkdirSync(path.dirname(diskPath), { recursive: true });
    fs.writeFileSync(diskPath, buf);
    return diskPath;
  } catch (err) {
    console.error('[GoogleDrive Restore]', err.message);
    return diskPath;
  }
}

export async function trashCloudFiles(relUrls = []) {
  const cleanUrls = [...new Set(relUrls.map(normalizeRelUrl).filter(Boolean))];
  if (cleanUrls.length === 0) return;

  try {
    const pool = await getPool();
    const connected = await isDriveConnected();
    const token = connected ? await getAccessToken().catch(() => null) : null;

    for (const rp of cleanUrls) {
      const res = await pool
        .request()
        .input('rp', sql.NVarChar(500), rp)
        .query('SELECT drive_file_id FROM dbo.cloud_files WHERE rel_path = @rp');
      const fid = res.recordset[0]?.drive_file_id;
      if (fid && token) {
        await fetch(`${DRIVE_API_BASE}/files/${fid}?supportsAllDrives=true`, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ trashed: true }),
        }).catch(() => {});
      }
      await pool
        .request()
        .input('rp', sql.NVarChar(500), rp)
        .query('DELETE FROM dbo.cloud_files WHERE rel_path = @rp');
    }
  } catch (err) {
    console.error('[GoogleDrive Trash]', err.message);
  }
}

export async function getDriveStatusSummary(req) {
  const { clientId, clientSecret, rootFolderId } = getDriveConfig();
  const configured = Boolean(clientId && clientSecret && rootFolderId);
  const refreshToken = await getRefreshToken();
  const connected = configured && Boolean(refreshToken);

  const email = await getSystemSetting('gdrive_email');
  const displayName = await getSystemSetting('gdrive_name');
  const connectedAt = await getSystemSetting('gdrive_connected_at');

  let quota = null;
  let folderCheckOk = false;
  let folderName = null;
  let liveError = null;

  if (connected) {
    try {
      const token = await getAccessToken();
      const [aboutResp, folderResp] = await Promise.all([
        fetch(`${DRIVE_API_BASE}/about?fields=user(displayName,emailAddress),storageQuota(limit,usage)`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
        fetch(`${DRIVE_API_BASE}/files/${rootFolderId}?fields=id,name,webViewLink&supportsAllDrives=true`, {
          headers: { Authorization: `Bearer ${token}` },
        }),
      ]);
      if (aboutResp.ok) {
        const about = await aboutResp.json();
        quota = about.storageQuota || null;
      }
      if (folderResp.ok) {
        const fInfo = await folderResp.json();
        folderCheckOk = true;
        folderName = fInfo.name;
      } else {
        const errBody = await folderResp.json().catch(() => ({}));
        liveError =
          errBody.error?.message ||
          'Tài khoản Google vừa kết nối chưa có quyền truy cập vào thư mục Google Drive này.';
      }
    } catch (err) {
      liveError = err.message;
    }
  }

  const pool = await getPool();
  const cloudCountRes = await pool.request().query(`
    SELECT
      SUM(CASE WHEN rel_path LIKE '/uploads/docs/%' THEN 1 ELSE 0 END) AS synced_docs,
      SUM(CASE WHEN rel_path LIKE '/uploads/signatures/%' THEN 1 ELSE 0 END) AS synced_sigs,
      ISNULL(SUM(file_size), 0) AS total_bytes
    FROM dbo.cloud_files
  `);
  const recentRes = await pool.request().query(`
    SELECT TOP 15 rel_path, drive_file_id, drive_name, drive_web_link, file_size,
           FORMAT(synced_at, 'dd/MM/yyyy HH:mm:ss') AS synced_at
    FROM dbo.cloud_files
    ORDER BY synced_at DESC, id DESC
  `);

  const localDocsCount = fs.existsSync(DOCS_UPLOAD_DIR)
    ? fs.readdirSync(DOCS_UPLOAD_DIR).filter((f) => !f.startsWith('preview_')).length
    : 0;
  const localSigsCount = fs.existsSync(SIGS_UPLOAD_DIR)
    ? fs.readdirSync(SIGS_UPLOAD_DIR).length
    : 0;

  return {
    configured,
    connected,
    email,
    displayName,
    connectedAt,
    rootFolderId,
    rootFolderUrl: rootFolderId ? `https://drive.google.com/drive/folders/${rootFolderId}` : null,
    folderCheckOk,
    folderName,
    quota,
    liveError,
    redirectUri: req ? getRedirectUri(req) : null,
    stats: {
      syncedDocs: Number(cloudCountRes.recordset[0]?.synced_docs || 0),
      syncedSigs: Number(cloudCountRes.recordset[0]?.synced_sigs || 0),
      totalSyncedBytes: Number(cloudCountRes.recordset[0]?.total_bytes || 0),
      localDocsCount,
      localSigsCount,
    },
    recentFiles: recentRes.recordset,
  };
}

/**
 * Syncs all existing user signature images and document PDFs on disk to Google Drive.
 */
export async function syncAllExistingFilesToDrive() {
  if (!(await isDriveConnected())) {
    throw new Error('Google Drive chưa được kết nối. Vui lòng bấm Kết nối Google Drive trước.');
  }

  const pool = await getPool();
  const [usersRes, companiesRes, docsRes] = await Promise.all([
    pool
      .request()
      .query('SELECT id, username, full_name, signature_image FROM dbo.users WHERE signature_image IS NOT NULL'),
    pool
      .request()
      .query('SELECT id, code, name, seal_image FROM dbo.companies WHERE seal_image IS NOT NULL'),
    pool.request().query(`
      SELECT d.id, d.doc_number, d.doc_year, d.original_file_path, d.current_file_path,
             c.code AS company_code
      FROM dbo.documents d
      JOIN dbo.companies c ON c.id = d.company_id
    `),
  ]);

  const synced = [];
  const errors = [];
  const handledPaths = new Set();

  for (const c of companiesRes.recordset) {
    const norm = normalizeRelUrl(c.seal_image);
    if (!norm || handledPaths.has(norm)) continue;
    handledPaths.add(norm);
    try {
      const r = await syncLocalFileToDrive(norm, { companyCode: c.code });
      if (r) synced.push(r);
    } catch (err) {
      errors.push({ path: norm, error: err.message });
    }
  }

  for (const u of usersRes.recordset) {
    const norm = normalizeRelUrl(u.signature_image);
    if (!norm || handledPaths.has(norm)) continue;
    handledPaths.add(norm);
    try {
      const r = await syncLocalFileToDrive(norm, {
        username: u.username,
        fullName: u.full_name,
      });
      if (r) synced.push(r);
    } catch (err) {
      errors.push({ path: norm, error: err.message });
    }
  }

  for (const d of docsRes.recordset) {
    for (const p of [d.original_file_path, d.current_file_path]) {
      const norm = normalizeRelUrl(p);
      if (!norm || handledPaths.has(norm)) continue;
      handledPaths.add(norm);
      try {
        const r = await syncLocalFileToDrive(norm, {
          docNumber: d.doc_number,
          year: d.doc_year,
          companyCode: d.company_code,
        });
        if (r) synced.push(r);
      } catch (err) {
        errors.push({ path: norm, error: err.message });
      }
    }
  }

  // Also sync any remaining local files in uploads/signatures and uploads/docs
  if (fs.existsSync(SIGS_UPLOAD_DIR)) {
    for (const fn of fs.readdirSync(SIGS_UPLOAD_DIR)) {
      const norm = `/uploads/signatures/${fn}`;
      if (handledPaths.has(norm)) continue;
      handledPaths.add(norm);
      try {
        const r = await syncLocalFileToDrive(norm, {});
        if (r) synced.push(r);
      } catch (err) {
        errors.push({ path: norm, error: err.message });
      }
    }
  }

  if (fs.existsSync(DOCS_UPLOAD_DIR)) {
    for (const fn of fs.readdirSync(DOCS_UPLOAD_DIR)) {
      if (fn.startsWith('preview_')) continue;
      const norm = `/uploads/docs/${fn}`;
      if (handledPaths.has(norm)) continue;
      handledPaths.add(norm);
      try {
        const r = await syncLocalFileToDrive(norm, {});
        if (r) synced.push(r);
      } catch (err) {
        errors.push({ path: norm, error: err.message });
      }
    }
  }

  return { syncedCount: synced.length, errors };
}
