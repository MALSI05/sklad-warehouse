const API = '/api';
let token = localStorage.getItem('token');
let currentUser = null;
let categoriesCache = [];
let suppliersCache = [];

// ========== API Helper ==========
async function api(method, path, body) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (token) opts.headers['Authorization'] = `Bearer ${token}`;
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(API + path, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Ошибка ${res.status}`);
  return data;
}

// ========== Auth ==========
async function login(username, password) {
  const data = await api('POST', '/auth/login', { username, password });
  token = data.token;
  currentUser = data.user;
  localStorage.setItem('token', token);
  localStorage.setItem('user', JSON.stringify(currentUser));
  showApp();
}

function logout() {
  token = null;
  currentUser = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  const appEl = document.getElementById('app');
  const loginEl = document.getElementById('login-screen');
  appEl.hidden = true;
  appEl.style.display = 'none';
  loginEl.hidden = false;
  loginEl.style.display = 'flex';
}

function showApp() {
  const loginEl = document.getElementById('login-screen');
  const appEl = document.getElementById('app');
  loginEl.hidden = true;
  loginEl.style.display = 'none';
  appEl.hidden = false;
  appEl.style.display = 'flex';
  document.getElementById('user-name').textContent = currentUser.full_name;
  document.getElementById('user-role').textContent = roleLabel(currentUser.role);
  document.getElementById('user-avatar').textContent = currentUser.full_name.charAt(0).toUpperCase();
  if (currentUser.role === 'admin') {
    document.getElementById('nav-users').hidden = false;
  }
  navigate('dashboard');
}

function roleLabel(r) {
  return { admin: 'Админ', manager: 'Менеджер', worker: 'Сотрудник' }[r] || r;
}

// ========== Navigation ==========
const pageTitles = {
  dashboard: 'Дашборд',
  products: 'Товары',
  movements: 'Движения склада',
  categories: 'Категории',
  suppliers: 'Поставщики',
  users: 'Пользователи'
};

function navigate(page) {
  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
  document.getElementById('page-title').textContent = pageTitles[page] || page;
  document.getElementById('topbar-actions').innerHTML = '';
  const content = document.getElementById('content');
  content.innerHTML = '<div class="empty-state">Загрузка...</div>';

  const loaders = {
    dashboard: loadDashboard,
    products: loadProducts,
    movements: loadMovements,
    categories: loadCategories,
    suppliers: loadSuppliers,
    users: loadUsers
  };
  if (loaders[page]) loaders[page]();
}

// ========== Modal ==========
function openModal(title, bodyHtml) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  document.getElementById('modal').hidden = false;
}
function closeModal() {
  document.getElementById('modal').hidden = true;
}

// ========== Dashboard ==========
async function loadDashboard() {
  try {
    const data = await api('GET', '/stats/dashboard');
    const s = data.summary;
    document.getElementById('content').innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="label">Всего товаров</div>
          <div class="value">${s.totalProducts}</div>
        </div>
        <div class="stat-card">
          <div class="label">Стоимость остатков</div>
          <div class="value">${formatMoney(s.totalStockValue)}</div>
        </div>
        <div class="stat-card">
          <div class="label">Низкий остаток</div>
          <div class="value ${s.lowStockCount > 0 ? 'warning' : ''}">${s.lowStockCount}</div>
        </div>
        <div class="stat-card">
          <div class="label">Движений сегодня</div>
          <div class="value success">+${s.inToday} / −${s.outToday}</div>
        </div>
      </div>
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h3>⚠️ Товары с низким остатком</h3></div>
          <div class="card-body table-wrap">
            ${data.lowStockProducts.length === 0
              ? '<div class="empty-state">Все в норме</div>'
              : `<table>
                  <thead><tr><th>Товар</th><th>Остаток</th><th>Мин.</th></tr></thead>
                  <tbody>
                    ${data.lowStockProducts.map(p => `
                      <tr>
                        <td>${esc(p.name)} <small style="color:var(--text-muted)">${esc(p.sku)}</small></td>
                        <td><span class="badge badge-low">${p.current_stock} ${esc(p.unit)}</span></td>
                        <td>${p.min_stock}</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>`
            }
          </div>
        </div>
        <div class="card">
          <div class="card-header"><h3>🔄 Последние движения</h3></div>
          <div class="card-body table-wrap">
            <table>
              <thead><tr><th>Товар</th><th>Тип</th><th>Кол-во</th><th>Кто</th></tr></thead>
              <tbody>
                ${data.recentMovements.map(m => `
                  <tr>
                    <td>${esc(m.product_name)}</td>
                    <td><span class="badge badge-${m.type}">${m.type === 'in' ? 'Приход' : 'Расход'}</span></td>
                    <td>${m.quantity}</td>
                    <td>${esc(m.user_name)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><h3>📁 По категориям</h3></div>
        <div class="card-body table-wrap">
          <table>
            <thead><tr><th>Категория</th><th>Товаров</th><th>Единиц на складе</th></tr></thead>
            <tbody>
              ${data.byCategory.map(c => `
                <tr>
                  <td>${esc(c.name)}</td>
                  <td>${c.products_count}</td>
                  <td>${c.total_stock}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

// ========== Products ==========
async function loadProducts() {
  document.getElementById('topbar-actions').innerHTML = `
    <button class="btn btn-primary btn-sm" onclick="showProductForm()">+ Добавить товар</button>
  `;
  try {
    if (!categoriesCache.length) {
      categoriesCache = await api('GET', '/categories');
    }
    const params = new URLSearchParams(window._productFilters || {});
    const data = await api('GET', '/products?' + params.toString());
    document.getElementById('content').innerHTML = `
      <div class="filters">
        <input type="text" id="prod-search" placeholder="Поиск по названию / SKU..." value="${esc(params.get('search') || '')}">
        <select id="prod-category">
          <option value="">Все категории</option>
          ${categoriesCache.map(c => `<option value="${c.id}" ${params.get('category_id') == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
        <select id="prod-low">
          <option value="">Все</option>
          <option value="true" ${params.get('low_stock') === 'true' ? 'selected' : ''}>Низкий остаток</option>
        </select>
        <button class="btn btn-ghost btn-sm" onclick="applyProductFilters()">Фильтр</button>
      </div>
      <div class="card">
        <div class="card-body table-wrap">
          <table>
            <thead>
              <tr>
                <th>SKU</th><th>Название</th><th>Категория</th><th>Остаток</th><th>Мин.</th><th>Цена</th><th></th>
              </tr>
            </thead>
            <tbody>
              ${data.data.map(p => `
                <tr>
                  <td><code>${esc(p.sku)}</code></td>
                  <td>${esc(p.name)}</td>
                  <td>${esc(p.category_name || '—')}</td>
                  <td>
                    <span class="badge ${p.current_stock <= p.min_stock ? 'badge-low' : 'badge-ok'}">
                      ${p.current_stock} ${esc(p.unit)}
                    </span>
                  </td>
                  <td>${p.min_stock}</td>
                  <td>${formatMoney(p.price)}</td>
                  <td>
                    <button class="btn btn-ghost btn-sm" onclick="showProductForm(${p.id})">✎</button>
                    ${currentUser.role === 'admin' ? `<button class="btn btn-ghost btn-sm" onclick="deleteProduct(${p.id})">🗑</button>` : ''}
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
          ${data.data.length === 0 ? '<div class="empty-state">Товары не найдены</div>' : ''}
        </div>
      </div>
      <div style="color:var(--text-muted);font-size:13px;margin-top:8px">
        Всего: ${data.pagination.total} | Страница ${data.pagination.page} из ${data.pagination.pages || 1}
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

function applyProductFilters() {
  window._productFilters = {
    search: document.getElementById('prod-search').value || undefined,
    category_id: document.getElementById('prod-category').value || undefined,
    low_stock: document.getElementById('prod-low').value || undefined
  };
  loadProducts();
}

async function showProductForm(id) {
  let product = { name: '', sku: '', description: '', category_id: '', unit: 'шт', min_stock: 10, current_stock: 0, price: 0 };
  if (id) {
    product = await api('GET', '/products/' + id);
  }
  if (!categoriesCache.length) categoriesCache = await api('GET', '/categories');
  openModal(id ? 'Редактировать товар' : 'Новый товар', `
    <form id="product-form">
      <div class="form-group"><label>Название *</label><input name="name" value="${esc(product.name)}" required></div>
      <div class="form-group"><label>Артикул (SKU) *</label><input name="sku" value="${esc(product.sku)}" required ${id ? 'readonly' : ''}></div>
      <div class="form-group"><label>Описание</label><textarea name="description" rows="2">${esc(product.description || '')}</textarea></div>
      <div class="form-group"><label>Категория</label>
        <select name="category_id">
          <option value="">—</option>
          ${categoriesCache.map(c => `<option value="${c.id}" ${product.category_id == c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label>Ед. измерения</label><input name="unit" value="${esc(product.unit || 'шт')}"></div>
      <div class="form-group"><label>Мин. остаток</label><input type="number" name="min_stock" value="${product.min_stock}" min="0"></div>
      ${!id ? `<div class="form-group"><label>Начальный остаток</label><input type="number" name="current_stock" value="0" min="0"></div>` : ''}
      <div class="form-group"><label>Цена (₸)</label><input type="number" name="price" value="${product.price}" min="0" step="0.01"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Отмена</button>
        <button type="submit" class="btn btn-primary">${id ? 'Сохранить' : 'Создать'}</button>
      </div>
    </form>
  `);
  document.getElementById('product-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    body.category_id = body.category_id ? Number(body.category_id) : null;
    body.min_stock = Number(body.min_stock);
    body.price = Number(body.price);
    if (body.current_stock !== undefined) body.current_stock = Number(body.current_stock);
    try {
      if (id) await api('PUT', '/products/' + id, body);
      else await api('POST', '/products', body);
      closeModal();
      loadProducts();
    } catch (err) {
      alert(err.message);
    }
  };
}

async function deleteProduct(id) {
  if (!confirm('Удалить товар?')) return;
  try {
    await api('DELETE', '/products/' + id);
    loadProducts();
  } catch (e) { alert(e.message); }
}

// ========== Movements ==========
async function loadMovements() {
  document.getElementById('topbar-actions').innerHTML = `
    <button class="btn btn-success btn-sm" onclick="showMovementForm('in')">+ Поступление</button>
    <button class="btn btn-danger btn-sm" onclick="showMovementForm('out')">− Списание</button>
  `;
  try {
    const data = await api('GET', '/movements');
    document.getElementById('content').innerHTML = `
      <div class="card">
        <div class="card-body table-wrap">
          <table>
            <thead>
              <tr><th>Дата</th><th>Товар</th><th>Тип</th><th>Кол-во</th><th>Причина</th><th>Поставщик</th><th>Кто</th></tr>
            </thead>
            <tbody>
              ${data.data.map(m => `
                <tr>
                  <td>${formatDate(m.created_at)}</td>
                  <td>${esc(m.product_name)} <small style="color:var(--text-muted)">${esc(m.sku)}</small></td>
                  <td><span class="badge badge-${m.type}">${m.type === 'in' ? 'Приход' : 'Расход'}</span></td>
                  <td>${m.quantity}</td>
                  <td>${esc(m.reason || '—')}</td>
                  <td>${esc(m.supplier_name || '—')}</td>
                  <td>${esc(m.user_name)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

async function showMovementForm(type) {
  const products = (await api('GET', '/products?limit=100')).data;
  if (!suppliersCache.length) suppliersCache = await api('GET', '/suppliers');
  openModal(type === 'in' ? 'Поступление товара' : 'Списание товара', `
    <form id="movement-form">
      <div class="form-group"><label>Товар *</label>
        <select name="product_id" required>
          <option value="">Выберите...</option>
          ${products.map(p => `<option value="${p.id}">${esc(p.name)} (${p.current_stock} ${esc(p.unit)})</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label>Количество *</label><input type="number" name="quantity" min="1" value="1" required></div>
      <div class="form-group"><label>Причина</label><input name="reason" placeholder="${type === 'in' ? 'Поступление от поставщика' : 'Выдача / списание'}"></div>
      ${type === 'in' ? `
        <div class="form-group"><label>Поставщик</label>
          <select name="supplier_id">
            <option value="">—</option>
            ${suppliersCache.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}
          </select>
        </div>
      ` : ''}
      <div class="form-group"><label>Примечание</label><textarea name="notes" rows="2"></textarea></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Отмена</button>
        <button type="submit" class="btn ${type === 'in' ? 'btn-success' : 'btn-danger'}">Подтвердить</button>
      </div>
    </form>
  `);
  document.getElementById('movement-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    body.type = type;
    body.product_id = Number(body.product_id);
    body.quantity = Number(body.quantity);
    body.supplier_id = body.supplier_id ? Number(body.supplier_id) : null;
    try {
      await api('POST', '/movements', body);
      closeModal();
      loadMovements();
    } catch (err) {
      alert(err.message);
    }
  };
}

// ========== Categories ==========
async function loadCategories() {
  document.getElementById('topbar-actions').innerHTML = `
    <button class="btn btn-primary btn-sm" onclick="showCategoryForm()">+ Категория</button>
  `;
  try {
    categoriesCache = await api('GET', '/categories');
    document.getElementById('content').innerHTML = `
      <div class="card">
        <div class="card-body table-wrap">
          <table>
            <thead><tr><th>Название</th><th>Описание</th><th>Товаров</th><th></th></tr></thead>
            <tbody>
              ${categoriesCache.map(c => `
                <tr>
                  <td>${esc(c.name)}</td>
                  <td>${esc(c.description || '—')}</td>
                  <td>${c.products_count}</td>
                  <td>
                    <button class="btn btn-ghost btn-sm" onclick="showCategoryForm(${c.id})">✎</button>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

async function showCategoryForm(id) {
  let cat = { name: '', description: '' };
  if (id) cat = categoriesCache.find(c => c.id === id) || cat;
  openModal(id ? 'Редактировать' : 'Новая категория', `
    <form id="cat-form">
      <div class="form-group"><label>Название *</label><input name="name" value="${esc(cat.name)}" required></div>
      <div class="form-group"><label>Описание</label><textarea name="description" rows="2">${esc(cat.description || '')}</textarea></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Отмена</button>
        <button type="submit" class="btn btn-primary">Сохранить</button>
      </div>
    </form>
  `);
  document.getElementById('cat-form').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const body = Object.fromEntries(fd.entries());
    try {
      if (id) await api('PUT', '/categories/' + id, body);
      else await api('POST', '/categories', body);
      closeModal();
      loadCategories();
    } catch (err) { alert(err.message); }
  };
}

// ========== Suppliers ==========
async function loadSuppliers() {
  document.getElementById('topbar-actions').innerHTML = `
    <button class="btn btn-primary btn-sm" onclick="showSupplierForm()">+ Поставщик</button>
  `;
  try {
    suppliersCache = await api('GET', '/suppliers');
    document.getElementById('content').innerHTML = `
      <div class="card">
        <div class="card-body table-wrap">
          <table>
            <thead><tr><th>Название</th><th>Контакт</th><th>Телефон</th><th>Email</th><th></th></tr></thead>
            <tbody>
              ${suppliersCache.map(s => `
                <tr>
                  <td>${esc(s.name)}</td>
                  <td>${esc(s.contact_person || '—')}</td>
                  <td>${esc(s.phone || '—')}</td>
                  <td>${esc(s.email || '—')}</td>
                  <td><button class="btn btn-ghost btn-sm" onclick="showSupplierForm(${s.id})">✎</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

async function showSupplierForm(id) {
  let s = { name: '', contact_person: '', phone: '', email: '', address: '' };
  if (id) s = suppliersCache.find(x => x.id === id) || s;
  openModal(id ? 'Редактировать' : 'Новый поставщик', `
    <form id="sup-form">
      <div class="form-group"><label>Название *</label><input name="name" value="${esc(s.name)}" required></div>
      <div class="form-group"><label>Контактное лицо</label><input name="contact_person" value="${esc(s.contact_person || '')}"></div>
      <div class="form-group"><label>Телефон</label><input name="phone" value="${esc(s.phone || '')}"></div>
      <div class="form-group"><label>Email</label><input name="email" type="email" value="${esc(s.email || '')}"></div>
      <div class="form-group"><label>Адрес</label><input name="address" value="${esc(s.address || '')}"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Отмена</button>
        <button type="submit" class="btn btn-primary">Сохранить</button>
      </div>
    </form>
  `);
  document.getElementById('sup-form').onsubmit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target).entries());
    try {
      if (id) await api('PUT', '/suppliers/' + id, body);
      else await api('POST', '/suppliers', body);
      closeModal();
      loadSuppliers();
    } catch (err) { alert(err.message); }
  };
}

// ========== Users ==========
async function loadUsers() {
  try {
    const users = await api('GET', '/auth/users');
    document.getElementById('content').innerHTML = `
      <div class="card">
        <div class="card-body table-wrap">
          <table>
            <thead><tr><th>ID</th><th>Логин</th><th>ФИО</th><th>Email</th><th>Роль</th><th>Создан</th></tr></thead>
            <tbody>
              ${users.map(u => `
                <tr>
                  <td>${u.id}</td>
                  <td>${esc(u.username)}</td>
                  <td>${esc(u.full_name)}</td>
                  <td>${esc(u.email)}</td>
                  <td><span class="badge badge-ok">${roleLabel(u.role)}</span></td>
                  <td>${formatDate(u.created_at)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  } catch (e) {
    document.getElementById('content').innerHTML = `<div class="error-msg">${e.message}</div>`;
  }
}

// ========== Helpers ==========
function esc(str) {
  if (str == null) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function formatMoney(n) {
  return new Intl.NumberFormat('ru-RU').format(Math.round(n)) + ' ₸';
}
function formatDate(d) {
  if (!d) return '—';
  return new Date(d + (d.includes('Z') || d.includes('+') ? '' : 'Z')).toLocaleString('ru-RU', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

// ========== Init ==========
document.getElementById('login-form').onsubmit = async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.hidden = true;
  try {
    await login(
      document.getElementById('login-username').value,
      document.getElementById('login-password').value
    );
  } catch (err) {
    errEl.textContent = err.message;
    errEl.hidden = false;
  }
};

document.getElementById('logout-btn').onclick = logout;
document.getElementById('modal-close').onclick = closeModal;
document.querySelector('.modal-backdrop')?.addEventListener('click', closeModal);

document.querySelectorAll('.nav-item').forEach(el => {
  el.addEventListener('click', (e) => {
    e.preventDefault();
    navigate(el.dataset.page);
  });
});

// Auto login if token
(async () => {
  if (token) {
    try {
      currentUser = await api('GET', '/auth/me');
      showApp();
    } catch {
      logout();
    }
  }
})();
