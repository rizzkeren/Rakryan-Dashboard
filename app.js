const express = require('express');
const session = require('express-session');
const passport = require('passport');
const path = require('path');
const bcrypt = require('bcrypt');
const db = require('./databaseConfig/dbConfig');

const app = express();

require('./passportConfig/config')(passport);

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'Views'));

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

app.use(session({
    secret: 'rahasia_pendataan_siswa_2025',
    resave: false,
    saveUninitialized: false
}));

app.use(passport.initialize());
app.use(passport.session());

async function ensureSchemaAndSeed() {
    try {
        const [cols] = await db.query("SHOW COLUMNS FROM users");
        const colNames = cols.map(c => c.Field);
        if (!colNames.includes('status_akun')) {
            await db.query("ALTER TABLE users ADD COLUMN status_akun ENUM('aktif', 'nonaktif') DEFAULT 'aktif'");
        }
        if (!colNames.includes('last_login')) {
            await db.query("ALTER TABLE users ADD COLUMN last_login DATETIME DEFAULT NULL");
        }
        if (!colNames.includes('created_at')) {
            await db.query("ALTER TABLE users ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP");
        }

        const [rows] = await db.query('SELECT COUNT(*) as total FROM users');
        if (rows[0].total === 0) {
            const passSiswa = await bcrypt.hash('siswa123', 10);
            const passPetugas = await bcrypt.hash('petuhas123', 10);
            await db.query(
                `INSERT INTO users (username, password, nama_lengkap, kelas, role, status_akun) VALUES 
                ('Siswa01', ?, 'Siswa01', 'XI RPL', 'siswa', 'aktif'),
                ('Siswa02', ?, 'Siswa02', 'XI RPL', 'siswa', 'aktif'),
                ('Siswa03', ?, 'Siswa03', 'XI RPL', 'siswa', 'aktif'),
                ('Siswa04', ?, 'Siswa04', 'XI RPL', 'siswa', 'aktif'),
                ('JamrizzBK', ?, 'JamrizzBK', NULL, 'petugas', 'aktif')`,
                [passSiswa, passSiswa, passSiswa, passSiswa, passPetugas]
            );
            console.log('Akun default berhasil dibuat: Siswa01 (pass: siswa123) & JamrizzBK (pass: petugas123)');
        }
    } catch (err) {
        console.log('Pastikan database sudah dibuat:', err.message);
    }
}
ensureSchemaAndSeed();

const routes = require('./Routes/route');
app.use('/', routes);

const PORT = 3000;
app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
});