require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const sharp = require('sharp');
const Database = require('better-sqlite3');
const fs = require('fs');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 4000;
const JWT_SECRET = process.env.JWT_SECRET || 'change_this_secret';

// require a non-default JWT secret in production
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'change_this_secret')) {
  console.error('\nERROR: JWT_SECRET is not set or is insecure.\nSet a strong JWT_SECRET environment variable before starting in production.\n');
  process.exit(1);
}

const dbFile = path.join(__dirname, 'data.db');
const db = new Database(dbFile);
// Ensure `is_admin_created` column exists on startup (migration tolerant)
try{
  const cols = db.prepare("PRAGMA table_info('services')").all();
  if(!cols.some(c=>c.name==='is_admin_created')){
    try{ db.prepare("ALTER TABLE services ADD COLUMN is_admin_created INTEGER DEFAULT 0").run(); console.log('Migration: added services.is_admin_created'); }catch(e){ console.warn('Could not add is_admin_created column (table may not exist yet)'); }
    // mark rows with slug as admin-created (if slug present)
    try{ db.prepare("UPDATE services SET is_admin_created = 1 WHERE slug IS NOT NULL AND slug != ''").run(); }catch(e){}
  }
}catch(e){ console.warn('Migration check failed', e); }

try{
  const pcols = db.prepare("PRAGMA table_info('service_photos')").all();
  if(!pcols.some(c=>c.name==='is_primary')){
    try{ db.prepare("ALTER TABLE service_photos ADD COLUMN is_primary INTEGER DEFAULT 0").run(); console.log('Migration: added service_photos.is_primary'); }catch(e){ console.warn('Could not add is_primary column to service_photos'); }
  }
}catch(e){ console.warn('Migration check for service_photos failed', e); }
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/myapp';
let MongoUser = null;
mongoose.connect(MONGO_URI)
  .then(()=>{
    const userSchema = new mongoose.Schema({ username: String, password: String, role: { type: String, default: 'admin' }, createdAt: Date }, { collection: 'users' });
    MongoUser = mongoose.model('MongoUser', userSchema);
    console.log('Connected to MongoDB at', MONGO_URI);
  })
  .catch(err=>{
    console.warn('MongoDB connection not available:', err.message);
  });

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer-when-downgrade');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=()');
  if (process.env.NODE_ENV === 'production') res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  next();
});

const corsOptions = process.env.CORS_ORIGIN ? { origin: process.env.CORS_ORIGIN.split(',').map(s=>s.trim()), credentials: true } : { origin: true, credentials: true };
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(compression());

const apiLimiter = rateLimit({ windowMs: 60 * 1000, max: 120, standardHeaders: true, legacyHeaders: false });
app.use('/api/', apiLimiter);

// Log all API requests for debugging
app.use('/api', (req, res, next) => {
  try{
    console.log(`API ${req.method} ${req.path} from ${req.ip} headers: ${JSON.stringify(req.headers && { 'content-type': req.headers['content-type'] } )}`);
  }catch(e){}
  next();
});

const uploadDir = path.join(__dirname, 'uploads');
fs.mkdirSync(uploadDir, { recursive: true });
app.use('/uploads', express.static(uploadDir));

// Debug: log incoming upload attempts and check upload dir writable
app.use('/api/upload', (req, res, next) => {
  if (req.method === 'POST') {
    try{
      const ct = req.headers['content-type'] || '<no-content-type>'; console.log('DEBUG: incoming /api/upload POST, content-type=', String(ct).slice(0,200));
      try{ require('fs').accessSync(uploadDir, require('fs').constants.W_OK); console.log('DEBUG: uploads dir writable:', uploadDir); }catch(e){ console.warn('DEBUG: uploads dir NOT writable:', e && e.message ? e.message : e); }
    }catch(e){ console.warn('DEBUG: upload debug failed', e && e.message ? e.message : e); }
  }
  next();
});

