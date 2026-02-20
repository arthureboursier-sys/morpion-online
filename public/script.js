const socket = io();

let role = ''; // 'X' or 'O' (multiplayer)
let board = ['', '', '', '', '', '', '', '', ''];
let previousBoard = board.slice();
const TEST_MODE = window.location.search.indexOf('test=1') !== -1;
let currentPlayer = 'X';
let botMode = false;
let gameLocked = false;
let botDifficulty = 'medium';

const boardDiv = document.getElementById('board');
const messageDiv = document.getElementById('message');
const playerInfoEl = document.getElementById('playerInfo');
const localScoreEl = document.getElementById('localScore');
const onlineScoreEl = document.getElementById('onlineScore');
const historyListEl = document.getElementById('historyList');
const soundToggleBtn = document.getElementById('soundToggle');

function loadStats(){
  const raw = localStorage.getItem('morpion_stats');
  if(raw) return JSON.parse(raw);
  const init = { bot:{wins:0,losses:0,draws:0}, online:{wins:0,losses:0,draws:0}, history:[], soundOn:true, avatar:'🤖', pseudo:'' };
  localStorage.setItem('morpion_stats', JSON.stringify(init));
  return init;
}
function saveStats(s){ localStorage.setItem('morpion_stats', JSON.stringify(s)); }
let stats = loadStats();
function refreshScoreUI(){
  if(localScoreEl) localScoreEl.innerText = `Bot — Vic: ${stats.bot.wins} | Def: ${stats.bot.losses} | Nuls: ${stats.bot.draws}`;
  if(onlineScoreEl) onlineScoreEl.innerText = `En ligne — Vic: ${stats.online.wins} | Def: ${stats.online.losses} | Nuls: ${stats.online.draws}`;
  if(historyListEl){
    historyListEl.innerHTML = '';
    (stats.history||[]).slice().reverse().slice(0,5).forEach(h => {
      const li = document.createElement('li');
      li.innerText = `${h.date} — ${h.mode} — ${h.result}${h.opponent? ' - '+h.opponent : ''}`;
      historyListEl.appendChild(li);
    });
  }
  if(soundToggleBtn) soundToggleBtn.innerText = `Son: ${stats.soundOn? 'On':'Off'}`;
}
refreshScoreUI();
function toggleSound(){ stats.soundOn = !stats.soundOn; saveStats(stats); refreshScoreUI(); }
if(soundToggleBtn) soundToggleBtn.onclick = toggleSound;
if(TEST_MODE){ stats.soundOn = false; saveStats(stats); }

// Simple WebAudio-based sound manager (no external files required)
const Sound = (function(){
  let ctx = null;
  function getCtx(){ if(!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)(); return ctx; }
  function playTone(freq, type='sine', duration=0.08, gain=0.08){
    try{
      const c = getCtx();
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type; o.frequency.value = freq;
      g.gain.value = gain;
      o.connect(g); g.connect(c.destination);
      o.start(); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duration);
      o.stop(c.currentTime + duration + 0.02);
    }catch(e){ /* ignore */ }
  }
  return {
    move: () => playTone(880, 'sine', 0.06, 0.03),
    win: () => { playTone(1320, 'sine', 0.18, 0.09); setTimeout(()=>playTone(990,'sine',0.12,0.06),120); },
    lose: () => { playTone(240,'sine',0.18,0.08); setTimeout(()=>playTone(180,'sine',0.12,0.06),120); },
    draw: () => { playTone(520,'sine',0.12,0.06); }
  };
})();

// Join multiplayer queue
function joinGame() {
  const pseudo = document.getElementById('pseudo').value;
  if (!pseudo) return alert('Entre ton pseudo !');
  const avatar = document.getElementById('avatar') ? document.getElementById('avatar').value : stats.avatar || '🤖';
  stats.pseudo = pseudo; stats.avatar = avatar; saveStats(stats); refreshScoreUI();
  socket.emit('join', pseudo);
  document.getElementById('login').style.display = 'none';
  botMode = false;
  messageDiv.innerText = 'En attente d\'un adversaire...';
  // reset UI
  const ti = document.getElementById('turnIndicator'); if(ti) ti.innerText = 'En attente...';
}

