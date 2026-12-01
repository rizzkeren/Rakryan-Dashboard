const LocalStrategy = require('passport-local').Strategy;
const bcrypt = require('bcrypt');
const db = require('../databaseConfig/dbConfig');

module.exports = function(passport) {
    passport.use(new LocalStrategy(async (username, password, done) => {
        try {
            const [rows] = await db.query('SELECT * FROM users WHERE username = ?', [username]);
            if (!rows || rows.length === 0) {
                return done(null, false, { message: 'Username tidak ditemukan' });
            }

            const user = rows[0];
            if (user.status_akun === 'nonaktif') {
                return done(null, false, { message: 'Akun Anda dinonaktifkan. Hubungi petugas.' });
            }

            const isMatch = await bcrypt.compare(password, user.password);

            if (isMatch) {
                return done(null, user);
            } else {
                return done(null, false, { message: 'Password salah' });
            }
        } catch (err) {
            console.error('Error saat verifikasi login:', err);
            const message = err.code === 'ECONNREFUSED' || err.name === 'AggregateError'
                ? 'Koneksi database MySQL gagal (pastikan MySQL di Laragon/XAMPP sudah menyala)'
                : 'Terjadi kesalahan sistem saat login';
            return done(null, false, { message });
        }
    }));

    passport.serializeUser((user, done) => {
        done(null, user.id);
    });

    passport.deserializeUser(async (id, done) => {
        try {
            const [rows] = await db.query('SELECT * FROM users WHERE id = ?', [id]);
            if (!rows[0] || rows[0].status_akun === 'nonaktif') {
                return done(null, false);
            }
            done(null, rows[0]);
        } catch (err) {
            done(err, null);
        }
    });
};