const publicDirCandidate = path.join(__dirname, '..', 'frontend');
const backendPublic = path.join(__dirname, 'public');
let publicDir = publicDirCandidate;
if (!fs.existsSync(publicDir)) {
  if (fs.existsSync(backendPublic)) {
    publicDir = backendPublic;
    console.warn('Using backend/public as static frontend at', backendPublic);
  } else {
    console.warn('Warning: frontend directory not found at', publicDirCandidate, 'and no backend/public fallback found. Static files will not be served.');
    publicDir = null;
  }
}

app.get('/admin', (req, res) => {
  const token = getTokenFromReq(req);
  if (!token) return res.sendFile(path.join(__dirname, 'admin-login.html'));
  try { jwt.verify(token, JWT_SECRET); if (publicDir) return res.sendFile(path.join(publicDir, 'admin.html')); return res.status(404).send('Admin UI not available'); } catch (e) { return res.sendFile(path.join(__dirname, 'admin-login.html')); }
});

if (publicDir) app.use('/', express.static(publicDir));
app.use((req, res, next) => {
  if (req.path.startsWith('/uploads/') || req.path.match(/\.(js|css|png|jpg|jpeg|webp|svg)$/i)) {
    res.setHeader('Cache-Control', 'public, max-age=86400'); // 1 day
  }
  next();
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const base = path.basename(file.originalname);
    const safe = base.replace(/[^a-zA-Z0-9-_\.]/g, '_');
    cb(null, Date.now() + '-' + safe);
  }
});

function fileFilter (req, file, cb) {
  const allowed = ['image/jpeg','image/png','image/webp','image/gif','image/svg+xml'];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new Error('Unsupported file type'));
}

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 } // 5MB limit
});

function getTokenFromReq(req){
  const auth = req.headers.authorization;
  if(auth){ const parts = auth.split(' '); if(parts.length===2) return parts[1]; }
  const cookie = req.headers.cookie;
  if(cookie){ const m = cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('token=')); if(m) return m.split('=')[1]; }
  return null;
}

function protect(req, res, next){
  const token = getTokenFromReq(req);
  if(!token) return res.status(401).json({error:'Missing token'});
  try{ const data = jwt.verify(token, JWT_SECRET); req.user = data; next(); }catch(e){ return res.status(401).json({error:'Invalid token'}); }
}

