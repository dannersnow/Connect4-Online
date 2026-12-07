const socket = io();

const lobby = document.querySelector('#lobby');
const gameScreen = document.querySelector('#game');
const gameOver = document.querySelector('#game-over');
const instructionsModal = document.querySelector('#instructions-modal');
const boardElement = document.querySelector('#board');
const nameInput = document.querySelector('#player-name');
const codeInput = document.querySelector('#room-code');
const toast = document.querySelector('#toast');
const roomCodeDisplay = document.querySelector('#room-code-display');
const playerOne = document.querySelector('#player-one');
const playerTwo = document.querySelector('#player-two');
const playerOneName = document.querySelector('#player-one-name');
const playerTwoName = document.querySelector('#player-two-name');
const turnStatus = document.querySelector('#turn-status');
const moveCounter = document.querySelector('#move-counter');
const leaderboard = document.querySelector('#leaderboard');
const leaderboardModal = document.querySelector('#leaderboard-modal');
const leaderboardModalContent = document.querySelector('#leaderboard-modal-content');
const resultTitle = document.querySelector('#result-title');
const resultSubtitle = document.querySelector('#result-subtitle');
const resultToken = document.querySelector('#result-token');
const themeToggleLobby = document.querySelector('#theme-toggle-lobby');
const themeToggleGame = document.querySelector('#theme-toggle-game');
const soundToggleLobby = document.querySelector('#sound-toggle-lobby');
const soundToggleGame = document.querySelector('#sound-toggle-game');
const chatForm = document.querySelector('#chat-form');
const chatInput = document.querySelector('#chat-input');
const chatMessages = document.querySelector('#chat-messages');

const boardCells = Array.from({ length: 42 }, (_, index) => {
  const cell = document.createElement('button');
  cell.type = 'button';
  cell.className = 'cell';
  cell.setAttribute('role', 'gridcell');
  cell.dataset.column = String(index % 7);
  cell.addEventListener('click', () =>
    socket.emit('make-move', { column: Number(cell.dataset.column) })
  );
  boardElement.appendChild(cell);
  return cell;
});

boardElement.addEventListener('mouseover', (event) => { 
  const cell = event.target.closest('.cell');

  if (!cell || !boardElement.contains(cell)) return;

  hoveredColumn = Number(cell.dataset.column);
  updateHoverPreview(hoveredColumn);
});

boardElement.addEventListener('mouseleave', () => { 
  hoveredColumn = null;
  updateHoverPreview(null);
});

let playerName = '';
let roomCode = '';
let currentRoom = null;
let hoveredColumn = null; 
let soundEnabled = localStorage.getItem('soundEnabled') !== 'false';
let previousMoveCount = 0;
let previousGameStatus = 'waiting';
let audioContext = null;

function showToast(message) {
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.add('hidden'), 2600);
}

function playSound(frequency, duration, type = 'sine') {
  if (!soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioContext) {
      audioContext = new AudioContextClass();
    }
    if (audioContext.state === 'suspended') {
      audioContext.resume().catch(() => {});
    }
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    oscillator.type = type;
    oscillator.frequency.value = frequency;
    const currentTime = audioContext.currentTime;
    gainNode.gain.setValueAtTime(0.15, currentTime);
    gainNode.gain.exponentialRampToValueAtTime(
      0.01, currentTime + duration
    );

    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    oscillator.onended = () => {
      oscillator.disconnect();
      gainNode.disconnect();
    };
    
    oscillator.start(currentTime);
    oscillator.stop(currentTime + duration);
  } catch (error) {
    console.warn('Sound playback failed:', error);
  }
}

function playDropSound() {
  playSound(350, 0.12, 'triangle');
}

function playWinSound() {
  playSound(523, 0.15);
  setTimeout(() => playSound(659, 0.15), 150);
  setTimeout(() => playSound(784, 0.3), 300);
}

function playDrawSound() {
  playSound(300, 0.2);
  setTimeout(() => playSound(250, 0.3), 200);
}

function updateTheme(isDarkMode) {
  document.body.classList.toggle('dark-mode', isDarkMode);

  const buttonText = isDarkMode ? 'Light Mode' : 'Dark Mode';

  themeToggleLobby.textContent = buttonText;
  themeToggleGame.textContent = buttonText;
  localStorage.setItem('darkMode', isDarkMode);
}

function updateSoundButtons() {
  const buttonText = soundEnabled ? 'Sound On' : 'Sound Off';
  soundToggleLobby.textContent = buttonText;
  soundToggleGame.textContent = buttonText;
}

function toggleSound() {
  soundEnabled = !soundEnabled;
  localStorage.setItem('soundEnabled', soundEnabled);
  updateSoundButtons();
}

