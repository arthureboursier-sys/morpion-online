const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

let waitingPlayer = null; // socket waiting for match
let games = {}; // roomId -> { players: [idX, idO], board, currentPlayer, over }
let connected = new Map(); // socket.id -> pseudo

function createRoom(p1, p2) {
  const roomId = p1.id + '#' + p2.id;
  const board = ['', '', '', '', '', '', '', '', ''];
  const currentPlayer = 'X';
  games[roomId] = { players: [p1.id, p2.id], board, currentPlayer, over: false };

  p1.join(roomId);
  p2.join(roomId);
  p1.roomId = roomId;
  p2.roomId = roomId;

  // Assign roles
  p1.emit('playerRole', 'X');
  p2.emit('playerRole', 'O');

  // Send players info (pseudo) so clients can display opponent name
  const info = {
    X: { pseudo: p1.pseudo || 'Joueur X' },
    O: { pseudo: p2.pseudo || 'Joueur O' }
  };
  io.to(roomId).emit('playersInfo', info);

  // Send initial board and notify players
  io.to(roomId).emit('boardUpdate', { board, currentPlayer });
  p1.emit('message', 'Adversaire trouvé !');
  p2.emit('message', 'Adversaire trouvé !');
  return roomId;
}

io.on('connection', (socket) => {
  // track connected
  connected.set(socket.id, socket.pseudo || '');
  function emitConnected(){
    const arr = Array.from(connected.entries()).map(([id,pseudo])=>({ id, pseudo }));
    io.emit('connectedList', arr);
  }
  emitConnected();
  socket.on('join', (pseudo) => {
    socket.pseudo = pseudo || '';
    connected.set(socket.id, socket.pseudo);
    emitConnected();

    // If someone is waiting, match them
    if (waitingPlayer && waitingPlayer.id !== socket.id) {
      createRoom(waitingPlayer, socket);
      waitingPlayer = null;
      return;
    }

    // Otherwise mark this socket as waiting
    waitingPlayer = socket;
    socket.emit('message', "En attente d'un adversaire...");
  });

  // Alternate name for entering matchmaking (used by replay)
  socket.on('findMatch', () => {
    // If already waiting, ignore
    if (waitingPlayer && waitingPlayer.id === socket.id) return;

    // If in a game, remove them from that game and notify opponent
    const currentRoom = socket.roomId || Object.keys(games).find(r => games[r] && games[r].players && games[r].players.includes(socket.id));
    if (currentRoom) {
      const game = games[currentRoom];
      if (game && Array.isArray(game.players)) {
        const otherId = game.players.find(id => id !== socket.id);
        if (otherId) {
          const otherSocket = io.sockets.sockets.get(otherId);
          if (otherSocket) {
            otherSocket.roomId = null;
            otherSocket.emit('message', "Ton adversaire a quitté la partie.");
          }
        }
      }
      delete games[currentRoom];
    }

    socket.roomId = null;

    // Try to match immediately
    if (waitingPlayer && waitingPlayer.id !== socket.id) {
      createRoom(waitingPlayer, socket);
      waitingPlayer = null;
      return;
    }

    waitingPlayer = socket;
    socket.emit('message', "En attente d'un adversaire...");
  });

  socket.on('move', (index) => {
    const roomId = socket.roomId || Object.keys(games).find(r => games[r] && games[r].players && games[r].players.includes(socket.id));
    if (!roomId) return;
    const game = games[roomId];
    if (!game || game.over) return;

    const playerSymbol = game.players[0] === socket.id ? 'X' : 'O';
    if (typeof index !== 'number' || index < 0 || index > 8) return;
    if (game.board[index] !== '' || playerSymbol !== game.currentPlayer) return;

    game.board[index] = playerSymbol;

    // Check victory
    if (checkWinner(game.board, playerSymbol)) {
      game.over = true;
      io.to(roomId).emit('boardUpdate', { board: game.board, currentPlayer: game.currentPlayer });
      io.to(roomId).emit('gameOver', playerSymbol);
      return;
    }

    // Check draw
    if (!game.board.includes('')) {
      game.over = true;
      io.to(roomId).emit('boardUpdate', { board: game.board, currentPlayer: game.currentPlayer });
      io.to(roomId).emit('gameOver', 'draw');
      return;
    }

    // Next turn
    game.currentPlayer = game.currentPlayer === 'X' ? 'O' : 'X';
    io.to(roomId).emit('boardUpdate', { board: game.board, currentPlayer: game.currentPlayer });
  });

  // Alias: keep for compatibility
  socket.on('replay', () => {
    socket.emit('findMatch');
  });

  // simple chat: message within room
  socket.on('chat', (text) => {
    const roomId = socket.roomId || Object.keys(games).find(r => games[r] && games[r].players && games[r].players.includes(socket.id));
    if (!roomId) return;
    const payload = { from: socket.pseudo || 'Anon', text };
    io.to(roomId).emit('chat', payload);
  });

  socket.on('disconnect', () => {
    if (waitingPlayer && waitingPlayer.id === socket.id) waitingPlayer = null;
    connected.delete(socket.id);
    emitConnected();

    const roomId = socket.roomId || Object.keys(games).find(r => games[r] && games[r].players && games[r].players.includes(socket.id));
    if (roomId) {
      const game = games[roomId];
      if (game && Array.isArray(game.players)) {
        const otherId = game.players.find(id => id !== socket.id);
        if (otherId) {
          const otherSocket = io.sockets.sockets.get(otherId);
          if (otherSocket) {
            otherSocket.roomId = null;
            otherSocket.emit('message', 'Ton adversaire a quitté la partie.');
          }
        }
      }
      delete games[roomId];
    }
  });
});

function checkWinner(board, player) {
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  return wins.some(combo => combo.every(i => board[i] === player));
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Serveur lancé sur http://localhost:${PORT}`));
// (stray code removed)