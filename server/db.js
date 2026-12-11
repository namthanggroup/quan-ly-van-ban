import 'dotenv/config';
import sql from 'mssql';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const ROOT_DIR = path.resolve(__dirname, '..');
export const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');
export const DOCS_UPLOAD_DIR = path.join(UPLOADS_DIR, 'docs');
export const SIGS_UPLOAD_DIR = path.join(UPLOADS_DIR, 'signatures');

for (const dir of [UPLOADS_DIR, DOCS_UPLOAD_DIR, SIGS_UPLOAD_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const sqlConfig = {
  user: process.env.DB_USER || 'sa',
  password: process.env.DB_PASSWORD || '',
  server: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 1433),
  database: process.env.DB_NAME || 'namthang-office',
  pool: {
    max: 15,
    min: 1,
    idleTimeoutMillis: 30000,
  },
  options: {
    encrypt: process.env.DB_ENCRYPT !== 'false',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
  },
};

let poolPromise = null;

export async function getPool() {
  if (!poolPromise) {
    poolPromise = sql.connect(sqlConfig).catch((err) => {
      poolPromise = null;
      throw err;
    });
  }
  return poolPromise;
}

export { sql };

export async function initDatabase() {
  const pool = await getPool();

  await pool.request().query(`
    IF OBJECT_ID(N'dbo.companies', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.companies (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(255) NOT NULL,
        short_name NVARCHAR(255) NULL,
        tax_code NVARCHAR(50) NULL,
        phone NVARCHAR(50) NULL,
        address NVARCHAR(500) NULL,
        is_headquarters BIT NOT NULL DEFAULT 0,
        active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    IF COL_LENGTH('dbo.companies', 'tax_code') IS NULL
      ALTER TABLE dbo.companies ADD tax_code NVARCHAR(50) NULL;

    IF COL_LENGTH('dbo.companies', 'phone') IS NULL
      ALTER TABLE dbo.companies ADD phone NVARCHAR(50) NULL;

    IF COL_LENGTH('dbo.companies', 'seal_image') IS NULL
      ALTER TABLE dbo.companies ADD seal_image NVARCHAR(500) NULL;

    IF OBJECT_ID(N'dbo.doc_types', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.doc_types (
        id INT IDENTITY(1,1) PRIMARY KEY,
        code NVARCHAR(50) NOT NULL UNIQUE,
        name NVARCHAR(255) NOT NULL,
        description NVARCHAR(500) NULL,
        skip_dept_head BIT NOT NULL DEFAULT 0,
        active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    IF COL_LENGTH('dbo.doc_types', 'skip_dept_head') IS NULL
      ALTER TABLE dbo.doc_types ADD skip_dept_head BIT NOT NULL DEFAULT 0;

    IF OBJECT_ID(N'dbo.doc_sequences', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.doc_sequences (
        [year] INT NOT NULL,
        company_code NVARCHAR(50) NOT NULL,
        doc_type_code NVARCHAR(50) NOT NULL,
        current_seq INT NOT NULL DEFAULT 0,
        CONSTRAINT PK_doc_sequences PRIMARY KEY ([year], company_code, doc_type_code)
      );
    END;

    IF OBJECT_ID(N'dbo.users', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.users (
        id INT IDENTITY(1,1) PRIMARY KEY,
        username NVARCHAR(100) NOT NULL UNIQUE,
        email NVARCHAR(255) NULL,
        password_hash NVARCHAR(255) NOT NULL,
        full_name NVARCHAR(255) NOT NULL,
        role NVARCHAR(50) NOT NULL CONSTRAINT CK_users_role CHECK (role IN (
          'VIEWER', 'HR', 'CORP_CLERK', 'DEPT_HEAD', 'DEPUTY_DIRECTOR', 'DIRECTOR', 'DEPUTY_CEO', 'CHAIRMAN_ASSISTANT', 'CHAIRMAN', 'ADMIN'
        )),
        department NVARCHAR(255) NULL,
        position_title NVARCHAR(255) NOT NULL,
        company_id INT NULL REFERENCES dbo.companies(id),
        can_all_companies BIT NOT NULL DEFAULT 0,
        signature_image NVARCHAR(500) NULL,
        active BIT NOT NULL DEFAULT 1,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    -- Upgrade existing role CHECK constraint on dbo.users to allow DEPUTY_DIRECTOR & VIEWER
    DECLARE @oldRoleCk NVARCHAR(255);
    SELECT TOP 1 @oldRoleCk = cc.name
    FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'dbo.users')
      AND cc.definition LIKE N'%role%'
      AND (
        cc.definition NOT LIKE N'%DEPUTY_DIRECTOR%'
        OR cc.definition NOT LIKE N'%VIEWER%'
      );

    IF @oldRoleCk IS NOT NULL
    BEGIN
      EXEC(N'ALTER TABLE dbo.users DROP CONSTRAINT [' + @oldRoleCk + N']');
      ALTER TABLE dbo.users ADD CONSTRAINT CK_users_role
        CHECK (role IN (
          'VIEWER', 'HR', 'CORP_CLERK', 'DEPT_HEAD', 'DEPUTY_DIRECTOR', 'DIRECTOR', 'DEPUTY_CEO', 'CHAIRMAN_ASSISTANT', 'CHAIRMAN', 'ADMIN'
        ));
    END;

    IF COL_LENGTH('dbo.users', 'can_all_companies') IS NULL
      ALTER TABLE dbo.users ADD can_all_companies BIT NOT NULL DEFAULT 0;

    IF COL_LENGTH('dbo.users', 'employee_code') IS NULL
      ALTER TABLE dbo.users ADD employee_code NVARCHAR(100) NULL;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_users_employee_code' AND object_id = OBJECT_ID(N'dbo.users'))
      CREATE INDEX IX_users_employee_code ON dbo.users(employee_code);

    IF OBJECT_ID(N'dbo.user_companies', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.user_companies (
        id INT IDENTITY(1,1) PRIMARY KEY,
        user_id INT NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        company_id INT NOT NULL REFERENCES dbo.companies(id),
        is_primary BIT NOT NULL DEFAULT 0,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        CONSTRAINT UQ_user_companies UNIQUE (user_id, company_id)
      );
    END;

    IF OBJECT_ID(N'dbo.documents', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.documents (
        id INT IDENTITY(1,1) PRIMARY KEY,
        doc_number NVARCHAR(100) NOT NULL,
        seq_num INT NOT NULL,
        doc_year INT NOT NULL,
        company_id INT NOT NULL REFERENCES dbo.companies(id),
        doc_type_id INT NOT NULL REFERENCES dbo.doc_types(id),
        title NVARCHAR(500) NOT NULL,
        summary NVARCHAR(MAX) NULL,
        status NVARCHAR(50) NOT NULL CONSTRAINT CK_documents_status CHECK (status IN (
          'DRAFT',
          'PENDING_DEPT',
          'PENDING_DEPUTY_DIRECTOR',
          'PENDING_DIRECTOR',
          'PENDING_DEPUTY_CEO',
          'PENDING_CHAIRMAN_ASSISTANT',
          'PENDING_CHAIRMAN',
          'PENDING_PUBLISH',
          'PUBLISHED',
          'CANCELLED',
          'RETURNED',
          'RECALLED'
        )),
        creator_id INT NOT NULL REFERENCES dbo.users(id),
        director_id INT NULL REFERENCES dbo.users(id),
        chairman_id INT NULL REFERENCES dbo.users(id),
        original_file_path NVARCHAR(500) NOT NULL,
        current_file_path NVARCHAR(500) NOT NULL,
        revision INT NOT NULL DEFAULT 1,
        return_note NVARCHAR(MAX) NULL,
        returned_by_id INT NULL REFERENCES dbo.users(id),
        returned_at DATETIME2 NULL,
        published_at DATETIME2 NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME(),
        updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    -- Upgrade existing status CHECK constraint on dbo.documents (adds PENDING_PUBLISH & CANCELLED)
    DECLARE @oldDocStatusCk NVARCHAR(255);
    SELECT TOP 1 @oldDocStatusCk = cc.name
    FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'dbo.documents')
      AND cc.definition LIKE N'%status%'
      AND (
        cc.definition NOT LIKE N'%PENDING_DEPUTY_DIRECTOR%'
        OR cc.definition NOT LIKE N'%PENDING_PUBLISH%'
        OR cc.definition NOT LIKE N'%CANCELLED%'
      );

    IF @oldDocStatusCk IS NOT NULL
    BEGIN
      EXEC(N'ALTER TABLE dbo.documents DROP CONSTRAINT [' + @oldDocStatusCk + N']');
      ALTER TABLE dbo.documents ADD CONSTRAINT CK_documents_status
        CHECK (status IN (
          'DRAFT',
          'PENDING_DEPT',
          'PENDING_DEPUTY_DIRECTOR',
          'PENDING_DIRECTOR',
          'PENDING_DEPUTY_CEO',
          'PENDING_CHAIRMAN_ASSISTANT',
          'PENDING_CHAIRMAN',
          'PENDING_PUBLISH',
          'PUBLISHED',
          'CANCELLED',
          'RETURNED',
          'RECALLED'
        ));
    END;

    -- Publish & Cancel audit columns on dbo.documents
    IF COL_LENGTH('dbo.documents', 'published_by_id') IS NULL
      ALTER TABLE dbo.documents ADD published_by_id INT NULL REFERENCES dbo.users(id);

    IF COL_LENGTH('dbo.documents', 'cancelled_by_id') IS NULL
      ALTER TABLE dbo.documents ADD cancelled_by_id INT NULL REFERENCES dbo.users(id);

    IF COL_LENGTH('dbo.documents', 'cancelled_at') IS NULL
      ALTER TABLE dbo.documents ADD cancelled_at DATETIME2 NULL;

    IF COL_LENGTH('dbo.documents', 'cancel_note') IS NULL
      ALTER TABLE dbo.documents ADD cancel_note NVARCHAR(MAX) NULL;

    IF COL_LENGTH('dbo.documents', 'seal_page') IS NULL
      ALTER TABLE dbo.documents ADD seal_page INT NULL;

    IF COL_LENGTH('dbo.documents', 'seal_x_pct') IS NULL
      ALTER TABLE dbo.documents ADD seal_x_pct FLOAT NULL;

    IF COL_LENGTH('dbo.documents', 'seal_y_pct') IS NULL
      ALTER TABLE dbo.documents ADD seal_y_pct FLOAT NULL;

    IF COL_LENGTH('dbo.documents', 'seal_w_pct') IS NULL
      ALTER TABLE dbo.documents ADD seal_w_pct FLOAT NULL;

    IF COL_LENGTH('dbo.documents', 'seal_h_pct') IS NULL
      ALTER TABLE dbo.documents ADD seal_h_pct FLOAT NULL;

    -- Document validity period columns (start date, end date, indefinite flag, manual expiration)
    IF COL_LENGTH('dbo.documents', 'effective_start_date') IS NULL
      ALTER TABLE dbo.documents ADD effective_start_date DATE NULL;

    IF COL_LENGTH('dbo.documents', 'effective_end_date') IS NULL
      ALTER TABLE dbo.documents ADD effective_end_date DATE NULL;

    IF COL_LENGTH('dbo.documents', 'is_indefinite') IS NULL
      ALTER TABLE dbo.documents ADD is_indefinite BIT NOT NULL CONSTRAINT DF_documents_is_indefinite DEFAULT 0;

    IF COL_LENGTH('dbo.documents', 'manually_expired') IS NULL
      ALTER TABLE dbo.documents ADD manually_expired BIT NOT NULL CONSTRAINT DF_documents_manually_expired DEFAULT 0;

    IF COL_LENGTH('dbo.documents', 'expired_note') IS NULL
      ALTER TABLE dbo.documents ADD expired_note NVARCHAR(500) NULL;

    IF COL_LENGTH('dbo.documents', 'stamp_enabled') IS NULL
      ALTER TABLE dbo.documents ADD stamp_enabled BIT NOT NULL CONSTRAINT DF_documents_stamp_enabled DEFAULT 0;

    IF COL_LENGTH('dbo.documents', 'stamp_x_pct') IS NULL
      ALTER TABLE dbo.documents ADD stamp_x_pct FLOAT NULL;

    IF COL_LENGTH('dbo.documents', 'stamp_y_pct') IS NULL
      ALTER TABLE dbo.documents ADD stamp_y_pct FLOAT NULL;

    IF OBJECT_ID(N'dbo.document_approvers', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.document_approvers (
        id INT IDENTITY(1,1) PRIMARY KEY,
        document_id INT NOT NULL REFERENCES dbo.documents(id) ON DELETE CASCADE,
        revision INT NOT NULL DEFAULT 1,
        stage NVARCHAR(50) NOT NULL CONSTRAINT CK_approvers_stage CHECK (stage IN (
          'HR', 'DEPT_HEAD', 'DEPUTY_DIRECTOR', 'DIRECTOR', 'DEPUTY_CEO', 'CHAIRMAN_ASSISTANT', 'CHAIRMAN'
        )),
        user_id INT NOT NULL REFERENCES dbo.users(id),
        step_order INT NOT NULL DEFAULT 1,
        status NVARCHAR(50) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'SIGNED', 'REJECTED', 'SKIPPED')),
        note NVARCHAR(MAX) NULL,
        sig_page INT NULL,
        sig_x_pct FLOAT NULL,
        sig_y_pct FLOAT NULL,
        sig_w_pct FLOAT NULL,
        sig_h_pct FLOAT NULL,
        acted_at NVARCHAR(100) NULL
      );
    END;

    -- Upgrade existing stage CHECK constraint on dbo.document_approvers
    DECLARE @oldStageCk NVARCHAR(255);
    SELECT TOP 1 @oldStageCk = cc.name
    FROM sys.check_constraints cc
    WHERE cc.parent_object_id = OBJECT_ID(N'dbo.document_approvers')
      AND cc.definition LIKE N'%stage%'
      AND cc.definition NOT LIKE N'%DEPUTY_DIRECTOR%';

    IF @oldStageCk IS NOT NULL
    BEGIN
      EXEC(N'ALTER TABLE dbo.document_approvers DROP CONSTRAINT [' + @oldStageCk + N']');
      ALTER TABLE dbo.document_approvers ADD CONSTRAINT CK_approvers_stage
        CHECK (stage IN (
          'HR', 'DEPT_HEAD', 'DEPUTY_DIRECTOR', 'DIRECTOR', 'DEPUTY_CEO', 'CHAIRMAN_ASSISTANT', 'CHAIRMAN'
        ));
    END;

    IF OBJECT_ID(N'dbo.document_logs', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.document_logs (
        id INT IDENTITY(1,1) PRIMARY KEY,
        document_id INT NOT NULL REFERENCES dbo.documents(id) ON DELETE CASCADE,
        revision INT NOT NULL DEFAULT 1,
        actor_id INT NOT NULL REFERENCES dbo.users(id),
        action NVARCHAR(100) NOT NULL,
        from_status NVARCHAR(50) NULL,
        to_status NVARCHAR(50) NULL,
        note NVARCHAR(MAX) NULL,
        created_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    IF OBJECT_ID(N'dbo.system_settings', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.system_settings (
        setting_key NVARCHAR(100) NOT NULL PRIMARY KEY,
        setting_value NVARCHAR(MAX) NULL,
        updated_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    IF OBJECT_ID(N'dbo.cloud_files', N'U') IS NULL
    BEGIN
      CREATE TABLE dbo.cloud_files (
        id INT IDENTITY(1,1) PRIMARY KEY,
        rel_path NVARCHAR(500) NOT NULL UNIQUE,
        drive_file_id NVARCHAR(200) NOT NULL,
        drive_name NVARCHAR(300) NULL,
        drive_web_link NVARCHAR(500) NULL,
        mime_type NVARCHAR(100) NULL,
        file_size BIGINT NULL,
        synced_at DATETIME2 NOT NULL DEFAULT SYSDATETIME()
      );
    END;

    -- Performance indexes for fast WAN/Tailscale SQL queries
    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_doc_approvers_doc_rev' AND object_id = OBJECT_ID(N'dbo.document_approvers'))
      CREATE INDEX IX_doc_approvers_doc_rev ON dbo.document_approvers(document_id, revision, step_order);

    -- Drop legacy table-level UNIQUE constraint on dbo.documents(doc_number) so historical cross-branch documents can keep exact doc_number
    DECLARE @oldDocNumUq NVARCHAR(255);
    SELECT TOP 1 @oldDocNumUq = kc.name
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
    JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
    WHERE kc.parent_object_id = OBJECT_ID(N'dbo.documents')
      AND kc.type = 'UQ'
      AND c.name = N'doc_number';

    IF @oldDocNumUq IS NOT NULL
    BEGIN
      EXEC(N'ALTER TABLE dbo.documents DROP CONSTRAINT [' + @oldDocNumUq + N']');
    END;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_documents_doc_number' AND object_id = OBJECT_ID(N'dbo.documents'))
      CREATE INDEX IX_documents_doc_number ON dbo.documents(doc_number);

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_documents_updated' AND object_id = OBJECT_ID(N'dbo.documents'))
      CREATE INDEX IX_documents_updated ON dbo.documents(updated_at DESC, id DESC) INCLUDE (company_id, doc_type_id, status, creator_id, revision);

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_doc_logs_doc' AND object_id = OBJECT_ID(N'dbo.document_logs'))
      CREATE INDEX IX_doc_logs_doc ON dbo.document_logs(document_id, id DESC);

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_user_companies_uid' AND object_id = OBJECT_ID(N'dbo.user_companies'))
      CREATE INDEX IX_user_companies_uid ON dbo.user_companies(user_id, is_primary DESC);

    -- Ensure additional standard document types for legacy & enterprise archive exist
    IF NOT EXISTS (SELECT 1 FROM dbo.doc_types WHERE code = N'BC')
      INSERT INTO dbo.doc_types (code, name, description, skip_dept_head, active)
      VALUES (N'BC', N'Báo cáo', N'Báo cáo tổng kết, báo cáo định kỳ & chuyên đề', 0, 1);

    IF NOT EXISTS (SELECT 1 FROM dbo.doc_types WHERE code = N'BB')
      INSERT INTO dbo.doc_types (code, name, description, skip_dept_head, active)
      VALUES (N'BB', N'Biên bản', N'Biên bản họp, biên bản làm việc & nghiệm thu', 0, 1);

    IF NOT EXISTS (SELECT 1 FROM dbo.doc_types WHERE code = N'KH')
      INSERT INTO dbo.doc_types (code, name, description, skip_dept_head, active)
      VALUES (N'KH', N'Kế hoạch', N'Kế hoạch triển khai công tác, kinh doanh & vận hành', 0, 1);

    IF NOT EXISTS (SELECT 1 FROM dbo.doc_types WHERE code = N'KHAC')
      INSERT INTO dbo.doc_types (code, name, description, skip_dept_head, active)
      VALUES (N'KHAC', N'Văn bản khác', N'Giấy ủy quyền, biểu mẫu, giáo trình, hợp đồng & tài liệu khác', 0, 1);
  `);

  // Backfill legacy documents created before validity columns existed
  await pool.request().query(`
    UPDATE dbo.documents
    SET effective_start_date = CAST(ISNULL(published_at, created_at) AS DATE),
        is_indefinite = 1
    WHERE effective_start_date IS NULL AND effective_end_date IS NULL;
  `);

  // Ensure default system administrator account: admin / 123123
  const adminCheck = await pool
    .request()
    .input('username', sql.NVarChar(100), 'admin')
    .query('SELECT id FROM dbo.users WHERE username = @username');

  if (adminCheck.recordset.length === 0) {
    const adminHash = bcrypt.hashSync('123123', 10);
    await pool
      .request()
      .input('username', sql.NVarChar(100), 'admin')
      .input('password_hash', sql.NVarChar(255), adminHash)
      .input('full_name', sql.NVarChar(255), 'Quản trị Hệ thống')
      .input('role', sql.NVarChar(50), 'ADMIN')
      .input('department', sql.NVarChar(255), 'Ban Quản trị Hệ thống')
      .input('position_title', sql.NVarChar(255), 'Quản trị viên Hệ thống')
      .query(`
        INSERT INTO dbo.users (
          username, password_hash, full_name, role, department, position_title, can_all_companies, active
        )
        VALUES (
          @username, @password_hash, @full_name, @role, @department, @position_title, 1, 1
        )
      `);
    console.log('[SQL Server] Initialized default admin account (username: admin)');
  }

  // Ensure Tập Đoàn Nam Thắng (TĐNT) headquarters entity exists for Văn thư Tổng
  let tdntRes = await pool
    .request()
    .query("SELECT id FROM dbo.companies WHERE code IN (N'TĐNT', N'TDNT')");
  let tdntId = tdntRes.recordset[0]?.id || null;

  if (!tdntId) {
    const insTdnt = await pool
      .request()
      .input('code', sql.NVarChar(50), 'TĐNT')
      .input('name', sql.NVarChar(255), 'TẬP ĐOÀN NAM THẮNG')
      .input('short_name', sql.NVarChar(255), 'Tập đoàn Nam Thắng')
      .query(`
        INSERT INTO dbo.companies (code, name, short_name, is_headquarters, active)
        OUTPUT INSERTED.id
        VALUES (@code, @name, @short_name, 1, 1)
      `);
    tdntId = insTdnt.recordset[0]?.id || null;
    console.log('[SQL Server] Initialized headquarters company TĐNT (TẬP ĐOÀN NAM THẮNG)');
  }

  // Upgrade existing vanthutong account (if present as HR) to dedicated CORP_CLERK role
  const vttRes = await pool
    .request()
    .query("SELECT id, role, company_id FROM dbo.users WHERE username = N'vanthutong'");
  if (vttRes.recordset[0]) {
    const vtt = vttRes.recordset[0];
    if (vtt.role === 'HR') {
      await pool
        .request()
        .input('id', sql.Int, vtt.id)
        .input('compId', sql.Int, tdntId || vtt.company_id)
        .query(`
          UPDATE dbo.users
          SET role = N'CORP_CLERK',
              company_id = COALESCE(@compId, company_id),
              can_all_companies = 1
          WHERE id = @id
        `);
    }
    if (tdntId) {
      await pool
        .request()
        .input('uid', sql.Int, vtt.id)
        .input('cid', sql.Int, tdntId)
        .query(`
          IF NOT EXISTS (SELECT 1 FROM dbo.user_companies WHERE user_id = @uid AND company_id = @cid)
            INSERT INTO dbo.user_companies (user_id, company_id, is_primary) VALUES (@uid, @cid, 1);
        `);
    }
  }

  // Backfill employee_code from [nhansu-namthang].[dbo].[nhanVien] when linked by nguoiDung or exact maNhanVien = username
  await pool.request().query(`
    IF DB_ID(N'nhansu-namthang') IS NOT NULL
    BEGIN
      UPDATE u
      SET u.employee_code = UPPER(LTRIM(RTRIM(src.maNhanVien)))
      FROM dbo.users u
      CROSS APPLY (
        SELECT TOP 1 nv.maNhanVien
        FROM [nhansu-namthang].[dbo].[nhanVien] nv
        LEFT JOIN [nhansu-namthang].[dbo].[nguoiDung] nd ON nd.id = nv.idNguoiDung
        WHERE nv.maNhanVien IS NOT NULL
          AND LTRIM(RTRIM(nv.maNhanVien)) <> N''
          AND (
            LOWER(LTRIM(RTRIM(nd.email))) = LOWER(LTRIM(RTRIM(u.username)))
            OR UPPER(LTRIM(RTRIM(nv.maNhanVien))) = UPPER(LTRIM(RTRIM(u.username)))
          )
        ORDER BY
          CASE
            WHEN UPPER(LTRIM(RTRIM(ISNULL(nv.trangThai, N'')))) IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
            THEN 1 ELSE 0
          END ASC
      ) src
      WHERE u.employee_code IS NULL AND u.username <> N'admin';
    END
  `);

  await reconcileResignedEmployees(pool, true);

  console.log(`[SQL Server] Connected to ${sqlConfig.server}:${sqlConfig.port}/${sqlConfig.database}`);
}

const RESIGNED_STATUS_SET = new Set(['ĐÃ NGHỈ VIỆC', 'ĐÃ CHẤM DỨT', 'NGHI_VIEC', 'RESIGNED']);

export function isNhanSuResignedStatus(trangThai) {
  const s1 = String(trangThai || '').trim().toUpperCase();
  return RESIGNED_STATUS_SET.has(s1);
}

let lastReconcileAt = 0;

/**
 * Automatically locks (active = 0) any non-ADMIN user whose linked employee_code
 * has trangThai = "Đã Nghỉ Việc" / "Đã Chấm Dứt" in [nhansu-namthang].[dbo].[nhanVien].
 * Note: Only checks nv.trangThai (never nv.loaiNghiViec, which holds default values on active staff).
 */
export async function reconcileResignedEmployees(existingPool = null, force = false) {
  const now = Date.now();
  if (!force && now - lastReconcileAt < 8_000) {
    return [];
  }
  lastReconcileAt = now;

  try {
    const pool = existingPool || (await getPool());
    const res = await pool.request().query(`
      IF DB_ID(N'nhansu-namthang') IS NOT NULL
      BEGIN
        UPDATE u
        SET u.active = 0
        OUTPUT INSERTED.id
        FROM dbo.users u
        WHERE u.role <> N'ADMIN'
          AND u.active = 1
          AND u.employee_code IS NOT NULL
          AND LTRIM(RTRIM(u.employee_code)) <> N''
          AND EXISTS (
            SELECT 1
            FROM [nhansu-namthang].[dbo].[nhanVien] nv
            WHERE UPPER(LTRIM(RTRIM(nv.maNhanVien))) = UPPER(LTRIM(RTRIM(u.employee_code)))
              AND UPPER(LTRIM(RTRIM(ISNULL(nv.trangThai, N'')))) IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
          )
          AND NOT EXISTS (
            SELECT 1
            FROM [nhansu-namthang].[dbo].[nhanVien] nv2
            WHERE UPPER(LTRIM(RTRIM(nv2.maNhanVien))) = UPPER(LTRIM(RTRIM(u.employee_code)))
              AND UPPER(LTRIM(RTRIM(ISNULL(nv2.trangThai, N'')))) NOT IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
          );
      END
    `);
    return (res.recordset || []).map((r) => Number(r.id));
  } catch (err) {
    console.error('[reconcileResignedEmployees]', err.message);
    return [];
  }
}

export async function getNhanSuEmployeeByCode(existingPool, employeeCode) {
  const cleanCode = String(employeeCode || '').trim().toUpperCase();
  if (!cleanCode) return null;
  const pool = existingPool || (await getPool());
  const res = await pool
    .request()
    .input('code', sql.NVarChar(100), cleanCode)
    .query(`
      IF DB_ID(N'nhansu-namthang') IS NOT NULL
      BEGIN
        SELECT TOP 1
          UPPER(LTRIM(RTRIM(nv.maNhanVien))) AS maNhanVien,
          LTRIM(RTRIM(nv.hoTen)) AS hoTen,
          nv.email,
          nv.soDienThoai,
          nv.trangThai,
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
        WHERE UPPER(LTRIM(RTRIM(nv.maNhanVien))) = @code
        ORDER BY
          CASE
            WHEN UPPER(LTRIM(RTRIM(ISNULL(nv.trangThai, N'')))) IN (N'ĐÃ NGHỈ VIỆC', N'ĐÃ CHẤM DỨT', N'NGHI_VIEC', N'RESIGNED')
            THEN 1 ELSE 0
          END ASC;
      END
    `);
  const row = res.recordset?.[0];
  if (!row) return null;
  return {
    ...row,
    isResigned: isNhanSuResignedStatus(row.trangThai),
  };
}

export function getCurrentYearVN() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')?.value);
  return Number.isInteger(y) && y > 2000 ? y : new Date().getFullYear();
}