soundToggleLobby.addEventListener('click', toggleSound);
soundToggleGame.addEventListener('click', toggleSound);

themeToggleLobby.addEventListener('click', () => {
  updateTheme(!document.body.classList.contains('dark-mode'));
});

themeToggleGame.addEventListener('click', () => {
  updateTheme(!document.body.classList.contains('dark-mode'));
});

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

async function createRoom() {
  playerName = nameInput.value.trim();
  if (!playerName) return showToast('Enter a player name.');
  try {
    const data = await api('/api/rooms', {
      method: 'POST',
      body: JSON.stringify({ name: playerName }),
    });
    roomCode = data.code;
    enterGame();
    socket.emit('join-room', { code: roomCode, name: playerName });
  } catch (error) {
    showToast(error.message);
  }
}

async function joinRoom() {
  playerName = nameInput.value.trim();
  roomCode = codeInput.value.trim().toUpperCase();
  if (!playerName) return showToast('Enter a player name.');
  if (!roomCode) return showToast('Enter a room code.');
  try {
    const data = await api(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
      method: 'POST',
      body: JSON.stringify({ name: playerName }),
    });
    roomCode = data.code;
    enterGame();
    socket.emit('join-room', { code: roomCode, name: playerName });
  } catch (error) {
    showToast(error.message);
  }
}

function enterGame() {
  lobby.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  gameOver.classList.add('hidden');
  roomCodeDisplay.textContent = roomCode;
}

function leaveGame() {
  socket.emit('leave-room');
  currentRoom = null;
  gameOver.classList.add('hidden');
  gameScreen.classList.add('hidden');
  lobby.classList.remove('hidden');
  loadLeaderboard();
}

function renderRoom(room) {
  currentRoom = room;
  if (room.game.moveCount > previousMoveCount) {
    previousMoveCount = 0;
  }
  const newMove = room.game.moveCount > previousMoveCount;
  const gameEnded = room.game.status !== 'playing' && previousGameStatus === 'playing';
  const gameWasDraw = room.game.status === 'draw';
  previousMoveCount = room.game.moveCount;
  previousGameStatus = room.game.status;
  roomCode = room.code;
  roomCodeDisplay.textContent = room.code;

  const p1 = room.players.find((player) => player.playerNumber === 1);
  const p2 = room.players.find((player) => player.playerNumber === 2);
  playerOneName.textContent = p1 ? p1.name : 'Waiting...';
  playerTwoName.textContent = p2 ? p2.name : 'Waiting...';
  playerOne.classList.toggle(
    'active',
    room.game.currentPlayer === 1 && room.game.status === 'playing'
  );
  playerTwo.classList.toggle(
    'active',
    room.game.currentPlayer === 2 && room.game.status === 'playing'
  );

  renderBoard(room.game);
  updateTurnStatus(room);
  moveCounter.textContent = `Moves: ${room.game.moveCount}`;
  if (room.game.status !== 'playing') showGameOver(room);
  else gameOver.classList.add('hidden');

  if (newMove) {
    setTimeout(playDropSound, 0);
  }
  if (gameEnded) {
    if (gameWasDraw) {
      setTimeout(playDrawSound, 0);
    } else {
      setTimeout(playWinSound, 0);
    }
  }
}

function renderBoard(game) {
  const winningCells = new Set(
    game.winningCells.map(([row, column]) => `${row}:${column}`)
  );

  for (let row = 0; row < 6; row += 1) {
    for (let column = 0; column < 7; column += 1) {
      const cell = boardCells[row * 7 + column];
      const value = game.board[row][column];
      cell.className = 'cell';
      if (value) {
        cell.classList.add(value === 1 ? 'red' : 'yellow');
      }
      if (winningCells.has(`${row}:${column}`)) {
        cell.classList.add('winning');
      }
    }
  }
  updateHoverPreview(hoveredColumn); 
}


function updateHoverPreview(column) { 
  boardCells.forEach((cell) => {
    cell.classList.remove('preview-red', 'preview-yellow');
  });

  if (
    column === null ||
     !currentRoom || 
     currentRoom.game.status !== 'playing'
  ) {
    return;
  }
  const localPlayer = currentRoom.players.find(
    (player) => player.name === playerName
  );

  if (
    !localPlayer || currentRoom.game.currentPlayer !== localPlayer.playerNumber
  ) {
    return;
  }

  for (let row = 5; row >= 0; row -= 1) {
    if (currentRoom.game.board[row][column] === null) {
      const cell = boardCells[row * 7 + column];
      
      const previewClass = localPlayer.playerNumber === 1
        ? 'preview-red'
        : 'preview-yellow';

      cell.classList.add(previewClass);
      return;
    }
  }
}

