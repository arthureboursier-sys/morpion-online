const io = require('socket.io-client');

const url = process.env.URL || 'http://localhost:3002';

function makeClient(name){
  const socket = io(url, { reconnectionDelay: 0, forceNew: true });
  socket.on('connect', () => console.log(`${name} connected`));
  socket.on('message', m => console.log(`${name} message:`, m));
  socket.on('playerRole', r => console.log(`${name} role:`, r));
  socket.on('playersInfo', info => console.log(`${name} playersInfo:`, info));
  socket.on('boardUpdate', b => console.log(`${name} boardUpdate:`, JSON.stringify(b)));
  socket.on('gameOver', w => console.log(`${name} gameOver:`, w));
  return socket;
}

(async function(){
  const a = makeClient('A');
  const b = makeClient('B');

  await new Promise(res => setTimeout(res, 800));
  a.emit('join', 'Alice');
  await new Promise(res => setTimeout(res, 200));
  b.emit('join', 'Bob');

  // Wait for match
  await new Promise(res => setTimeout(res, 1000));

  // Play a few moves
  a.emit('move', 0);
  await new Promise(res => setTimeout(res, 200));
  b.emit('move', 1);
  await new Promise(res => setTimeout(res, 200));
  a.emit('move', 4);
  await new Promise(res => setTimeout(res, 200));
  b.emit('move', 2);
  await new Promise(res => setTimeout(res, 200));
  a.emit('move', 8); // A should win (0,4,8)

  // Give server time to emit events
  await new Promise(res => setTimeout(res, 1000));
  a.disconnect(); b.disconnect();
  process.exit(0);
})();