const express = require('express');
const router = express.Router();
const passport = require('passport');
const bcrypt = require('bcrypt');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const db = require('../databaseConfig/dbConfig');
const { catatAudit, isAuthenticated, isSiswa, isPetugas } = require('../middleware/middleware');

const ALLOWED_SISWA_TABS = ['ringkasan', 'form', 'status'];
const ITEMS_PER_PAGE = 5;

const uploadDir = path.join(__dirname, '..', 'public', 'uploads', 'pengajuan');
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const safeBase = path
            .basename(file.originalname, ext)
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 30);
        const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
        cb(null, `kondisi-${req.user.id}-${uniqueSuffix}-${safeBase}${ext}`);
    }
});

const fileFilter = (req, file, cb) => {
    const allowedMime = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    const allowedExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedMime.includes(file.mimetype) && allowedExt.includes(ext)) {
        return cb(null, true);
    }
    return cb(new Error('FORMAT_INVALID'));
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: 5 * 1024 * 1024 // Maksimal 5 MB
    }
});

const handleUploadPengajuan = (req, res, next) => {
    upload.single('foto_kondisi')(req, res, (err) => {
        if (!err) return next();

        let pesanError = 'Gagal mengunggah gambar.';
        if (err.code === 'LIMIT_FILE_SIZE') {
            pesanError = 'Ukuran gambar maksimal 5 MB.';
        } else if (err.message === 'FORMAT_INVALID') {
            pesanError = 'Format gambar harus JPG, JPEG, PNG, WEBP, atau GIF.';
        }
        return res.redirect('/siswa/dashboard?tab=form&error=' + encodeURIComponent(pesanError));
    });
};

router.get('/', (req, res) => {
    if (req.isAuthenticated()) {
        return req.user.role === 'petugas' ? res.redirect('/petugas/dashboard') : res.redirect('/siswa/dashboard');
    }
    res.redirect('/login');
});

router.get('/login', (req, res) => {
    res.render('loginDashboard', {
        mode: 'login',
        error: req.query.error || null,
        success: req.query.success || null
    });
});

router.get('/register', (req, res) => {
    res.render('loginDashboard', {
        mode: 'register',
        error: req.query.error || null,
        success: req.query.success || null
    });
});

router.post('/register', async (req, res, next) => {
    try {
        const { username, password, nama_lengkap, kelas } = req.body;
        const cleanUsername = (username || '').trim();
        const cleanNama = (nama_lengkap || '').trim();
        const cleanKelas = (kelas || '').trim();

        if (!cleanUsername || !password || !cleanNama || !cleanKelas) {
            return res.redirect('/register?error=' + encodeURIComponent('Nama lengkap, kelas, username, dan password wajib diisi'));
        }

        if (password.length < 6) {
            return res.redirect('/register?error=' + encodeURIComponent('Password minimal 6 karakter'));
        }

        const [existing] = await db.query('SELECT id FROM users WHERE username = ?', [cleanUsername]);
        if (existing.length > 0) {
            return res.redirect('/register?error=' + encodeURIComponent('Username sudah digunakan, pilih username lain'));
        }

        const role = 'siswa';
        const statusAkun = 'aktif';
        const hashedPassword = await bcrypt.hash(password, 10);

        const [result] = await db.query(
            'INSERT INTO users (username, password, nama_lengkap, kelas, role, status_akun) VALUES (?, ?, ?, ?, ?, ?)',
            [cleanUsername, hashedPassword, cleanNama, cleanKelas, role, statusAkun]
        );

        const newUser = {
            id: result.insertId,
            username: cleanUsername,
            nama_lengkap: cleanNama,
            kelas: cleanKelas,
            role,
            status_akun: statusAkun
        };

        return req.login(newUser, async (loginErr) => {
            if (loginErr) {
                console.error('Error req.login setelah register:', loginErr);
                return next(loginErr);
            }

            try {
                await catatAudit(newUser.id, 'login', `Registrasi & masuk otomatis (${newUser.role})`);
            } catch (auditErr) {
                console.error('Error catatAudit setelah register:', auditErr);
            }

            return res.redirect(newUser.role === 'petugas' ? '/petugas/dashboard' : '/siswa/dashboard');
        });
    } catch (err) {
        console.error('Error saat registrasi:', err);
        const msg = err.code === 'ECONNREFUSED' || err.name === 'AggregateError'
            ? 'Koneksi database MySQL gagal (pastikan MySQL sudah menyala)'
            : 'Gagal melakukan registrasi akun';
        return res.redirect('/register?error=' + encodeURIComponent(msg));
    }
});