// Start bot mode
function startBotMode() {
  botMode = true;
  role = 'X';
  board = ['', '', '', '', '', '', '', '', ''];
  currentPlayer = 'X';
  gameLocked = false;
  const sel = document.getElementById('botDifficulty');
  if (sel) botDifficulty = sel.value || 'medium';
  messageDiv.innerText = 'Mode Bot (' + botDifficulty + ') — A toi !';
  renderBoard();
}

// Replay / search new match
function replay() {
  if (botMode) {
    // reset local
    board = ['', '', '', '', '', '', '', '', ''];
    currentPlayer = 'X';
    gameLocked = false;
    messageDiv.innerText = 'Mode Bot (' + botDifficulty + ') — A toi !';
    renderBoard();
    return;
  }

  // multiplayer: ask server to find a match
  socket.emit('findMatch');
  board = ['', '', '', '', '', '', '', '', ''];
  currentPlayer = 'X';
  gameLocked = false;
  role = '';
  renderBoard();
  messageDiv.innerText = "En attente d'un adversaire...";
  // reset indicators
  const ti = document.getElementById('turnIndicator'); if(ti) ti.innerText = 'En attente...';
}

// Render board
function renderBoard() {
  boardDiv.innerHTML = '';
  board.forEach((cell, i) => {
    const div = document.createElement('div');
    div.className = 'cell';
    if (cell) div.classList.add(cell);
    div.innerText = cell;
    div.onclick = () => handleMove(i);
    boardDiv.appendChild(div);
  });
}

// Handle a move (local bot or send to server)
function handleMove(index) {
  if (gameLocked) return;
  if (botMode) {
    if (board[index] !== '' || currentPlayer !== 'X') return;
    board[index] = 'X';
    renderBoard();
      if (stats.soundOn) Sound.move();
    if (isWinner(board, 'X')) { messageDiv.innerText = 'Tu gagnes 🏆'; gameLocked = true; checkWinnerBoard(board, 'X'); return; }
    if (!board.includes('')) { messageDiv.innerText = 'Match nul 🤝'; gameLocked = true; return; }
    currentPlayer = 'O';
    botMove();
  } else {
    // multiplayer
    if (role === '') return;
    if (role !== currentPlayer) { messageDiv.innerText = "Ce n\'est pas ton tour"; return; }
    if (board[index] !== '') return;
    socket.emit('move', index);
      if (stats.soundOn) Sound.move();
  }
}

// Bot play
function botMove() {
  messageDiv.innerText = 'Le bot réfléchit...';
  showBotThinking(true);
  // variable delay by difficulty to appear natural
  let base = 300;
  if (botDifficulty === 'easy') base = 180 + Math.random()*220;
  if (botDifficulty === 'medium') base = 380 + Math.random()*320;
  if (botDifficulty === 'hard') base = 700 + Math.random()*900;
  setTimeout(() => {
    const idx = pickBotMove(board.slice(), 'O', botDifficulty);
    if (idx != null) board[idx] = 'O';
    renderBoard();
      if (stats.soundOn) Sound.move();
    if (isWinner(board, 'O')) { messageDiv.innerText = 'Le bot gagne 😢'; gameLocked = true; checkWinnerBoard(board, 'O'); if(stats.soundOn) Sound.lose(); return; }
    if (!board.includes('')) { messageDiv.innerText = 'Match nul 🤝'; gameLocked = true; return; }
    currentPlayer = 'X';
    messageDiv.innerText = 'A toi !';
    showBotThinking(false);
  }, base);
}

// Minimax (pure)
function minimax(newBoard, player) {
  const avail = newBoard.map((v,i)=>v===''?i:null).filter(v=>v!==null);
  if (isWinner(newBoard, 'X')) return { score: -10 };
  if (isWinner(newBoard, 'O')) return { score: 10 };
  if (avail.length === 0) return { score: 0 };

  const moves = [];
  for (let i = 0; i < avail.length; i++) {
    const move = {};
    move.index = avail[i];
    newBoard[avail[i]] = player;
    const result = player === 'O' ? minimax(newBoard, 'X') : minimax(newBoard, 'O');
    move.score = result.score;
    newBoard[avail[i]] = '';
    moves.push(move);
  }

  let bestMove = null;
  if (player === 'O') {
    let bestScore = -Infinity;
    moves.forEach(m => { if (m.score > bestScore) { bestScore = m.score; bestMove = m; } });
  } else {
    let bestScore = Infinity;
    moves.forEach(m => { if (m.score < bestScore) { bestScore = m.score; bestMove = m; } });
  }
  return bestMove;
}

