const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'warehouse-secret-key-2024-practice';
const DB_PATH = path.join(__dirname, 'warehouse.db');

const db = new DatabaseSync(DB_PATH);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const test = crypto.scryptSync(password, salt, 64).toString('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(test, 'hex'));
  } catch (e) { return false; }
}
function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function signJwt(payload) {
  const h = b64url({ alg: 'HS256', typ: 'JWT' });
  const b = b64url(Object.assign({}, payload, { exp: Math.floor(Date.now() / 1000) + 86400 }));
  const s = crypto.createHmac('sha256', JWT_SECRET).update(h + '.' + b).digest('base64')
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return h + '.' + b + '.' + s;
}
function verifyJwt(token) {
  try {
    const p = token.split('.');
    if (p.length !== 3) return null;
    const expected = crypto.createHmac('sha256', JWT_SECRET).update(p[0] + '.' + p[1]).digest('base64')
      .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (p[2] !== expected) return null;
    const payload = JSON.parse(Buffer.from(p[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (e) { return null; }
}

function initDatabase() {
  db.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'worker',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT UNIQUE NOT NULL,
      description TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact_person TEXT,
      phone TEXT,
      email TEXT,
      address TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT UNIQUE NOT NULL,
      description TEXT,
      category_id INTEGER,
      unit TEXT DEFAULT 'шт',
      min_stock INTEGER DEFAULT 10,
      current_stock INTEGER DEFAULT 0,
      price REAL DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
    );
    CREATE TABLE IF NOT EXISTS stock_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      type TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      reason TEXT,
      supplier_id INTEGER,
      user_id INTEGER NOT NULL,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
      FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  const cnt = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  if (cnt === 0) {
    db.prepare('INSERT INTO users (username, email, password, full_name, role) VALUES (?,?,?,?,?)')
      .run('admin', 'admin@warehouse.local', hashPassword('admin123'), 'Администратор Системы', 'admin');

    const cats = [
      ['Электроника', 'Электронные компоненты и устройства'],
      ['Канцтовары', 'Офисные и канцелярские принадлежности'],
      ['Инструменты', 'Ручной и электроинструмент'],
      ['Расходные материалы', 'Расходники и комплектующие'],
      ['Мебель', 'Офисная и складская мебель']
    ];
    const ic = db.prepare('INSERT INTO categories (name, description) VALUES (?,?)');
    cats.forEach(c => ic.run(c[0], c[1]));

    const sups = [
      ['ТОО "ТехноСнаб"', 'Иванов А.С.', '+7 777 123 4567', 'info@technosnab.kz', 'г. Алматы'],
      ['ИП "ОфисПлюс"', 'Петрова М.К.', '+7 701 987 6543', 'office@plus.kz', 'г. Астана'],
      ['ТОО "ИнструментKZ"', 'Сидоров В.И.', '+7 705 555 1212', 'sales@toolkz.kz', 'г. Шымкент']
    ];
    const is = db.prepare('INSERT INTO suppliers (name, contact_person, phone, email, address) VALUES (?,?,?,?,?)');
    sups.forEach(s => is.run(s[0], s[1], s[2], s[3], s[4]));

    const prods = [
      ['Ноутбук Lenovo ThinkPad', 'NB-LEN-001', 'Бизнес-ноутбук 14 дюймов', 1, 'шт', 5, 12, 450000],
      ['Мышь беспроводная Logitech', 'MS-LOG-002', 'Офисная беспроводная мышь', 1, 'шт', 20, 45, 8500],
      ['Бумага A4 500л', 'PAP-A4-003', 'Офисная бумага белая', 2, 'пач', 50, 120, 2500],
      ['Ручка шариковая синяя', 'PEN-BLU-004', 'Шариковая ручка', 2, 'шт', 100, 350, 150],
      ['Отвертка крестовая PH2', 'TL-SCR-005', 'Отвертка крестовая', 3, 'шт', 10, 25, 1200],
      ['Кабель HDMI 2м', 'CB-HDMI-006', 'Кабель HDMI 2.0', 4, 'шт', 15, 40, 3500],
      ['Стул офисный', 'FUR-CHR-007', 'Офисный стул с колесиками', 5, 'шт', 5, 8, 35000],
      ['Клавиатура механическая', 'KB-MEC-008', 'Механическая клавиатура RGB', 1, 'шт', 8, 15, 28000],
      ['Степлер большой', 'STPL-009', 'Степлер металлический', 2, 'шт', 15, 30, 1800],
      ['Набор бит 32шт', 'TL-BIT-010', 'Набор бит для шуруповерта', 3, 'компл', 10, 18, 4500],
      ['Монитор Samsung 27', 'MN-SAM-011', 'Монитор 27 дюймов Full HD', 1, 'шт', 5, 10, 120000],
      ['Флешка 64GB', 'USB-064-012', 'USB 3.0 флеш-накопитель', 1, 'шт', 30, 80, 4500],
      ['Папка-регистратор', 'PAP-REG-013', 'Папка А4 75мм', 2, 'шт', 40, 90, 800],
      ['Скотч упаковочный', 'TAP-UPK-014', 'Скотч 48мм x 66м', 4, 'шт', 25, 60, 450],
      ['Дрель электрическая', 'TL-DRL-015', 'Дрель 650Вт', 3, 'шт', 3, 6, 28000],
      ['Стол письменный', 'FUR-TBL-016', 'Стол 120x60 см', 5, 'шт', 3, 5, 45000],
      ['Картридж HP 85A', 'CR-HP85-017', 'Картридж для принтера', 4, 'шт', 10, 22, 12000],
      ['Маркер перманентный', 'MRK-BLK-018', 'Чёрный маркер', 2, 'шт', 50, 120, 200],
      ['Удлинитель 5м', 'EL-EXT-019', 'Сетевой удлинитель 5 розеток', 4, 'шт', 10, 25, 3500],
      ['Наушники Logitech', 'HS-LOG-020', 'Офисные наушники с микрофоном', 1, 'шт', 8, 18, 15000]
    ];
    const ip = db.prepare('INSERT INTO products (name, sku, description, category_id, unit, min_stock, current_stock, price) VALUES (?,?,?,?,?,?,?,?)');
    prods.forEach(p => ip.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7]));

    const im = db.prepare('INSERT INTO stock_movements (product_id, type, quantity, reason, supplier_id, user_id, notes) VALUES (?,?,?,?,?,1,?)');
    im.run(1, 'in', 15, 'Поступление от поставщика', 1, 'Первичная поставка');
    im.run(2, 'in', 50, 'Поступление от поставщика', 1, 'Оптовая партия');
    im.run(3, 'in', 150, 'Поступление от поставщика', 2, 'Канцтовары');
    im.run(1, 'out', 3, 'Выдача в отдел IT', null, 'Для новых сотрудников');
    im.run(4, 'out', 50, 'Выдача в администрацию', null, 'Ежемесячная выдача');

    console.log('SQL DB seeded. Login: admin / admin123');
  } else {
    const admin = db.prepare('SELECT * FROM users WHERE username = ?').get('admin');
    if (admin && !verifyPassword('admin123', admin.password)) {
      db.prepare('UPDATE users SET password = ? WHERE username = ?').run(hashPassword('admin123'), 'admin');
      console.log('Admin password reset to admin123');
    }
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 1e6) reject(new Error('too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); }
      catch (e) { resolve({}); }
    });
    req.on('error', reject);
  });
}

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Content-Length': Buffer.byteLength(body)
  });
  res.end(body);
}

