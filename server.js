const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const PORT = 3001;

const io = new Server(server, {
  cors: {
    origin: "http://localhost:5173",
    methods: ["GET", "POST"],
    credentials: true
  }
});

// --- COSTANTI ---
const RANKS       = ["J1", "Q1", "K1", "J2", "Q2", "K2", "J3", "Q3", "K3"];
const CHECKPOINTS = [2, 5, 8]; // indici di K1, K2, K3
const SUITS       = ["♠", "♥", "♦", "♣"];
const VALUES      = ["A", "2", "3", "4"];
const HAND_SIZE   = 5;
const SLOT_NAMES  = ["unus", "duo", "tres"];
const ROOM_TIMEOUT_MS = 30 * 60 * 1000; // 30 minuti

const waitingPlayer = new Map(); // id → socket
const rooms = new Map(); // roomId → roomData

// --- UTILITÀ ---

function shuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createDeck() {
  const deck = [];
  for (const value of VALUES) {
    for (const suit of SUITS) {
      deck.push({ value, suit, id: `${value}${suit}` });
    }
  }
  return shuffle(deck);
}

function drawCards(player, amount) {
  while (player.hand.length < amount && player.deck.length > 0) {
    player.hand.push(player.deck.pop());
  }
  if (player.hand.length < amount && player.discard.length > 0) {
    player.deck = shuffle(player.discard);
    player.discard = [];
    while (player.hand.length < amount && player.deck.length > 0) {
      player.hand.push(player.deck.pop());
    }
  }
}

function calculateNewRank(currentIndex, points) {
  let newIndex = currentIndex + points;

  // pavimento = checkpoint più alto già raggiunto
  let floor = 0;
  for (const cp of CHECKPOINTS) {
    if (currentIndex >= cp) floor = cp;
  }

  if (newIndex < floor) newIndex = floor;
  if (newIndex < 0)     newIndex = 0;
  if (newIndex > 8)     newIndex = 8;

  return newIndex;
}

function resolveBattle(playerAtk, playerDef) {
  const atkVal  = playerAtk.unus.value;
  const defVal  = playerDef.duo.value;
  const weakVal = playerDef.tres.value;

  if (defVal === weakVal) return 1;
  if (atkVal === weakVal) return 2;
  if (atkVal === defVal)  return -1;
  return 1;
}

function isValidChoice(choices, playerHand) {
  if (!choices || SLOT_NAMES.some(s => !choices[s])) return false;

  const validValues = new Set(VALUES);
  for (const slot of SLOT_NAMES) {
    if (!validValues.has(choices[slot].value)) return false;
  }

  const ids = SLOT_NAMES.map(s => choices[s].id);
  if (new Set(ids).size !== 3) return false;

  const handIds = new Set(playerHand.map(c => c.id));
  if (!ids.every(id => handIds.has(id))) return false;

  return true;
}

function scheduleRoomCleanup(roomId) {
  setTimeout(() => {
    const room = rooms.get(roomId);
    if (!room || Date.now() - room.lastActivity >= ROOM_TIMEOUT_MS) {
      console.log(`[room ${roomId}] eliminata per inattività`);
      io.to(roomId).emit('opponentDisconnected');
      rooms.delete(roomId);
    }
  }, ROOM_TIMEOUT_MS);
}