function isWinner(b, p) {
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  return wins.some(c => c.every(i => b[i] === p));
}

// Highlight winning combo in DOM
function checkWinnerBoard(b, p) {
  const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const combo of wins) {
    if (combo.every(i => b[i] === p)) {
      const cells = document.querySelectorAll('.cell');
      combo.forEach(i => { if (cells[i]) cells[i].classList.add('winner'); });
      return true;
    }
  }
  return false;
}

// Bot move chooser by difficulty
function pickBotMove(boardState, player, difficulty) {
  const avail = boardState.map((v,i)=>v===''?i:null).filter(v=>v!==null);
  if (avail.length === 0) return null;
  if (difficulty === 'easy') return avail[Math.floor(Math.random()*avail.length)];
  if (difficulty === 'medium') {
    const win = findImmediateMove(boardState, player);
    if (win != null) return win;
    const block = findImmediateMove(boardState, player === 'O' ? 'X' : 'O');
    if (block != null) return block;
    return avail[Math.floor(Math.random()*avail.length)];
  }
  // hard
  const best = minimax(boardState, player);
  return best ? best.index : null;
}

function findImmediateMove(boardState, player) {
  for (let i = 0; i < boardState.length; i++) {
    if (boardState[i] === '') {
      boardState[i] = player;
      const ok = isWinner(boardState, player);
      boardState[i] = '';
      if (ok) return i;
    }
  }
  return null;
}

// Socket handlers
socket.on('playerRole', (r) => {
  role = r;
  if(playerInfoEl) playerInfoEl.innerText = 'Tu es : ' + role;
  // update turn indicator
  const ti = document.getElementById('turnIndicator');
  if(ti) ti.innerText = (role === currentPlayer) ? "À ton tour" : "En attente...";
});

socket.on('playersInfo', (info) => {
  // info: { X: { pseudo }, O: { pseudo } }
  const myRole = role;
  const mine = myRole ? (info[myRole] || {}) : { pseudo: stats.pseudo || '' };
  const opp = myRole ? (info[ myRole === 'X' ? 'O' : 'X' ] || {}) : {};
  if(playerInfoEl) playerInfoEl.innerText = `${mine.pseudo || stats.pseudo || ''} ${stats.avatar || ''} — vs — ${opp.pseudo || ''}`;
});

socket.on('message', (text) => {
  messageDiv.innerText = text;
});

// connected list
socket.on('connectedList', (arr) => {
  const el = document.getElementById('connectedList');
  if(!el) return;
  el.innerHTML = '';
  arr.forEach(it => {
    const li = document.createElement('li'); li.innerText = it.pseudo || it.id; el.appendChild(li);
  });
});

// chat messages
socket.on('chat', (p) => {
  const box = document.getElementById('chatBox');
  if(!box) return;
  const d = document.createElement('div'); d.style.padding='6px'; d.style.borderBottom='1px solid rgba(255,255,255,0.02)';
  d.innerText = `${p.from}: ${p.text}`;
  box.appendChild(d); box.scrollTop = box.scrollHeight;
});

socket.on('boardUpdate', (data) => {
  if (Array.isArray(data)) {
    board = data;
  } else {
    board = data.board;
    currentPlayer = data.currentPlayer;
  }
  // detect changed cell to animate + play sound
  const changedIndex = board.findIndex((v,i)=> v !== previousBoard[i]);
  renderBoard();
  if (changedIndex !== -1) {
    const cellEl = boardDiv.children[changedIndex];
    if (cellEl) {
      cellEl.classList.add('pop-effect');
      setTimeout(()=>cellEl.classList.remove('pop-effect'), 220);
    }
    // If opponent played, play sound (role exists and board[changedIndex] !== role)
    if (!botMode && role && board[changedIndex] !== role && stats.soundOn) Sound.move();
  }
  previousBoard = board.slice();
  if (!botMode && role) {
    if (gameLocked) return;
    const ti = document.getElementById('turnIndicator');
    if(ti) ti.innerText = (currentPlayer === role) ? 'À ton tour' : 'À l\'adversaire...';
    if (currentPlayer === role) messageDiv.innerText = 'Adversaire trouvé ! À toi de jouer !';
    else messageDiv.innerText = 'Adversaire trouvé ! À l\'adversaire...';
  }
});