export function formatSeqNumber(seq, year, companyCode, docTypeCode) {
  const padded = String(seq).padStart(2, '0');
  return `${padded}/${year}/${companyCode.toUpperCase()}/${docTypeCode.toUpperCase()}`;
}

export async function previewNextDocNumber(companyCode, docTypeCode, year = getCurrentYearVN()) {
  const pool = await getPool();
  const cCode = companyCode.toUpperCase();
  const tCode = docTypeCode.toUpperCase();
  const res = await pool
    .request()
    .input('year', sql.Int, year)
    .input('companyCode', sql.NVarChar(50), cCode)
    .input('docTypeCode', sql.NVarChar(50), tCode)
    .query(`
      SELECT
        ISNULL(
          (SELECT current_seq FROM dbo.doc_sequences
           WHERE [year] = @year AND company_code = @companyCode AND doc_type_code = @docTypeCode),
          0
        ) AS seq_table_val,
        ISNULL(
          (SELECT MAX(d.seq_num)
           FROM dbo.documents d
           JOIN dbo.companies c ON c.id = d.company_id
           JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
           WHERE d.doc_year = @year AND UPPER(c.code) = @companyCode AND UPPER(dt.code) = @docTypeCode),
          0
        ) AS max_doc_seq
    `);

  const row = res.recordset[0] || {};
  const currentMax = Math.max(Number(row.seq_table_val || 0), Number(row.max_doc_seq || 0));
  const nextSeq = currentMax + 1;
  return {
    seq: nextSeq,
    year,
    docNumber: formatSeqNumber(nextSeq, year, cCode, tCode),
  };
}