router.post('/login', (req, res, next) => {
    passport.authenticate('local', async (err, user, info) => {
        if (err) return next(err);
        if (!user) {
            return res.redirect('/login?error=' + encodeURIComponent(info.message));
        }
        req.logIn(user, async (err) => {
            if (err) return next(err);
            await db.query('UPDATE users SET last_login = NOW() WHERE id = ?', [user.id]);
            await catatAudit(user.id, 'login', `Login berhasil (${user.role})`);
            return user.role === 'petugas' ? res.redirect('/petugas/dashboard') : res.redirect('/siswa/dashboard');
        });
    })(req, res, next);
});

router.get('/logout', isAuthenticated, async (req, res, next) => {
    const userId = req.user.id;
    await catatAudit(userId, 'logout', 'Logout dari sistem');
    req.logout((err) => {
        if (err) return next(err);
        res.redirect('/login');
    });
});

// ================= SISWA =================
router.get('/siswa/dashboard', isSiswa, async (req, res) => {
    try {
        const requestedTab = req.query.tab;
        const tab = ALLOWED_SISWA_TABS.includes(requestedTab) ? requestedTab : 'ringkasan';
        const success = req.query.success || null;
        const error = req.query.error || null;

        const [riwayat] = await db.query(
            `SELECT *
             FROM pengajuan
             WHERE user_id = ?
             ORDER BY created_at DESC`,
            [req.user.id]
        );

        const terbaru = riwayat.length > 0 ? riwayat[0] : null;
        const total = riwayat.length;

        return res.render('dashboardSiswa', {
            user: req.user,
            tab,
            terbaru,
            total,
            riwayat,
            success,
            error
        });
    } catch (err) {
        console.error('Error dashboard siswa:', err);
        return res.status(500).send('Terjadi kesalahan pada server.');
    }
});

router.post('/siswa/pengajuan', isSiswa, handleUploadPengajuan, async (req, res) => {
    const uploadedFilePath = req.file ? req.file.path : null;

    try {
        const alamat = (req.body.alamat || '').trim();
        const status_tinggal = (req.body.status_tinggal || '').trim();
        const kondisi_hunian = (req.body.kondisi_hunian || '').trim();
        const kondisi_keluarga = (req.body.kondisi_keluarga || '').trim();
        const kendala = (req.body.kendala || '').trim() || '-';
        const fotoKondisi = req.file ? `/uploads/pengajuan/${req.file.filename}` : null;

        if (!alamat || !status_tinggal || !kondisi_hunian || !kondisi_keluarga) {
            if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
                fs.unlinkSync(uploadedFilePath);
            }
            return res.redirect(
                '/siswa/dashboard?tab=form&error=' + encodeURIComponent('Semua kolom wajib pengajuan harus diisi.')
            );
        }

        const [result] = await db.query(
            `INSERT INTO pengajuan
             (user_id, alamat, status_tinggal, kondisi_hunian, kondisi_keluarga, kendala, foto_kondisi, status_pengajuan)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'Belum Ditinjau')`,
            [req.user.id, alamat, status_tinggal, kondisi_hunian, kondisi_keluarga, kendala, fotoKondisi]
        );

        await catatAudit(
            req.user.id,
            'tambah',
            `Mengirim pengajuan kondisi siswa (ID #${result.insertId})${fotoKondisi ? ' dengan lampiran gambar' : ''}`
        );

        return res.redirect(
            '/siswa/dashboard?tab=status&success=' + encodeURIComponent('Pengajuan berhasil dikirim.')
        );
    } catch (err) {
        if (uploadedFilePath && fs.existsSync(uploadedFilePath)) {
            fs.unlinkSync(uploadedFilePath);
        }
        console.error('Error kirim pengajuan siswa:', err);
        return res.redirect(
            '/siswa/dashboard?tab=form&error=' + encodeURIComponent('Gagal mengirim pengajuan.')
        );
    }
});