socket.on('gameOver', (winner) => {
  gameLocked = true;
  if (winner === 'draw') messageDiv.innerText = 'Match nul 🤝';
  else if (winner === role) messageDiv.innerText = 'Tu gagnes 🏆';
  else messageDiv.innerText = 'Tu perds 😢';
  // block board and highlight
  document.querySelectorAll('.cell').forEach(c => c.onclick = null);
    if (stats.soundOn) {
      if (winner === 'draw') Sound.draw();
      else if (winner === role) Sound.win();
      else Sound.lose();
    }
  if (winner !== 'draw') checkWinnerBoard(board, winner);
  // add brief body flash
  document.body.classList.add('win-flash');
  setTimeout(()=>document.body.classList.remove('win-flash'), 800);
    // Update stats & history
    const mode = botMode ? 'Bot' : 'Online';
    let result = '';
    if (winner === 'draw') { result = 'Nul'; stats[ mode === 'Bot' ? 'bot' : 'online' ].draws += 1; }
    else if (winner === role) { result = 'Victoire'; stats[ mode === 'Bot' ? 'bot' : 'online' ].wins += 1; }
    else { result = 'Défaite'; stats[ mode === 'Bot' ? 'bot' : 'online' ].losses += 1; }
    stats.history = stats.history || [];
    const opponent = playerInfoEl ? (playerInfoEl.innerText.split('—')[1]||'').trim() : '';
    stats.history.push({ date: new Date().toLocaleString(), mode, result, opponent });
    if (stats.history.length > 50) stats.history.shift();
    saveStats(stats); refreshScoreUI();
    // small visual pop on the winning cells
    const cells = document.querySelectorAll('.cell');
    cells.forEach(c => c.classList.add('shake'));
    setTimeout(()=>cells.forEach(c=>c.classList.remove('shake')), 700);
});

  // Particles init
  function initParticles(){
    if(window.particlesJS){
      particlesJS('particles-js', {
        particles: {
          number: { value: 60 },
          color: { value: ["#00f5ff","#ff3bd4","#7a2eff"] },
          shape: { type: 'circle' },
          opacity: { value: 0.6 },
          size: { value: 2, random: true },
          move: { enable: true, speed: 1.6, direction: 'none', random: true, out_mode: 'out' }
        },
        interactivity: { detect_on: 'canvas', events: { onhover: { enable: false }, onclick: { enable: false } } },
        retina_detect: true
      });
    }
  }
  if(!TEST_MODE) initParticles();

  // Bot thinking animation helpers
  let thinkInterval = null;
  function showBotThinking(on){
    const wrap = document.getElementById('botThinking');
    const fill = document.getElementById('thinkFill');
    if(!wrap || !fill) return;
    if(on){
      wrap.style.display = 'flex';
      let p = 0;
      fill.style.width = '0%';
      thinkInterval = setInterval(()=>{
        p = Math.min(100, p + (Math.random()*12));
        fill.style.width = p + '%';
      }, 160);
    } else {
      clearInterval(thinkInterval); thinkInterval = null;
      fill.style.width = '0%'; wrap.style.display = 'none';
    }
  }

// init
renderBoard();

// Chat send wiring (button + Enter)
function sendChat(){
  const input = document.getElementById('chatInput');
  if(!input) return;
  const text = input.value.trim();
  if(!text) return;
  const from = stats.pseudo || input.getAttribute('data-default') || 'Moi';
  socket.emit('chat', text);
  // append locally
  const box = document.getElementById('chatBox');
  if(box){
    const d = document.createElement('div'); d.className='chat-me'; d.style.padding='6px'; d.style.textAlign='right'; d.innerText = `${from}: ${text}`;
    box.appendChild(d); box.scrollTop = box.scrollHeight;
  }
  input.value = '';
}

const chatBtn = document.getElementById('chatSend');
const chatInput = document.getElementById('chatInput');
if(chatBtn) chatBtn.onclick = sendChat;
if(chatInput) chatInput.addEventListener('keydown', (e)=>{ if(e.key === 'Enter'){ e.preventDefault(); sendChat(); } });