function getUser(req) {
  const auth = req.headers['authorization'] || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  return token ? verifyJwt(token) : null;
}

function requireAuth(req, res) {
  const user = getUser(req);
  if (!user) { send(res, 401, { error: 'Требуется авторизация' }); return null; }
  return user;
}

function requireRole(user, res, ...roles) {
  if (!user || !roles.includes(user.role)) {
    send(res, 403, { error: 'Недостаточно прав доступа' });
    return false;
  }
  return true;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8'
};

function serveStatic(req, res, urlPath) {
  let filePath = path.join(__dirname, 'public', urlPath === '/' ? 'index.html' : urlPath);
  if (!filePath.startsWith(path.join(__dirname, 'public'))) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      fs.readFile(path.join(__dirname, 'public', 'index.html'), (e2, html) => {
        if (e2) { res.writeHead(404); return res.end('Not found'); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
      });
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(data);
  });
}

async function handleApi(req, res, pathname, query) {
  const method = req.method;
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
    });
    return res.end();
  }

  if (pathname === '/api/health' && method === 'GET') {
    return send(res, 200, { status: 'ok', time: new Date().toISOString(), db: 'sqlite' });
  }

  // AUTH
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readBody(req);
    if (!body.username || !body.password) return send(res, 400, { error: 'Логин и пароль обязательны' });
    const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(body.username, body.username);
    if (!user || !verifyPassword(body.password, user.password)) {
      return send(res, 401, { error: 'Неверный логин или пароль' });
    }
    const token = signJwt({ id: user.id, username: user.username, role: user.role, full_name: user.full_name });
    return send(res, 200, {
      message: 'Успешный вход',
      token,
      user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, role: user.role }
    });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readBody(req);
    if (!body.username || !body.email || !body.password || !body.full_name)
      return send(res, 400, { error: 'Заполните все поля' });
    if (body.password.length < 6) return send(res, 400, { error: 'Пароль мин. 6 символов' });
    const existing = db.prepare('SELECT id FROM users WHERE username = ? OR email = ?').get(body.username, body.email);
    if (existing) return send(res, 409, { error: 'Пользователь уже существует' });
    const role = ['admin', 'manager', 'worker'].includes(body.role) ? body.role : 'worker';
    const r = db.prepare('INSERT INTO users (username, email, password, full_name, role) VALUES (?,?,?,?,?)')
      .run(body.username, body.email, hashPassword(body.password), body.full_name, role);
    return send(res, 201, { message: 'OK', user: { id: r.lastInsertRowid, username: body.username, role } });
  }

  if (pathname === '/api/auth/me' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    const u = db.prepare('SELECT id, username, email, full_name, role, created_at FROM users WHERE id = ?').get(user.id);
    if (!u) return send(res, 404, { error: 'Не найден' });
    return send(res, 200, u);
  }

  if (pathname === '/api/auth/users' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin')) return;
    return send(res, 200, db.prepare('SELECT id, username, email, full_name, role, created_at FROM users ORDER BY id').all());
  }

  // PRODUCTS
  if (pathname === '/api/products' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    let sql = `SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE 1=1`;
    const params = [];
    if (query.search) {
      sql += ` AND (p.name LIKE ? OR p.sku LIKE ? OR p.description LIKE ?)`;
      const s = '%' + query.search + '%';
      params.push(s, s, s);
    }
    if (query.category_id) { sql += ` AND p.category_id = ?`; params.push(Number(query.category_id)); }
    if (query.low_stock === 'true' || query.low_stock === '1') { sql += ` AND p.current_stock <= p.min_stock`; }
    sql += ` ORDER BY p.name LIMIT 100`;
    const stmt = db.prepare(sql);
    const data = params.length ? stmt.all(...params) : stmt.all();
    return send(res, 200, { data, pagination: { page: 1, total: data.length, pages: 1 } });
  }

  if (pathname.match(/^\/api\/products\/\d+$/) && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    const id = pathname.split('/').pop();
    const p = db.prepare(`SELECT p.*, c.name as category_name FROM products p LEFT JOIN categories c ON p.category_id = c.id WHERE p.id = ?`).get(id);
    if (!p) return send(res, 404, { error: 'Не найден' });
    return send(res, 200, p);
  }

  if (pathname === '/api/products' && method === 'POST') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const body = await readBody(req);
    if (!body.name || !body.sku) return send(res, 400, { error: 'Название и SKU обязательны' });
    if (db.prepare('SELECT id FROM products WHERE sku = ?').get(body.sku))
      return send(res, 409, { error: 'SKU уже существует' });
    const r = db.prepare(`INSERT INTO products (name, sku, description, category_id, unit, min_stock, current_stock, price) VALUES (?,?,?,?,?,?,?,?)`)
      .run(body.name, body.sku, body.description || null, body.category_id || null, body.unit || 'шт',
        body.min_stock != null ? body.min_stock : 10, body.current_stock != null ? body.current_stock : 0, body.price != null ? body.price : 0);
    return send(res, 201, db.prepare('SELECT * FROM products WHERE id = ?').get(r.lastInsertRowid));
  }

  if (pathname.match(/^\/api\/products\/\d+$/) && method === 'PUT') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const id = pathname.split('/').pop();
    if (!db.prepare('SELECT id FROM products WHERE id = ?').get(id)) return send(res, 404, { error: 'Не найден' });
    const body = await readBody(req);
    db.prepare(`UPDATE products SET
      name = COALESCE(?, name), sku = COALESCE(?, sku), description = COALESCE(?, description),
      category_id = COALESCE(?, category_id), unit = COALESCE(?, unit),
      min_stock = COALESCE(?, min_stock), price = COALESCE(?, price) WHERE id = ?`)
      .run(body.name ?? null, body.sku ?? null, body.description ?? null, body.category_id ?? null,
        body.unit ?? null, body.min_stock ?? null, body.price ?? null, id);
    return send(res, 200, db.prepare('SELECT * FROM products WHERE id = ?').get(id));
  }

  if (pathname.match(/^\/api\/products\/\d+$/) && method === 'DELETE') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin')) return;
    db.prepare('DELETE FROM products WHERE id = ?').run(pathname.split('/').pop());
    return send(res, 200, { message: 'Удалено' });
  }

  // MOVEMENTS
  if (pathname === '/api/movements' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    const data = db.prepare(`
      SELECT m.*, p.name as product_name, p.sku, u.full_name as user_name, s.name as supplier_name
      FROM stock_movements m
      JOIN products p ON m.product_id = p.id
      JOIN users u ON m.user_id = u.id
      LEFT JOIN suppliers s ON m.supplier_id = s.id
      ORDER BY m.created_at DESC LIMIT 50
    `).all();
    return send(res, 200, { data, pagination: { page: 1, total: data.length } });
  }

  if (pathname === '/api/movements' && method === 'POST') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager', 'worker')) return;
    const body = await readBody(req);
    if (!body.product_id || !body.type || !body.quantity)
      return send(res, 400, { error: 'product_id, type, quantity обязательны' });
    if (body.type !== 'in' && body.type !== 'out') return send(res, 400, { error: 'type: in или out' });
    const qty = parseInt(body.quantity);
    if (isNaN(qty) || qty <= 0) return send(res, 400, { error: 'Количество > 0' });
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(body.product_id);
    if (!product) return send(res, 404, { error: 'Товар не найден' });
    if (body.type === 'out' && product.current_stock < qty)
      return send(res, 400, { error: 'Недостаточно товара. Доступно: ' + product.current_stock + ' ' + product.unit });
    db.prepare(`INSERT INTO stock_movements (product_id, type, quantity, reason, supplier_id, user_id, notes) VALUES (?,?,?,?,?,?,?)`)
      .run(body.product_id, body.type, qty, body.reason || (body.type === 'in' ? 'Поступление' : 'Списание'),
        body.supplier_id || null, user.id, body.notes || null);
    db.prepare('UPDATE products SET current_stock = current_stock + ? WHERE id = ?')
      .run(body.type === 'in' ? qty : -qty, body.product_id);
    const movement = db.prepare(`
      SELECT m.*, p.name as product_name, p.sku, u.full_name as user_name
      FROM stock_movements m JOIN products p ON m.product_id = p.id JOIN users u ON m.user_id = u.id
      WHERE m.id = last_insert_rowid()
    `).get();
    return send(res, 201, movement);
  }

  // CATEGORIES
  if (pathname === '/api/categories' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    return send(res, 200, db.prepare(`
      SELECT c.*, COUNT(p.id) as products_count FROM categories c
      LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY c.name
    `).all());
  }
  if (pathname === '/api/categories' && method === 'POST') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const body = await readBody(req);
    if (!body.name) return send(res, 400, { error: 'Название обязательно' });
    try {
      const r = db.prepare('INSERT INTO categories (name, description) VALUES (?,?)').run(body.name, body.description || null);
      return send(res, 201, db.prepare('SELECT * FROM categories WHERE id = ?').get(r.lastInsertRowid));
    } catch (e) { return send(res, 409, { error: 'Категория уже существует' }); }
  }
  if (pathname.match(/^\/api\/categories\/\d+$/) && method === 'PUT') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const id = pathname.split('/').pop();
    const body = await readBody(req);
    db.prepare('UPDATE categories SET name = COALESCE(?, name), description = COALESCE(?, description) WHERE id = ?')
      .run(body.name ?? null, body.description ?? null, id);
    return send(res, 200, db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
  }
  if (pathname.match(/^\/api\/categories\/\d+$/) && method === 'DELETE') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin')) return;
    db.prepare('DELETE FROM categories WHERE id = ?').run(pathname.split('/').pop());
    return send(res, 200, { message: 'Удалено' });
  }

  // SUPPLIERS
  if (pathname === '/api/suppliers' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    return send(res, 200, db.prepare('SELECT * FROM suppliers ORDER BY name').all());
  }
  if (pathname === '/api/suppliers' && method === 'POST') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const body = await readBody(req);
    if (!body.name) return send(res, 400, { error: 'Название обязательно' });
    const r = db.prepare('INSERT INTO suppliers (name, contact_person, phone, email, address) VALUES (?,?,?,?,?)')
      .run(body.name, body.contact_person || null, body.phone || null, body.email || null, body.address || null);
    return send(res, 201, db.prepare('SELECT * FROM suppliers WHERE id = ?').get(r.lastInsertRowid));
  }
  if (pathname.match(/^\/api\/suppliers\/\d+$/) && method === 'PUT') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin', 'manager')) return;
    const id = pathname.split('/').pop();
    const body = await readBody(req);
    db.prepare(`UPDATE suppliers SET name=COALESCE(?,name), contact_person=COALESCE(?,contact_person),
      phone=COALESCE(?,phone), email=COALESCE(?,email), address=COALESCE(?,address) WHERE id=?`)
      .run(body.name ?? null, body.contact_person ?? null, body.phone ?? null, body.email ?? null, body.address ?? null, id);
    return send(res, 200, db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id));
  }
  if (pathname.match(/^\/api\/suppliers\/\d+$/) && method === 'DELETE') {
    const user = requireAuth(req, res); if (!user) return;
    if (!requireRole(user, res, 'admin')) return;
    db.prepare('DELETE FROM suppliers WHERE id = ?').run(pathname.split('/').pop());
    return send(res, 200, { message: 'Удалено' });
  }

  // STATS
  if (pathname === '/api/stats/dashboard' && method === 'GET') {
    const user = requireAuth(req, res); if (!user) return;
    const totalProducts = db.prepare('SELECT COUNT(*) as c FROM products').get().c;
    const totalStockValue = db.prepare('SELECT COALESCE(SUM(current_stock * price), 0) as v FROM products').get().v;
    const lowStock = db.prepare('SELECT COUNT(*) as c FROM products WHERE current_stock <= min_stock').get().c;
    const totalMovements = db.prepare('SELECT COUNT(*) as c FROM stock_movements').get().c;
    const inToday = db.prepare(`SELECT COALESCE(SUM(quantity),0) as q FROM stock_movements WHERE type='in' AND date(created_at)=date('now')`).get().q;
    const outToday = db.prepare(`SELECT COALESCE(SUM(quantity),0) as q FROM stock_movements WHERE type='out' AND date(created_at)=date('now')`).get().q;
    const lowStockProducts = db.prepare(`SELECT id, name, sku, current_stock, min_stock, unit FROM products WHERE current_stock <= min_stock ORDER BY (min_stock - current_stock) DESC LIMIT 10`).all();
    const recentMovements = db.prepare(`
      SELECT m.id, m.type, m.quantity, m.created_at, p.name as product_name, p.sku, u.full_name as user_name
      FROM stock_movements m JOIN products p ON m.product_id = p.id JOIN users u ON m.user_id = u.id
      ORDER BY m.created_at DESC LIMIT 10
    `).all();
    const byCategory = db.prepare(`
      SELECT c.name, COUNT(p.id) as products_count, COALESCE(SUM(p.current_stock),0) as total_stock
      FROM categories c LEFT JOIN products p ON p.category_id = c.id GROUP BY c.id ORDER BY products_count DESC
    `).all();
    return send(res, 200, {
      summary: { totalProducts, totalStockValue: Math.round(totalStockValue), lowStockCount: lowStock, totalMovements, inToday, outToday },
      lowStockProducts, recentMovements, byCategory
    });
  }

  return send(res, 404, { error: 'Not found' });
}

initDatabase();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost:' + PORT);
    const pathname = url.pathname;
    const query = {};
    url.searchParams.forEach((v, k) => { query[k] = v; });
    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname, query);
    } else {
      serveStatic(req, res, pathname);
    }
  } catch (err) {
    console.error(err);
    send(res, 500, { error: 'Внутренняя ошибка сервера: ' + err.message });
  }
});

server.listen(PORT, () => {
  console.log('');
  console.log('========================================');
  console.log('  Система управления складом (SQLite)');
  console.log('  http://localhost:' + PORT);
  console.log('  Логин:  admin');
  console.log('  Пароль: admin123');
  console.log('  БД: warehouse.db (SQL)');
  console.log('========================================');
  console.log('');
});
