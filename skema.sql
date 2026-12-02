CREATE DATABASE IF NOT EXISTS pendataan_kondisi_siswa
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pendataan_kondisi_siswa;

-- 1. Tabel Users
CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username VARCHAR(100) NOT NULL,
  password VARCHAR(255) NOT NULL,
  nama_lengkap VARCHAR(150) NOT NULL,
  kelas VARCHAR(50) NULL,
  role ENUM('siswa', 'petugas') NOT NULL DEFAULT 'siswa',
  status_akun ENUM('aktif', 'nonaktif') NOT NULL DEFAULT 'aktif',
  last_login DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_role_status (role, status_akun),
  KEY idx_users_last_login (last_login)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Tabel Pengajuan Kondisi Siswa
CREATE TABLE IF NOT EXISTS pengajuan (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  alamat TEXT NOT NULL,
  status_tinggal VARCHAR(100) NOT NULL,
  kondisi_hunian VARCHAR(100) NOT NULL,
  kondisi_keluarga VARCHAR(100) NOT NULL,
  kendala TEXT NULL,
  foto_kondisi VARCHAR(255) NULL,
  status_pengajuan ENUM(
    'Belum Ditinjau',
    'Perlu Komunikasi',
    'Dirujuk BK',
    'Dalam Pendampingan',
    'Selesai'
  ) NOT NULL DEFAULT 'Belum Ditinjau',
  pesan_siswa TEXT NULL,
  catatan_internal TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pengajuan_user_id (user_id),
  KEY idx_pengajuan_status (status_pengajuan),
  KEY idx_pengajuan_created_at (created_at),
  CONSTRAINT fk_pengajuan_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE CASCADE
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Tabel Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  aksi VARCHAR(50) NOT NULL,
  keterangan VARCHAR(255) NOT NULL,
  waktu DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_user_id (user_id),
  KEY idx_audit_aksi (aksi),
  KEY idx_audit_waktu (waktu),
  CONSTRAINT fk_audit_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON DELETE SET NULL
    ON UPDATE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

buat draw.io
