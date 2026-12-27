const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const rooms = new Map();

const server = http.createServer((req, res) => {
  const cleanUrl = (req.url || '/').split('?')[0];

  if (cleanUrl === '/' || cleanUrl === '/index.html') {
    const filePath = path.join(__dirname, 'index.html');
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('index.html okunamadi');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(data);
    });
    return;
  }

  if (cleanUrl === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

const wss = new WebSocketServer({ server });

function broadcastRoom(roomCode, payload, excludeSocket = null) {
  const room = rooms.get(roomCode);
  if (!room) return;
  const raw = JSON.stringify(payload);
  for (const client of room.clients) {
    if (client !== excludeSocket && client.readyState === 1) {
      client.send(raw);
    }
  }
}

wss.on('connection', (ws, req) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const roomCode = (reqUrl.searchParams.get('room') || 'HEX912').toUpperCase();
  const playerId = reqUrl.searchParams.get('id') || `p_${Math.random().toString(36).slice(2, 8)}`;
  const name = (reqUrl.searchParams.get('name') || 'Oyuncu').slice(0, 24);

  if (!rooms.has(roomCode)) {
    rooms.set(roomCode, { clients: new Set(), players: new Map(), state: null });
  }
  const room = rooms.get(roomCode);

  room.clients.add(ws);
  room.players.set(playerId, { id: playerId, name });

  ws.send(JSON.stringify({
    type: 'welcome',
    room: roomCode,
    playerId,
    players: Array.from(room.players.values()),
    state: room.state
  }));

  broadcastRoom(roomCode, {
    type: 'players',
    room: roomCode,
    players: Array.from(room.players.values())
  });

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(data.toString());
    } catch {
      return;
    }

    if (msg.type === 'join' && msg.name) {
      room.players.set(playerId, { id: playerId, name: String(msg.name).slice(0, 24) });
      broadcastRoom(roomCode, {
        type: 'players',
        room: roomCode,
        players: Array.from(room.players.values())
      });
      return;
    }

    if (msg.type === 'state') {
      room.state = msg.state;
      broadcastRoom(roomCode, {
        type: 'state',
        room: roomCode,
        from: playerId,
        state: msg.state
      }, ws);
      return;
    }

    broadcastRoom(roomCode, {
      ...msg,
      room: roomCode,
      from: playerId
    }, ws);
  });

  ws.on('close', () => {
    room.clients.delete(ws);
    room.players.delete(playerId);
    broadcastRoom(roomCode, {
      type: 'players',
      room: roomCode,
      players: Array.from(room.players.values())
    });
    if (room.clients.size === 0) {
      rooms.delete(roomCode);
    }
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Hex Arena server running on port ${PORT}`);
});
