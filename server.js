const express = require('express');
const session = require('express-session');
const sqlite3 = require('sqlite3').verbose();
const bcrypt = require('bcryptjs');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware - строго в этом порядке!
app.use(express.json()); // Парсинг JSON
app.use(express.urlencoded({ extended: true })); // Парсинг form data
app.use(express.static('public')); // Статические файлы

// Сессии
app.use(session({
    secret: 'your-secret-key-here',
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 3600000 }
}));

// База данных
const db = new sqlite3.Database('./database.db');

// Создаем таблицы и админа
db.serialize(() => {
    // Таблица админов
    db.run(`CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE,
        password TEXT
    )`);
    
    // Таблица заявок
    db.run(`CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        phone TEXT,
        course TEXT,
        comment TEXT,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        status TEXT DEFAULT 'new'
    )`);
    
    // Таблица отзывов
    db.run(`CREATE TABLE IF NOT EXISTS reviews (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        text TEXT,
        rating INTEGER DEFAULT 5,
        visible INTEGER DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`);
    
    // Создаем админа, если нет
    db.get(`SELECT * FROM admins WHERE username = 'admin'`, (err, row) => {
        if (!row) {
            const hashedPassword = bcrypt.hashSync('admin123', 10);
            db.run(`INSERT INTO admins (username, password) VALUES (?, ?)`, ['admin', hashedPassword]);
            console.log('✅ Админ создан: admin / admin123');
        }
    });
    
    // Добавляем тестовые отзывы
    db.get(`SELECT * FROM reviews LIMIT 1`, (err, row) => {
        if (!row) {
            db.run(`INSERT INTO reviews (name, text, rating) VALUES (?, ?, ?)`, ['Анна К.', 'Отличная автошкола! Сдал с первого раза.', 5]);
            db.run(`INSERT INTO reviews (name, text, rating) VALUES (?, ?, ?)`, ['Максим Д.', 'Инструкторы профессионалы, рекомендую!', 5]);
            console.log('✅ Добавлены тестовые отзывы');
        }
    });
});

// ==================== ЛОГИН ====================
app.post('/admin/login', (req, res) => {
    console.log('Получен запрос на логин:', req.body);
    
    const { username, password } = req.body;
    
    if (!username || !password) {
        return res.json({ success: false, error: 'Введите логин и пароль' });
    }
    
    // Проверяем в базе данных
    db.get(`SELECT * FROM admins WHERE username = ?`, [username], (err, admin) => {
        if (err) {
            console.error('Ошибка БД:', err);
            return res.json({ success: false, error: 'Ошибка сервера' });
        }
        
        if (!admin) {
            console.log('Пользователь не найден:', username);
            return res.json({ success: false, error: 'Неверный логин или пароль' });
        }
        
        const isValid = bcrypt.compareSync(password, admin.password);
        
        if (isValid) {
            req.session.admin = true;
            req.session.adminId = admin.id;
            console.log('Успешный вход:', username);
            res.json({ success: true, redirect: '/admin/dashboard' });
        } else {
            console.log('Неверный пароль для:', username);
            res.json({ success: false, error: 'Неверный логин или пароль' });
        }
    });
});

// ==================== ЗАЩИТА ====================
function requireAuth(req, res, next) {
    if (req.session.admin) {
        next();
    } else {
        res.status(401).json({ error: 'Unauthorized' });
    }
}

// ==================== СТРАНИЦЫ ====================
app.get('/admin/dashboard', (req, res) => {
    if (!req.session.admin) {
        return res.redirect('/login.html');
    }
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/admin/logout', (req, res) => {
    req.session.destroy();
    res.redirect('/login.html');
});

// ==================== API ====================
app.get('/api/admin/stats', requireAuth, (req, res) => {
  db.get(`SELECT COUNT(*) as total_applications FROM applications`, (err, apps) => {
    db.get(`SELECT COUNT(*) as new_apps FROM applications WHERE status = 'new'`, (err, newApps) => {
      db.get(`SELECT COUNT(*) as total_reviews FROM reviews`, (err, reviews) => {
        db.get(`SELECT COUNT(*) as visible_reviews FROM reviews WHERE visible = 1`, (err, visibleReviews) => {
          res.json({
            total_applications: apps?.total_applications || 0,
            new_applications: newApps?.new_apps || 0,
            total_reviews: reviews?.total_reviews || 0,
            visible_reviews: visibleReviews?.visible_reviews || 0
          });
        });
      });
    });
  });
});

app.get('/api/admin/applications', requireAuth, (req, res) => {
    db.all(`SELECT * FROM applications ORDER BY created_at DESC`, (err, rows) => {
        res.json(rows || []);
    });
});

app.post('/api/admin/applications/:id/status', requireAuth, (req, res) => {
    const { status } = req.body;
    db.run(`UPDATE applications SET status = ? WHERE id = ?`, [status, req.params.id], (err) => {
        res.json({ success: !err });
    });
});

app.delete('/api/admin/applications/:id', requireAuth, (req, res) => {
    db.run(`DELETE FROM applications WHERE id = ?`, [req.params.id], (err) => {
        res.json({ success: !err });
    });
});

