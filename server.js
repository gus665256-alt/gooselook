const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const bcrypt = require('bcryptjs');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(express.json({ limit: '50mb' }));
app.use(express.static(__dirname));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

const DB_FILE = path.join(__dirname, 'users.json');
const MSG_FILE = path.join(__dirname, 'messages.json');

function loadDB() {
  try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
  catch (e) { return { users: [], sessions: {} }; }
}
function saveDB(db) {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); } catch (e) {}
}
function loadMsgs() {
  try { return JSON.parse(fs.readFileSync(MSG_FILE, 'utf8')); }
  catch (e) { return []; }
}
function saveMsgs(msgs) {
  try { fs.writeFileSync(MSG_FILE, JSON.stringify(msgs, null, 2)); } catch (e) {}
}

let db = loadDB();
let messages = loadMsgs();

function genToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

app.post('/api/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;
    if (!name || !email || !password) return res.status(400).json({ error: 'Заполни все поля' });
    if (password.length < 3) return res.status(400).json({ error: 'Пароль слишком короткий' });
    const exists = db.users.find(u => u.email === email.toLowerCase());
    if (exists) return res.status(400).json({ error: 'Email уже занят' });

    const hash = await bcrypt.hash(password, 10);
    const user = {
      id: Date.now().toString(36),
      name: name,
      email: email.toLowerCase(),
      password: hash,
      createdAt: new Date().toISOString()
    };
    db.users.push(user);
    const token = genToken();
    db.sessions[token] = user.id;
    saveDB(db);
    res.json({ token: token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Заполни все поля' });
    const user = db.users.find(u => u.email === email.toLowerCase());
    if (!user) return res.status(400).json({ error: 'Пользователь не найден' });
    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return res.status(400).json({ error: 'Неверный пароль' });
    const token = genToken();
    db.sessions[token] = user.id;
    saveDB(db);
    res.json({ token: token, user: { id: user.id, name: user.name, email: user.email } });
  } catch (e) {
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/me', (req, res) => {
  const token = req.headers['authorization'];
  if (!token) return res.status(401).json({ error: 'Нет токена' });
  const userId = db.sessions[token];
  if (!userId) return res.status(401).json({ error: 'Сессия недействительна' });
  const user = db.users.find(u => u.id === userId);
  if (!user) return res.status(401).json({ error: 'Пользователь не найден' });
  res.json({ user: { id: user.id, name: user.name, email: user.email } });
});

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

const onlineUsers = {};

io.on('connection', (socket) => {
  socket.on('join', (data) => {
    const token = data.token;
    const userId = db.sessions[token];
    if (!userId) return;
    const user = db.users.find(u => u.id === userId);
    if (!user) return;

    socket.userId = user.id;
    socket.userName = user.name;
    onlineUsers[socket.id] = user.name;

    socket.emit('history', messages);
    io.emit('users', Object.values(onlineUsers));
  });

  socket.on('message', (data) => {
    if (!socket.userId) return;
    const msg = {
      id: Date.now() + Math.random(),
      userId: socket.userId,
      name: socket.userName,
      text: data.text,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      type: 'text'
    };
    messages.push(msg);
    if (messages.length > 300) messages.shift();
    saveMsgs(messages);
    io.emit('message', msg);
  });

  socket.on('photo', (data) => {
    if (!socket.userId) return;
    const msg = {
      id: Date.now() + Math.random(),
      userId: socket.userId,
      name: socket.userName,
      image: data.image,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      type: 'photo'
    };
    messages.push(msg);
    if (messages.length > 300) messages.shift();
    saveMsgs(messages);
    io.emit('message', msg);
  });

  socket.on('disconnect', () => {
    delete onlineUsers[socket.id];
    io.emit('users', Object.values(onlineUsers));
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log('Сервер запущен на порту ' + PORT);
});
