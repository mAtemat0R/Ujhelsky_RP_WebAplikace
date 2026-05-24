const bcrypt = require('bcryptjs');
const path = require('path');
const Database = require('better-sqlite3');

const db = new Database(path.join(__dirname,'data.db'));

function createTables(){
  db.prepare(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    role TEXT,
    created_at TEXT
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    description TEXT,
    price REAL
  )`).run();

  // migrace-slug
  try{
    const info = db.prepare("PRAGMA table_info(services)").all();
    const hasSlug = info.some(i=>i.name==='slug');
    if(!hasSlug) db.prepare('ALTER TABLE services ADD COLUMN slug TEXT').run();
  }catch(e){ /* ignorovat */ }

  db.prepare(`CREATE TABLE IF NOT EXISTS service_photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    service_id INTEGER,
    path TEXT,
    caption TEXT
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT,
    service_id INTEGER,
    description TEXT,
    date TEXT,
    created_at TEXT
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS photos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER,
    path TEXT,
    caption TEXT
  )`).run();

  db.prepare(`CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT,
    name TEXT,
    email TEXT,
    message TEXT,
    service TEXT,
    created_at TEXT
  )`).run();
}

function seed(){
  const admin = db.prepare('SELECT * FROM users WHERE username = ?').get('admin');
  // admin-seed
  const adminPassword = process.env.ADMIN_PASSWORD;
  if(!admin){
    if (adminPassword) {
      const hash = bcrypt.hashSync(adminPassword, 10);
      db.prepare('INSERT INTO users (username,password,role,created_at) VALUES (?,?,?,?)').run('admin', hash, 'admin', new Date().toISOString());
      console.log('Created default admin user from ADMIN_PASSWORD env var: username=admin');
    } else if (process.env.NODE_ENV !== 'production') {
      const hash = bcrypt.hashSync('admin123', 10);
      db.prepare('INSERT INTO users (username,password,role,created_at) VALUES (?,?,?,?)').run('admin', hash, 'admin', new Date().toISOString());
      console.log('Created default admin user for development: username=admin password=admin123');
    } else {
      console.warn('No admin user found. In production, create an admin with ADMIN_PASSWORD env or run a secure user creation script.');
    }
  } else console.log('Admin user exists.');

  const svcCount = db.prepare('SELECT COUNT(*) as c FROM services').get().c;
  if(!svcCount){
    db.prepare('INSERT INTO services (title,description,price) VALUES (?,?,?)').run('Stěhování','Kompletní stěhovací služby',300);
    db.prepare('INSERT INTO services (title,description,price) VALUES (?,?,?)').run('Malování','Interiérové i exteriérové malování',45);
    db.prepare('INSERT INTO services (title,description,price) VALUES (?,?,?)').run('Údržba zahrad','Sekání, prořezávání, údržba',350);
    console.log('Seeded services');
  }
}

createTables();
seed();
console.log('Database initialized at data.db');