export async function allocateNextDocNumber(
  companyCode,
  docTypeCode,
  year = getCurrentYearVN(),
  customSeq = null
) {
  const pool = await getPool();
  const cCode = companyCode.toUpperCase();
  const tCode = docTypeCode.toUpperCase();

  if (customSeq !== null && customSeq !== undefined && String(customSeq).trim() !== '') {
    const rawStr = String(customSeq).trim();
    if (!/^\d+$/.test(rawStr)) {
      const err = new Error('Số thứ tự văn bản chỉ được phép nhập chữ số nguyên dương (VD: 1, 15, 1000).');
      err.isClientError = true;
      throw err;
    }
    const desiredSeq = Number(rawStr);
    if (!Number.isInteger(desiredSeq) || desiredSeq < 1 || desiredSeq > 9999999) {
      const err = new Error('Số thứ tự văn bản phải nằm trong khoảng từ 1 đến 9.999.999.');
      err.isClientError = true;
      throw err;
    }

    const desiredDocNumber = formatSeqNumber(desiredSeq, year, cCode, tCode);
    const dupCheck = await pool
      .request()
      .input('docNum', sql.NVarChar(100), desiredDocNumber)
      .input('year', sql.Int, year)
      .input('companyCode', sql.NVarChar(50), cCode)
      .input('docTypeCode', sql.NVarChar(50), tCode)
      .input('seq', sql.Int, desiredSeq)
      .query(`
        SELECT TOP 1 d.doc_number
        FROM dbo.documents d
        JOIN dbo.companies c ON c.id = d.company_id
        JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
        WHERE d.doc_number = @docNum
           OR (d.doc_year = @year AND UPPER(c.code) = @companyCode AND UPPER(dt.code) = @docTypeCode AND d.seq_num = @seq)
      `);

    if (dupCheck.recordset.length > 0) {
      const suggested = await previewNextDocNumber(cCode, tCode, year);
      const err = new Error(
        `Số văn bản "${desiredDocNumber}" đã được cấp trước đó. Gợi ý số tiếp theo chưa sử dụng: ${suggested.docNumber} (STT ${suggested.seq}).`
      );
      err.isClientError = true;
      throw err;
    }

    await pool
      .request()
      .input('year', sql.Int, year)
      .input('companyCode', sql.NVarChar(50), cCode)
      .input('docTypeCode', sql.NVarChar(50), tCode)
      .input('desiredSeq', sql.Int, desiredSeq)
      .query(`
        MERGE dbo.doc_sequences WITH (UPDLOCK, HOLDLOCK) AS target
        USING (SELECT @year AS [year], @companyCode AS company_code, @docTypeCode AS doc_type_code) AS src
        ON target.[year] = src.[year]
           AND target.company_code = src.company_code
           AND target.doc_type_code = src.doc_type_code
        WHEN MATCHED THEN
          UPDATE SET current_seq = CASE WHEN target.current_seq < @desiredSeq THEN @desiredSeq ELSE target.current_seq END
        WHEN NOT MATCHED THEN
          INSERT ([year], company_code, doc_type_code, current_seq)
          VALUES (src.[year], src.company_code, src.doc_type_code, @desiredSeq);
      `);

    return {
      seq: desiredSeq,
      year,
      docNumber: desiredDocNumber,
    };
  }

  const res = await pool
    .request()
    .input('year', sql.Int, year)
    .input('companyCode', sql.NVarChar(50), cCode)
    .input('docTypeCode', sql.NVarChar(50), tCode)
    .query(`
      DECLARE @maxDocSeq INT = ISNULL((
        SELECT MAX(d.seq_num)
        FROM dbo.documents d
        JOIN dbo.companies c ON c.id = d.company_id
        JOIN dbo.doc_types dt ON dt.id = d.doc_type_id
        WHERE d.doc_year = @year AND UPPER(c.code) = @companyCode AND UPPER(dt.code) = @docTypeCode
      ), 0);

      MERGE dbo.doc_sequences WITH (UPDLOCK, HOLDLOCK) AS target
      USING (SELECT @year AS [year], @companyCode AS company_code, @docTypeCode AS doc_type_code) AS src
      ON target.[year] = src.[year]
         AND target.company_code = src.company_code
         AND target.doc_type_code = src.doc_type_code
      WHEN MATCHED THEN
        UPDATE SET current_seq = (CASE WHEN target.current_seq > @maxDocSeq THEN target.current_seq ELSE @maxDocSeq END) + 1
      WHEN NOT MATCHED THEN
        INSERT ([year], company_code, doc_type_code, current_seq)
        VALUES (src.[year], src.company_code, src.doc_type_code, @maxDocSeq + 1)
      OUTPUT INSERTED.current_seq AS seq;
    `);

  const nextSeq = res.recordset[0].seq;
  return {
    seq: nextSeq,
    year,
    docNumber: formatSeqNumber(nextSeq, year, cCode, tCode),
  };
}