app.get('/api/admin/reviews', requireAuth, (req, res) => {
    db.all(`SELECT * FROM reviews ORDER BY created_at DESC`, (err, rows) => {
        res.json(rows || []);
    });
});

app.post('/api/admin/reviews', requireAuth, (req, res) => {
    const { name, text, rating } = req.body;
    db.run(`INSERT INTO reviews (name, text, rating) VALUES (?, ?, ?)`, [name, text, rating || 5], function(err) {
        res.json({ success: !err, id: this?.lastID });
    });
});

app.delete('/api/admin/reviews/:id', requireAuth, (req, res) => {
    db.run(`DELETE FROM reviews WHERE id = ?`, [req.params.id], (err) => {
        res.json({ success: !err });
    });
});

app.put('/api/admin/reviews/:id/visible', requireAuth, (req, res) => {
    const { visible } = req.body;
    db.run(`UPDATE reviews SET visible = ? WHERE id = ?`, [visible ? 1 : 0, req.params.id], (err) => {
        res.json({ success: !err });
    });
});

app.put('/api/admin/reviews/:id', requireAuth, (req, res) => {
    const { name, text, rating } = req.body;
    db.run(`UPDATE reviews SET name = ?, text = ?, rating = ? WHERE id = ?`, [name, text, rating, req.params.id], (err) => {
        res.json({ success: !err });
    });
});

app.post('/api/submit-application', (req, res) => {
    const { name, phone, course, comment } = req.body;
    db.run(`INSERT INTO applications (name, phone, course, comment) VALUES (?, ?, ?, ?)`,
        [name, phone, course || 'Не выбран', comment || ''], function(err) {
            res.json({ success: !err, id: this?.lastID });
        });
});

app.get('/api/public-reviews', (req, res) => {
    db.all(`SELECT name, text, rating, created_at FROM reviews WHERE visible = 1 ORDER BY created_at DESC LIMIT 10`, (err, rows) => {
        res.json(rows || []);
    });
});

// Запуск
app.listen(PORT, () => {
    console.log(`\n✅ Сервер запущен на http://localhost:${PORT}`);
    console.log(`🔐 Вход в админку: http://localhost:${PORT}/login.html`);
    console.log(`📝 Логин: admin | Пароль: admin123\n`);
});
// Получить публичные отзывы для сайта
app.get('/api/public-reviews', (req, res) => {
  db.all(
    `SELECT id, name, text, rating, created_at 
     FROM reviews 
     WHERE visible = 1 
     ORDER BY created_at DESC 
     LIMIT 10`,
    (err, rows) => {
      if (err) {
        console.error('Ошибка получения отзывов:', err);
        res.json([]);
      } else {
        res.json(rows || []);
      }
    }
  );
});
// Получить публичные отзывы для сайта (только одобренные)
app.get('/api/public-reviews', (req, res) => {
  db.all(
    `SELECT id, name, text, rating, created_at 
     FROM reviews 
     WHERE visible = 1 
     ORDER BY created_at DESC 
     LIMIT 20`,
    (err, rows) => {
      if (err) {
        console.error('Ошибка получения отзывов:', err);
        res.json([]);
      } else {
        res.json(rows || []);
      }
    }
  );
});

// API для админки (все отзывы)
app.get('/api/admin/reviews', requireAuth, (req, res) => {
  db.all(`SELECT * FROM reviews ORDER BY created_at DESC`, (err, rows) => {
    if (err) {
      res.json({ error: err.message });
    } else {
      res.json(rows || []);
    }
  });
});

// Добавление отзыва из админки
app.post('/api/admin/reviews', requireAuth, (req, res) => {
  const { name, text, rating } = req.body;
  if (!name || !text) {
    return res.json({ error: 'Заполните имя и текст отзыва' });
  }
  db.run(`INSERT INTO reviews (name, text, rating, visible) VALUES (?, ?, ?, 1)`, 
    [name, text, rating || 5], 
    function(err) {
      if (err) res.json({ error: err.message });
      else res.json({ success: true, id: this.lastID });
    });
});

// Остальные эндпоинты для отзывов (обновление, удаление, видимость)
app.delete('/api/admin/reviews/:id', requireAuth, (req, res) => {
  db.run(`DELETE FROM reviews WHERE id = ?`, [req.params.id], (err) => {
    res.json({ success: !err });
  });
});

app.put('/api/admin/reviews/:id/visible', requireAuth, (req, res) => {
  const { visible } = req.body;
  db.run(`UPDATE reviews SET visible = ? WHERE id = ?`, [visible ? 1 : 0, req.params.id], (err) => {
    res.json({ success: !err });
  });
});

app.put('/api/admin/reviews/:id', requireAuth, (req, res) => {
  const { name, text, rating } = req.body;
  db.run(`UPDATE reviews SET name = ?, text = ?, rating = ? WHERE id = ?`, 
    [name, text, rating, req.params.id], (err) => {
      res.json({ success: !err });
    });
});