// ================= PETUGAS =================
router.get('/petugas/dashboard', isPetugas, async (req, res) => {
    const {
        tab = 'pengajuan',
        search = '',
        status = '',
        detailId = '',
        pengajuanPage = '1',
        userSearch = '',
        roleFilter = '',
        page = '1',
        auditSearch = '',
        auditAction = '',
        auditPage = '1',
        success = '',
        error = ''
    } = req.query;

    const [rows] = await db.query(
        'SELECT status_pengajuan, COUNT(*) as jumlah FROM pengajuan GROUP BY status_pengajuan'
    );
    const counts = {
        'Belum Ditinjau': 0,
        'Perlu Komunikasi': 0,
        'Dirujuk BK': 0,
        'Dalam Pendampingan': 0,
        'Selesai': 0
    };
    rows.forEach(r => { counts[r.status_pengajuan] = r.jumlah; });

    let sql = `SELECT p.*, u.nama_lengkap, u.username, u.kelas
               FROM pengajuan p JOIN users u ON p.user_id = u.id WHERE 1=1`;
    const params = [];

    if (search) {
        sql += ` AND (u.nama_lengkap LIKE ? OR u.username LIKE ? OR u.kelas LIKE ?)`;
        params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (status) {
        sql += ` AND p.status_pengajuan = ?`;
        params.push(status);
    }
    sql += ` ORDER BY p.created_at DESC`;
    const [allDaftar] = await db.query(sql, params);

    const requestedPengajuanPage = parseInt(pengajuanPage, 10) || 1;
    const pengajuanTotal = allDaftar.length;
    const pengajuanTotalPages = Math.max(1, Math.ceil(pengajuanTotal / ITEMS_PER_PAGE));
    const currentPengajuanPage = Math.min(Math.max(1, requestedPengajuanPage), pengajuanTotalPages);
    const pengajuanStartIndex = (currentPengajuanPage - 1) * ITEMS_PER_PAGE;
    const daftar = allDaftar.slice(pengajuanStartIndex, pengajuanStartIndex + ITEMS_PER_PAGE);

    let detail = null;
    if (detailId) {
        const [dRows] = await db.query(
            `SELECT p.*, u.nama_lengkap, u.username, u.kelas
             FROM pengajuan p JOIN users u ON p.user_id = u.id WHERE p.id = ?`,
            [detailId]
        );
        detail = dRows[0] || null;
    }

    let userSql = 'SELECT id, username, nama_lengkap, kelas, role, status_akun, last_login, created_at FROM users WHERE 1=1';
    const userParams = [];
    if (userSearch) {
        userSql += ' AND (nama_lengkap LIKE ? OR username LIKE ? OR kelas LIKE ?)';
        userParams.push(`%${userSearch}%`, `%${userSearch}%`, `%${userSearch}%`);
    }
    if (roleFilter) {
        userSql += ' AND role = ?';
        userParams.push(roleFilter);
    }
    userSql += ' ORDER BY COALESCE(last_login, created_at) DESC';
    const [allUsersList] = await db.query(userSql, userParams);

    const requestedPage = parseInt(page, 10) || 1;
    const totalUsers = allUsersList.length;
    const totalPages = Math.max(1, Math.ceil(totalUsers / ITEMS_PER_PAGE));
    const currentPage = Math.min(Math.max(1, requestedPage), totalPages);
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    const usersList = allUsersList.slice(startIndex, startIndex + ITEMS_PER_PAGE);

    const [recentLogins] = await db.query(
        `SELECT a.id, a.aksi, a.keterangan, a.waktu, u.username, u.nama_lengkap, u.role, u.status_akun
         FROM audit_logs a
         JOIN users u ON a.user_id = u.id
         WHERE a.aksi = 'login'
         ORDER BY a.waktu DESC
         LIMIT 8`
    );

    let auditSql = `
        SELECT a.id, a.user_id, a.aksi, a.keterangan, a.waktu,
               u.username, u.nama_lengkap, u.role
        FROM audit_logs a
        LEFT JOIN users u ON a.user_id = u.id
        WHERE 1=1
    `;
    const auditParams = [];
    if (auditSearch) {
        auditSql += ` AND (u.nama_lengkap LIKE ? OR u.username LIKE ? OR a.keterangan LIKE ?)`;
        auditParams.push(`%${auditSearch}%`, `%${auditSearch}%`, `%${auditSearch}%`);
    }
    if (auditAction) {
        auditSql += ` AND a.aksi = ?`;
        auditParams.push(auditAction);
    }
    auditSql += ` ORDER BY a.waktu DESC LIMIT 100`;
    const [allAuditLogs] = await db.query(auditSql, auditParams);

    const requestedAuditPage = parseInt(auditPage, 10) || 1;
    const auditTotal = allAuditLogs.length;
    const auditTotalPages = Math.max(1, Math.ceil(auditTotal / ITEMS_PER_PAGE));
    const currentAuditPage = Math.min(Math.max(1, requestedAuditPage), auditTotalPages);
    const auditStartIndex = (currentAuditPage - 1) * ITEMS_PER_PAGE;
    const auditLogs = allAuditLogs.slice(auditStartIndex, auditStartIndex + ITEMS_PER_PAGE);

    res.render('dashboardPetugas', {
        user: req.user,
        tab,
        counts,
        daftar,
        pengajuanPage: currentPengajuanPage,
        pengajuanTotalPages,
        pengajuanTotal,
        detail,
        search,
        status,
        usersList,
        currentPage,
        totalPages,
        totalUsers,
        recentLogins,
        userSearch,
        roleFilter,
        auditLogs,
        auditPage: currentAuditPage,
        auditTotalPages,
        auditTotal,
        auditSearch,
        auditAction,
        success,
        error
    });
});

router.post('/petugas/akun/tambah', isPetugas, async (req, res) => {
    try {
        const { nama_lengkap, username, password, role, kelas, status_akun } = req.body;
        const cleanNama = (nama_lengkap || '').trim();
        const cleanUsername = (username || '').trim();
        const cleanKelas = (kelas || '').trim();
        const userRole = role === 'petugas' ? 'petugas' : 'siswa';
        const akunStatus = status_akun === 'nonaktif' ? 'nonaktif' : 'aktif';

        if (!cleanNama || !cleanUsername || !password) {
            return res.redirect('/petugas/dashboard?tab=buat-akun&error=' + encodeURIComponent('Nama lengkap, username, dan password wajib diisi'));
        }
        if (password.length < 6) {
            return res.redirect('/petugas/dashboard?tab=buat-akun&error=' + encodeURIComponent('Password minimal 6 karakter'));
        }
        if (userRole === 'siswa' && !cleanKelas) {
            return res.redirect('/petugas/dashboard?tab=buat-akun&error=' + encodeURIComponent('Kelas wajib diisi jika role adalah Siswa'));
        }

        const [existing] = await db.query('SELECT id FROM users WHERE username = ?', [cleanUsername]);
        if (existing.length > 0) {
            return res.redirect('/petugas/dashboard?tab=buat-akun&error=' + encodeURIComponent('Username sudah terdaftar'));
        }

        const hashed = await bcrypt.hash(password, 10);
        await db.query(
            'INSERT INTO users (username, password, nama_lengkap, kelas, role, status_akun) VALUES (?, ?, ?, ?, ?, ?)',
            [cleanUsername, hashed, cleanNama, userRole === 'siswa' ? cleanKelas : null, userRole, akunStatus]
        );
        await catatAudit(req.user.id, 'buat_akun', `Membuat akun baru: ${cleanUsername} (${userRole})`);

        return res.redirect('/petugas/dashboard?tab=akun&success=' + encodeURIComponent(`Akun ${cleanUsername} berhasil dibuat`));
    } catch (err) {
        console.error('Error buat akun oleh petugas:', err);
        return res.redirect('/petugas/dashboard?tab=buat-akun&error=' + encodeURIComponent('Terjadi kesalahan saat membuat akun'));
    }
});

router.post('/petugas/akun/:id/status', isPetugas, async (req, res) => {
    const targetId = parseInt(req.params.id, 10);
    if (targetId === req.user.id) {
        return res.redirect('/petugas/dashboard?tab=akun&error=' + encodeURIComponent('Tidak dapat menonaktifkan akun sendiri yang sedang dipakai'));
    }
    const newStatus = req.body.status_akun === 'nonaktif' ? 'nonaktif' : 'aktif';
    await db.query('UPDATE users SET status_akun = ? WHERE id = ?', [newStatus, targetId]);
    await catatAudit(req.user.id, 'ubah_akun', `Mengubah status akun user ID #${targetId} menjadi ${newStatus}`);
    return res.redirect('/petugas/dashboard?tab=akun&success=' + encodeURIComponent('Status akun berhasil diperbarui'));
});

router.post('/petugas/pengajuan/:id', isPetugas, async (req, res) => {
    const { status_pengajuan, pesan_siswa, catatan_internal } = req.body;
    await db.query(
        'UPDATE pengajuan SET status_pengajuan = ?, pesan_siswa = ?, catatan_internal = ? WHERE id = ?',
        [status_pengajuan, pesan_siswa, catatan_internal, req.params.id]
    );
    await catatAudit(req.user.id, 'ubah', `Mengubah status pengajuan ID #${req.params.id} menjadi ${status_pengajuan}`);
    res.redirect(`/petugas/dashboard?tab=pengajuan&detailId=${req.params.id}`);
});

router.get('/petugas/export', isPetugas, async (req, res) => {
    await catatAudit(req.user.id, 'ekspor', 'Mengekspor laporan pengajuan');
    const [daftar] = await db.query(
        `SELECT p.*, u.nama_lengkap, u.kelas FROM pengajuan p JOIN users u ON p.user_id = u.id ORDER BY p.created_at DESC`
    );
    let html = `<html><head><title>Laporan Kondisi Siswa</title>
    <style>body{font-family:sans-serif;padding:20px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #93c5fd;padding:8px;text-align:left}th{background:#eff6ff;color:#1e3a8a}</style>
    </head><body onload="window.print()"><h2>Laporan Pendataan Kondisi Siswa</h2>
    <table><tr><th>No</th><th>Nama</th><th>Kelas</th><th>Alamat</th><th>Status Tinggal</th><th>Hunian</th><th>Status</th></tr>`;
    daftar.forEach((d, i) => {
        html += `<tr><td>${i + 1}</td><td>${d.nama_lengkap}</td><td>${d.kelas}</td><td>${d.alamat}</td><td>${d.status_tinggal}</td><td>${d.kondisi_hunian}</td><td>${d.status_pengajuan}</td></tr>`;
    });
    html += `</table></body></html>`;
    res.send(html);
});

module.exports = router;