// --- SOCKET.IO ---
io.on('connection', (socket) => {
  console.log(`[+] connesso: ${socket.id}`);

  // --- JOINGAME: accoppiamento con un altro giocatore ---
  socket.on('joinGame', () => {
    const pending = [...waitingPlayer.values()].find(ws => ws.id !== socket.id);
    const pendingId = pending?.id;

    if (pendingId) {
      const roomId = `room_${pendingId}_${socket.id}`;
      const players = {
        [pendingId]: {
          id: pendingId,
          rank: 0,
          choices: null,
          deck: createDeck(),
          hand: [],
          discard: [],
          slots: { unus: null, duo: null, tres: null }
        },
        [socket.id]: {
          id: socket.id,
          rank: 0,
          choices: null,
          deck: createDeck(),
          hand: [],
          discard: [],
          slots: { unus: null, duo: null, tres: null }
        }
      };

      const roomData = {
        id: roomId,
        turn: 1,
        lastActivity: Date.now(),
        players
      };

      rooms.set(roomId, roomData);
      io.sockets.sockets.get(pendingId).join(roomId);
      socket.join(roomId);

      const p1 = players[pendingId];
      const p2 = players[socket.id];

      drawCards(p1, HAND_SIZE);
      drawCards(p2, HAND_SIZE);

      io.to(pendingId).emit('gameStart', {
        roomId,
        hand: p1.hand,
        deckCount: p1.deck.length,
        discardCount: p1.discard.length,
        slots: p1.slots,
        oppId: p2.id,
        oppState: {
          rank: p2.rank,
          slots: p2.slots,
          deckCount: p2.deck.length,
          discardCount: p2.discard.length
        }
      });

      io.to(socket.id).emit('gameStart', {
        roomId,
        hand: p2.hand,
        deckCount: p2.deck.length,
        discardCount: p2.discard.length,
        slots: p2.slots,
        oppId: p1.id,
        oppState: {
          rank: p1.rank,
          slots: p1.slots,
          deckCount: p1.deck.length,
          discardCount: p1.discard.length
        }
      });

      scheduleRoomCleanup(roomId);
      waitingPlayer.delete(pendingId);
    } else {
      waitingPlayer.set(socket.id, socket);
      socket.emit('waitingForOpponent');
    }
  });

  // --- playerMoveSlot: aggiornamento slot in tempo reale (non solo submit) ---
  socket.on('playerMoveSlot', ({ roomId, slot, cardId }) => {
    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players[socket.id];
    if (!player) return;

    const idxInHand = player.hand.findIndex(c => c.id === cardId);
    if (idxInHand === -1) return; // non è più in mano

    const oldCard = player.slots[slot];
    player.slots[slot] = player.hand[idxInHand];
    player.hand.splice(idxInHand, 1);

    if (oldCard) {
      player.hand.push(oldCard);
    }

    room.lastActivity = Date.now();

    const [p1, p2] = Object.values(room.players);
    const p1Data = {
      id: p1.id,
      rank: p1.rank,
      slots: p1.slots,
      deckCount: p1.deck.length,
      discardCount: p1.discard.length
    };
    const p2Data = {
      id: p2.id,
      rank: p2.rank,
      slots: p2.slots,
      deckCount: p2.deck.length,
      discardCount: p2.discard.length
    };

    const playerIsP1 = p1.id === socket.id;
    const oppData = playerIsP1 ? p2Data : p1Data;

    io.to(roomId).emit('updateTurnState', {
      self: {
        slots: player.slots,
        hand: player.hand,
        deckCount: player.deck.length,
        discardCount: player.discard.length,
        rank: player.rank
      },
      opp: oppData
    });
  });

  // --- submitTurn: conferma finale ---
  socket.on('submitTurn', ({ roomId, choices }) => {
    const room = rooms.get(roomId);
    if (!room) return;

    const player = room.players[socket.id];
    if (!player) return;

    if (!isValidChoice(choices, player.hand)) {
      socket.emit('invalidTurn', { message: 'Scelte non valide.' });
      return;
    }

    player.choices = choices;
    room.lastActivity = Date.now();

    const [p1, p2] = Object.values(room.players);
    if (!p1.choices || !p2.choices) return;

    const p1Points = resolveBattle(p1.choices, p2.choices);
    const p2Points = resolveBattle(p2.choices, p1.choices);

    for (const p of [p1, p2]) {
      const usedIds = new Set(SLOT_NAMES.map(s => p.choices[s].id));
      p.discard.push(...p.hand.filter(c => usedIds.has(c.id)));
      p.hand = p.hand.filter(c => !usedIds.has(c.id));
    }

    p1.rank = calculateNewRank(p1.rank, p1Points);
    p2.rank = calculateNewRank(p2.rank, p2Points);

    const result = {
      p1: {
        id: p1.id,
        choices: p1.choices,
        newRank: RANKS[p1.rank],
        points: p1Points,
        deckCount: p1.deck.length,
        discardCount: p1.discard.length
      },
      p2: {
        id: p2.id,
        choices: p2.choices,
        newRank: RANKS[p2.rank],
        points: p2Points,
        deckCount: p2.deck.length,
        discardCount: p2.discard.length
      },
      battleDetails: { p1Outcome: p1Points, p2Outcome: p2Points }
    };

    io.to(roomId).emit('turnResult', result);

    if (p1.rank === 8 || p2.rank === 8) {
      const winnerId = p1.rank === 8 ? p1.id : p2.id;
      io.to(roomId).emit('gameOver', { winner: winnerId });
      rooms.delete(roomId);
      return;
    }

    p1.choices = null;
    p2.choices = null;
    drawCards(p1, HAND_SIZE);
    drawCards(p2, HAND_SIZE);

    const p1Full = {
      id: p1.id,
      rank: p1.rank,
      slots: p1.slots,
      deckCount: p1.deck.length,
      discardCount: p1.discard.length,
      choices: null,
      hand: p1.hand
    };
    const p2Full = {
      id: p2.id,
      rank: p2.rank,
      slots: p2.slots,
      deckCount: p2.deck.length,
      discardCount: p2.discard.length,
      choices: null,
      hand: p2.hand
    };

    io.to(roomId).emit('newHand', p1Full);
    io.to(roomId).emit('newHand', p2Full);
    room.turn++;
  });

  // --- DISCONNECT ---
  socket.on('disconnect', () => {
    console.log(`[-] disconnesso: ${socket.id}`);
    waitingPlayer.delete(socket.id);

    for (const [roomId, room] of rooms.entries()) {
      if (room.players[socket.id]) {
        const otherId = Object.keys(room.players).find(id => id !== socket.id);
        if (otherId) {
          io.to(otherId).emit('opponentDisconnected');
        }
        rooms.delete(roomId);
        break;
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`UNUS DUO TRES → porta ${PORT}`);
});