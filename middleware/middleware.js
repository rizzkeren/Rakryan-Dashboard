const db = require('../databaseConfig/dbConfig');

const catatAudit = async (userId, aksi, keterangan) => {
    try {
        await db.query(
            'INSERT INTO audit_logs (user_id, aksi, keterangan) VALUES (?, ?, ?)',
            [userId, aksi, keterangan]
        );
    } catch (error) {
        console.error('Gagal mencatat audit log:', error);
    }
};

const isAuthenticated = (req, res, next) => {
    if (req.isAuthenticated()) {
        return next();
    }
    res.redirect('/login');
};

const isSiswa = (req, res, next) => {
    if (req.isAuthenticated() && req.user.role === 'siswa') {
        return next();
    }
    res.status(403).send('Akses ditolak: Halaman khusus Siswa');
};

const isPetugas = (req, res, next) => {
    if (req.isAuthenticated() && req.user.role === 'petugas') {
        return next();
    }
    res.status(403).send('Akses ditolak: Halaman khusus Petugas');
};

module.exports = { catatAudit, isAuthenticated, isSiswa, isPetugas };