app.post('/api/auth/login', async (req,res)=>{
  const {username, password} = req.body;
  if(!username || !password) return res.status(400).json({error:'Missing credentials'});
  try{
    if(MongoUser){
      const user = await MongoUser.findOne({ username }).lean();
      if(!user) return res.status(401).json({error:'Invalid credentials'});
      const ok = bcrypt.compareSync(password, user.password);
      if(!ok) return res.status(401).json({error:'Invalid credentials'});
      const token = jwt.sign({id:user._id, username:user.username, role:user.role||'admin'}, JWT_SECRET, {expiresIn:'12h'});
      res.cookie('token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
      return res.json({ok:true});
    }

    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
    if(!row) return res.status(401).json({error:'Invalid credentials'});
    const ok = bcrypt.compareSync(password, row.password);
    if(!ok) return res.status(401).json({error:'Invalid credentials'});
    const token = jwt.sign({id:row.id, username:row.username, role:row.role}, JWT_SECRET, {expiresIn:'12h'});
    res.cookie('token', token, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production' });
    return res.json({ok:true});
  }catch(e){
    console.error('Login error', e);
    return res.status(500).json({error:'Server error'});
  }
});

app.post('/api/auth/logout', (req,res)=>{
  res.clearCookie('token'); res.json({ok:true});
});

app.get('/api/services', (req,res)=>{
  try{
    const cols = db.prepare("PRAGMA table_info('services')").all();
    const hasAdminFlag = cols.some(c => c.name === 'is_admin_created');
    const sql = hasAdminFlag ? 'SELECT * FROM services WHERE is_admin_created = 1 ORDER BY id' : 'SELECT * FROM services ORDER BY id';
    const rows = db.prepare(sql).all();
    const photoStmt = db.prepare('SELECT * FROM service_photos WHERE service_id = ?');
    const out = rows.map(r => ({ ...r, photos: photoStmt.all(r.id) }));
    res.json(out);
  }catch(e){
    console.error('Error fetching services', e);
    res.status(500).json({error:'Server error'});
  }
});
app.post('/api/services', protect, (req,res)=>{
  const {title, description, price, photos, slug} = req.body; if(!title) return res.status(400).json({error:'Missing title'});
  let info;
  try{
    const cols = db.prepare("PRAGMA table_info('services')").all();
    const hasSlug = cols.some(c => c.name === 'slug');
    const hasAdminFlag = cols.some(c => c.name === 'is_admin_created');
    if(hasAdminFlag){
      if (hasSlug && typeof slug === 'string' && slug.trim()) info = db.prepare('INSERT INTO services (title, description, price, slug, is_admin_created) VALUES (?,?,?,?,1)').run(title, description||'', price||0, slug.trim());
      else info = db.prepare('INSERT INTO services (title, description, price, is_admin_created) VALUES (?,?,?,1)').run(title, description||'', price||0);
    }else{
      if (typeof slug === 'string' && slug.trim()) info = db.prepare('INSERT INTO services (title, description, price, slug) VALUES (?,?,?,?)').run(title, description||'', price||0, slug.trim());
      else info = db.prepare('INSERT INTO services (title, description, price) VALUES (?,?,?)').run(title, description||'', price||0);
    }
  }catch(e){
    info = db.prepare('INSERT INTO services (title, description, price) VALUES (?,?,?)').run(title, description||'', price||0);
  }
  const id = info.lastInsertRowid;
  if (Array.isArray(photos) && photos.length){
    const pStmt = db.prepare('INSERT INTO service_photos (service_id, path, caption) VALUES (?,?,?)');
    photos.forEach(p => { if(p && p.path) pStmt.run(id, p.path, p.caption||''); });
  }
  res.json({id});
});

app.post('/api/services/:id/photos', protect, (req,res)=>{
  const sid = req.params.id; const {path, caption} = req.body; if(!path) return res.status(400).json({error:'Missing path'});
  const stmt = db.prepare('INSERT INTO service_photos (service_id, path, caption) VALUES (?,?,?)');
  const info = stmt.run(sid, path, caption||'');
  res.json({id: info.lastInsertRowid});
});

app.put('/api/services/:serviceId/photos/:photoId/primary', protect, (req,res)=>{
  const { serviceId, photoId } = req.params;
  try{
    const unset = db.prepare('UPDATE service_photos SET is_primary = 0 WHERE service_id = ?');
    unset.run(serviceId);
    const setp = db.prepare('UPDATE service_photos SET is_primary = 1 WHERE id = ? AND service_id = ?');
    const info = setp.run(photoId, serviceId);
    if(info.changes === 0) return res.status(404).json({error:'Photo not found'});
    return res.json({ok:true});
  }catch(e){ console.error(e); return res.status(500).json({error:'Server error'}); }
});

app.delete('/api/services/:serviceId/photos/:photoId', protect, (req,res)=>{
  const { serviceId, photoId } = req.params;
  try{
    const row = db.prepare('SELECT * FROM service_photos WHERE id = ? AND service_id = ?').get(photoId, serviceId);
    if(!row) return res.status(404).json({error:'Photo not found'});
    try{ fs.unlinkSync(path.join(__dirname, row.path.replace('/uploads/','uploads/'))); }catch(e){}
    db.prepare('DELETE FROM service_photos WHERE id = ?').run(photoId);
    return res.json({ok:true});
  }catch(e){ console.error(e); return res.status(500).json({error:'Server error'}); }
});
app.put('/api/services/:id', protect, (req,res)=>{
  const id = req.params.id; const {title, description, price} = req.body; db.prepare('UPDATE services SET title=?,description=?,price=? WHERE id=?').run(title, description, price, id); res.json({ok:true});
});
app.delete('/api/services/:id', protect, (req,res)=>{ db.prepare('DELETE FROM services WHERE id=?').run(req.params.id); res.json({ok:true}); });

app.put('/api/services/:id/visibility', protect, (req,res)=>{
  const id = req.params.id; const {visible} = req.body;
  const v = visible ? 1 : 0;
  try{ db.prepare('UPDATE services SET is_admin_created = ? WHERE id = ?').run(v, id); return res.json({ok:true}); }catch(e){ return res.status(500).json({error:'Server error'}); }
});

app.post('/api/services/mark', protect, (req,res)=>{
  const ids = Array.isArray(req.body.ids) ? req.body.ids.map(x=>Number(x)).filter(Boolean) : [];
  const value = req.body.value ? 1 : 0;
  if(!ids.length) return res.status(400).json({error:'Missing ids'});
  try{
    const stmt = db.prepare('UPDATE services SET is_admin_created = ? WHERE id = ?');
    const tr = db.transaction((list)=>{ for(const id of list) stmt.run(value, id); });
    tr(ids);
    return res.json({ok:true});
  }catch(e){ console.error(e); return res.status(500).json({error:'Server error'}); }
});

app.get('/api/admin/services', protect, (req,res)=>{
  try{
    const rows = db.prepare('SELECT * FROM services ORDER BY id').all();
    const photoStmt = db.prepare('SELECT * FROM service_photos WHERE service_id = ?');
    const out = rows.map(r => ({ ...r, photos: photoStmt.all(r.id) }));
    res.json(out);
  }catch(e){ console.error('Error fetching admin services', e); res.status(500).json({error:'Server error'}); }
});

app.get('/api/projects', (req,res)=>{
  const projs = db.prepare('SELECT * FROM projects ORDER BY date DESC').all();
  const photosStmt = db.prepare('SELECT * FROM photos WHERE project_id = ?');
  const out = projs.map(p=>({ ...p, photos: photosStmt.all(p.id) }));
  res.json(out);
});
app.post('/api/projects', protect, (req,res)=>{
  const {title, service_id, description, date, photos} = req.body; if(!title) return res.status(400).json({error:'Missing title'});
  const info = db.prepare('INSERT INTO projects (title, service_id, description, date, created_at) VALUES (?,?,?,?,?)').run(title, service_id||null, description||'', date||null, new Date().toISOString());
  const id = info.lastInsertRowid;
  if(Array.isArray(photos)){
    const stmt = db.prepare('INSERT INTO photos (project_id, path, caption) VALUES (?,?,?)');
    photos.forEach(p=> stmt.run(id, p.path, p.caption||''));
  }
  res.json({id});
});
app.delete('/api/projects/:id', protect, (req,res)=>{ db.prepare('DELETE FROM projects WHERE id=?').run(req.params.id); db.prepare('DELETE FROM photos WHERE project_id=?').run(req.params.id); res.json({ok:true}); });

app.post('/api/upload', protect, upload.single('file'), async (req,res)=>{
  if(!req.file) return res.status(400).json({error:'No file'});
  try{
    const mimetype = req.file.mimetype || '';
    const filePath = req.file.path;
    console.log('Upload file saved:', req.file && req.file.filename);
    try{ console.log('Upload file info:', { originalname: req.file.originalname, mimetype: req.file.mimetype, size: req.file.size, path: req.file.path }); }catch(e){ console.warn('Could not log file info', e); }
    if(!/svg|gif/i.test(mimetype)){
      if(process.env.SKIP_SHARP==='1'){
        console.log('SKIP_SHARP=1 -> skipping sharp processing for', req.file.filename);
      } else {
        try{
          const buf = await sharp(filePath).rotate().resize({ width: 1600, withoutEnlargement: true }).toBuffer();
          require('fs').writeFileSync(filePath, buf);
        }catch(sharpErr){
          console.error('Sharp processing error for', filePath, sharpErr && sharpErr.message ? sharpErr.message : sharpErr);
          return res.status(500).json({error:'Image processing failed', detail: (sharpErr && sharpErr.message) || 'processing error'});
        }
      }
    }
    const rel = '/uploads/' + req.file.filename;
    return res.json({path: rel});
  }catch(err){
    console.error('Upload handler error', err && err.stack ? err.stack : err);
    return res.status(500).json({error:'Upload failed', detail: (err && err.message) || 'server error'});
  }
});

// Temporary debug upload (no auth) to test multer/filesystem separately
app.post('/api/debug-upload', upload.single('file'), async (req,res)=>{
  try{
    if(!req.file) return res.status(400).json({error:'No file'});
    const rel = '/uploads/' + req.file.filename;
    console.log('DEBUG: debug-upload saved:', req.file.filename);
    return res.json({ok:true, filename: req.file.filename, size: req.file.size, path: rel});
  }catch(e){ console.error('DEBUG: debug-upload error', e && e.stack ? e.stack : e); return res.status(500).json({error:'debug upload failed', detail: e && e.message}); }
});


app.use((err, req, res, next) => {
  if (err && err.name === 'MulterError') return res.status(400).json({ error: err.message });
  if (err) {
    console.error('Unhandled error:', err && err.stack ? err.stack : err);
    return res.status(500).json({ error: 'Server error' });
  }
  next();
});

app.get('/api/photos/:projectId', (req,res)=>{
  const photos = db.prepare('SELECT * FROM photos WHERE project_id = ?').all(req.params.projectId);
  res.json(photos);
});

app.get('/api/bookings', (req,res)=>{ const rows = db.prepare('SELECT * FROM bookings ORDER BY date DESC').all(); res.json(rows); });
app.post('/api/bookings', (req,res)=>{
  const {date,name,email,message,service} = req.body;
  if(!date || !name || !email) return res.status(400).json({error:'Missing date/name/email'});
  if(typeof name !== 'string' || typeof email !== 'string') return res.status(400).json({error:'Invalid input'});
  const info = db.prepare('INSERT INTO bookings (date,name,email,message,service,created_at) VALUES (?,?,?,?,?,?)').run(
    date, name, email, message||'', service||'', new Date().toISOString()
  );
  res.json({id:info.lastInsertRowid});
});
app.delete('/api/bookings/:id', protect, (req,res)=>{ db.prepare('DELETE FROM bookings WHERE id = ?').run(req.params.id); res.json({ok:true}); });


app.get('/api/users', protect, async (req,res)=>{
  try{
    if(MongoUser){
      const users = await MongoUser.find({}, { username:1, role:1, createdAt:1 }).lean();
      return res.json(users.map(u=>({ id: u._id, username: u.username, role: u.role, created_at: u.createdAt })));
    }
    const rows = db.prepare('SELECT id,username,role,created_at FROM users').all(); res.json(rows);
  }catch(e){ res.status(500).json({error:'Server error'}); }
});

// server
app.listen(PORT, ()=> console.log('Backend listening on port', PORT));

process.on('uncaughtException', (err) => { console.error('Uncaught Exception:', err && err.stack ? err.stack : err); });
process.on('unhandledRejection', (reason) => { console.error('Unhandled Rejection:', reason); });


app.use((req, res, next) => {
  const p = req.path || '';
  if (req.method !== 'GET') return next();
  if (p.startsWith('/api') || p.startsWith('/uploads') || p.startsWith('/admin')) return next();
  res.sendFile(path.join(publicDir, 'index.html'));
});