function updateTurnStatus(room) {
  const p1 = room.players.find((player) => player.playerNumber === 1);
  const p2 = room.players.find((player) => player.playerNumber === 2);
  if (room.players.length < 2) {
    turnStatus.textContent = 'Waiting for Player 2...';
  } else if (room.game.status === 'playing') {
    const active = room.game.currentPlayer === 1 ? p1 : p2;
    turnStatus.textContent = active ? `${active.name}'s turn` : 'Your turn';
  }
}

function showGameOver(room) {
  if (room.game.status === 'draw') {
    resultTitle.textContent = "It's a draw!";
    resultSubtitle.textContent = 'That board was a perfect standoff.';
    resultToken.className = 'result-token draw';
  } else {
    const winner = room.players.find(
      (player) => player.playerNumber === room.game.winner
    );
    resultTitle.textContent = `${winner ? winner.name : 'Player'} wins!`;
    resultSubtitle.textContent = 'Four in a row. Nice work.';
    resultToken.className = `result-token ${
      room.game.winner === 1 ? 'red' : 'yellow'
    }`;
  }
  gameOver.classList.remove('hidden');
  loadLeaderboard();
}

async function loadLeaderboard() {
  try {
    const response = await fetch('/api/leaderboard');
    if (!response.ok) throw new Error('Leaderboard unavailable.');
    const rows = await response.json();

    if (!rows.length) {
      const emptyMessage = '<p class="muted">No games played yet.</p>';
      leaderboard.innerHTML = emptyMessage;
      leaderboardModalContent.innerHTML = emptyMessage;
      return;
    }

    const leaderboardHTML = rows.map( (row, index) => 
      `<div class="leaderboard-row">
        <span class="rank">${index + 1}</span>
        <strong>${escapeHtml(row.name)}</strong>
        <span>
          ${row.wins} W 
          <small style="margin-right: 5px;">${row.losses} L</small>
          <small style="margin-right: 5px;">${row.draws} D</small>
          <small>/ ${row.games} games</small>
        </span>
      </div>` ).join('');

    leaderboard.innerHTML = leaderboardHTML;
    leaderboardModalContent.innerHTML = leaderboardHTML;
  } catch (_error) {
    const errorMessage = '<p class="muted">Leaderboard unavailable.</p>';
    leaderboard.innerHTML = errorMessage;
    leaderboardModalContent.innerHTML = errorMessage;
  }
}

function escapeHtml(value) {
  const element = document.createElement('div');
  element.textContent = value;
  return element.innerHTML;
}
document.querySelector('#how-to-play').addEventListener('click', () => {
  instructionsModal.classList.remove('hidden');
});
document.querySelector('#how-to-play-game').addEventListener('click', () => {
  instructionsModal.classList.remove('hidden');
});
document.querySelector('#close-instructions').addEventListener('click', () => {
  instructionsModal.classList.add('hidden');
});
document.querySelector('#create-room').addEventListener('click', createRoom);
document.querySelector('#join-room').addEventListener('click', joinRoom);

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const message = chatInput.value.trim();
  if (!message) return;
  socket.emit('send-chat-message', message);
  chatInput.value = '';
});

document.querySelector('#leave-game').addEventListener('click', leaveGame);
document.querySelector('#return-lobby').addEventListener('click', leaveGame);
document.querySelector('#copy-code').addEventListener('click', async () => {
  await navigator.clipboard.writeText(roomCode);
  showToast('Room code copied.');
});
document.querySelector('#play-again').addEventListener('click', () => {
  socket.emit('play-again');
  gameOver.classList.add('hidden');
});
document.querySelector('#show-leaderboard').addEventListener('click', () => {
  leaderboardModal.classList.remove('hidden');
  loadLeaderboard();
});
document.querySelector('#close-leaderboard').addEventListener('click', () => {
  leaderboardModal.classList.add('hidden');
});

nameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') createRoom();
});
codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase();
});
codeInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') joinRoom();
});

socket.on('room-update', renderRoom);
socket.on('game-start', renderRoom);
socket.on('game-update', renderRoom);
socket.on('chat-message', ({ name, message }) => {
  const messageElement = document.createElement('p');
  const nameElement = document.createElement('strong');
  nameElement.textContent = `${name}: `;
  messageElement.append(nameElement, document.createTextNode(message));
  chatMessages.querySelector('.muted')?.remove();
  chatMessages.appendChild(messageElement);
  chatMessages.scrollTop = chatMessages.scrollHeight;
});
socket.on('room-error', (message) => showToast(message));
socket.on('move-error', (message) => showToast(message));

loadLeaderboard();

updateTheme(localStorage.getItem('darkMode') === 'true');
updateSoundButtons();
