const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(__dirname));

const messages = [];
const users = {};

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

io.on('connection', (socket) => {
  console.log('Подключился:', socket.id);

  socket.on('join', (name) => {
    users[socket.id] = name;
    socket.emit('history', messages);
    io.emit('users', Object.values(users));
  });

  socket.on('message', (data) => {
    const msg = {
      id: Date.now() + Math.random(),
      name: data.name,
      text: data.text,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      type: 'text'
    };
    messages.push(msg);
    if (messages.length > 200) messages.shift();
    io.emit('message', msg);
  });

  socket.on('photo', (data) => {
    const msg = {
      id: Date.now() + Math.random(),
      name: data.name,
      image: data.image,
      time: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }),
      type: 'photo'
    };
    messages.push(msg);
    if (messages.length > 200) messages.shift();
    io.emit('message', msg);
  });

  socket.on('disconnect', () => {
    delete users[socket.id];
    io.emit('users', Object.values(users));
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('Сервер запущен: http://localhost:' + PORT);
});
