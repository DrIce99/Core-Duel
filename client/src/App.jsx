import React, { useState, useEffect, useRef, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import io from 'socket.io-client';

const socket = io('http://localhost:3001');

const RANKS       = ["J1","Q1","K1","J2","Q2","K2","J3","Q3","K3"];
const CHECKPOINTS = [2, 5, 8];

// Colori condivisi tra BodyMap e bordi slot
const SLOT_COLORS = {
  unus: '#e74c3c',  // rosso  – ATK
  duo:  '#3498db',  // blu    – DEF
  tres: '#f1c40f',  // giallo – WEAK
};

const delay   = (ms) => new Promise(r => setTimeout(r, ms));
const playSfx = (t)  => console.log('SFX:', t);

// ─────────────────────────────────────────────────
// BodyMap – colori degli slot rispecchiano i bordi
// ─────────────────────────────────────────────────
const BodyMap = ({ highlight }) => {
  const s = (part) => ({
    fill:       highlight === part ? SLOT_COLORS[part] : '#1a1a2e',
    filter:     highlight === part ? `drop-shadow(0 0 9px ${SLOT_COLORS[part]})` : 'none',
    transition: 'all 0.4s',
  });
  return (
    <svg width="72" height="128" viewBox="0 0 100 160">
      <rect x="35" y="4"   width="30" height="30" rx="5" style={s('unus')} />
      <rect x="24" y="40"  width="52" height="55" rx="5" style={s('duo')}  />
      <rect x="4"  y="42"  width="16" height="45" rx="4" style={s('tres')} />
      <rect x="80" y="42"  width="16" height="45" rx="4" style={s('tres')} />
      <rect x="30" y="100" width="16" height="50" rx="4" style={s('tres')} />
      <rect x="54" y="100" width="16" height="50" rx="4" style={s('tres')} />
    </svg>
  );
};

// ─────────────────────────────────────────────────
// Card
// ─────────────────────────────────────────────────
const Card = ({ data, onDragStart, onDragEnd, onClick, isMini, faceDown, disabled }) => {
  if (!data) return null;
  const w = isMini ? 52 : 76;
  const h = isMini ? 74 : 110;

  if (faceDown) return (
    <div style={{
      width: w, height: h, flexShrink: 0,
      background: 'linear-gradient(135deg,#1a1a2e,#16213e)',
      borderRadius: 7, border: '2px solid #2a2a4a',
      boxShadow: '0 4px 12px rgba(0,0,0,.6)',
    }}/>
  );

  const isRed = data.suit === '♥' || data.suit === '♦';
  return (
    <motion.div
      draggable={!disabled && !!onDragStart}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      whileHover={!disabled ? { y: -7, scale: 1.06 } : {}}
      whileTap={!disabled   ? { scale: 0.94 }        : {}}
      onClick={(e) => { e.stopPropagation(); !disabled && onClick?.(); }}
      style={{
        width: w, height: h, backgroundColor: '#fefefe', borderRadius: 7,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        padding: '5px 6px', color: isRed ? '#c0392b' : '#1a1a1a',
        boxShadow: '0 4px 16px rgba(0,0,0,.55)',
        cursor: disabled ? 'default' : onDragStart ? 'grab' : 'pointer',
        border: '1px solid #ddd', userSelect: 'none', flexShrink: 0,
      }}
    >
      <span style={{ fontSize: isMini?10:13, fontWeight: 700, lineHeight: 1 }}>{data.value}</span>
      <span style={{ fontSize: isMini?19:25, alignSelf: 'center',  lineHeight: 1 }}>{data.suit}</span>
      <span style={{ fontSize: isMini?10:13, fontWeight: 700, transform: 'rotate(180deg)', display: 'block', lineHeight: 1 }}>{data.value}</span>
    </motion.div>
  );
};

// ─────────────────────────────────────────────────
// CardSlot – bordo colorato coerente con BodyMap
// ─────────────────────────────────────────────────
const CardSlot = ({ slotName, card, onDrop, onRemove, onSlotDragStart, onSlotDragEnd, label, disabled, isBeingDragged }) => {
  const [over, setOver] = useState(false);
  const color   = SLOT_COLORS[slotName];
  const hasCard = card && !isBeingDragged;

  return (
    <div style={{ textAlign: 'center' }}>
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(false); }}
        onDrop={(e) => { setOver(false); onDrop(e); }}
        style={{
          width: 82, height: 116,
          border: `2px ${hasCard || over ? 'solid' : 'dashed'} ${over ? color : hasCard ? color : '#252540'}`,
          borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: over ? `${color}18` : '#0b0b16',
          boxShadow: over ? `0 0 16px ${color}44` : hasCard ? `0 0 8px ${color}22` : 'none',
          transition: 'border-color .2s, background .2s, box-shadow .2s',
        }}
      >
        {hasCard
          ? <Card data={card} disabled={disabled}
              onDragStart={!disabled ? onSlotDragStart : null}
              onDragEnd={onSlotDragEnd}
              onClick={!disabled ? () => onRemove(slotName) : null}
            />
          : <span style={{ fontSize: 9, color: over ? color : '#252540', letterSpacing: 1 }}>
              {slotName.toUpperCase()}
            </span>
        }
      </div>
      <div style={{ marginTop: 5, fontSize: 10, color, letterSpacing: 2, fontWeight: 600 }}>{label}</div>
    </div>
  );
};

// ─────────────────────────────────────────────────
// RankDisplay – nodi + card stack J/Q/K per ogni tier
// ─────────────────────────────────────────────────
const RankDisplay = ({ currentRankIndex, color, label }) => (
  <div>
    <div style={{ fontSize: 9, color: '#404060', letterSpacing: 2, marginBottom: 6, textAlign: 'center' }}>{label}</div>

    {/* Nodi classici */}
    <div style={{ display: 'flex', gap: 3, justifyContent: 'center', alignItems: 'center', marginBottom: 6 }}>
      {RANKS.map((rank, index) => {
        const isCp   = CHECKPOINTS.includes(index);
        const isCur  = index === currentRankIndex;
        const isPast = index < currentRankIndex;
        return (
          <motion.div key={rank}
            animate={{
              scale: isCur ? 1.3 : 1,
              backgroundColor: isCur ? color : isPast ? `${color}44` : '#111120',
              boxShadow: isCur ? `0 0 12px ${color}` : 'none',
            }}
            transition={{ type: 'spring', stiffness: 300, damping: 20 }}
            style={{
              width: isCp ? 30 : 22, height: isCp ? 30 : 22, borderRadius: 4,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 8, fontWeight: 700, flexShrink: 0, position: 'relative',
              color: isCur ? '#000' : isPast ? color : '#333',
              border: `1px solid ${isCp ? `${color}55` : '#1e1e30'}`,
            }}
          >
            {rank}
            {isCp && <span style={{ position: 'absolute', top: -5, right: -4, fontSize: 6 }}>🔒</span>}
          </motion.div>
        );
      })}
    </div>

    {/* Stack carte J/Q/K per tier */}
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center' }}>
      {[0, 1, 2].map(gi => (
        <div key={gi} style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }}>
          {['J','Q','K'].map((face, ri) => {
            const idx   = gi * 3 + ri;
            const isCur  = idx === currentRankIndex;
            const isPast = idx < currentRankIndex;
            const isCp   = CHECKPOINTS.includes(idx);
            return (
              <motion.div key={face}
                animate={{
                  scale: isCur ? 1.25 : 1,
                  backgroundColor: isCur ? color : isPast ? `${color}30` : '#0e0e1a',
                  boxShadow: isCur ? `0 0 10px ${color}` : 'none',
                  y: isCur ? -4 : 0,
                }}
                transition={{ type: 'spring', stiffness: 300, damping: 20 }}
                style={{
                  width: 20, height: 28, borderRadius: 3,
                  display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                  fontSize: 7, fontWeight: 800, position: 'relative',
                  color: isCur ? '#000' : isPast ? color : '#282840',
                  border: `1px solid ${isCp ? `${color}66` : '#1a1a2c'}`,
                }}
              >
                <span>{face}</span>
                <span style={{ fontSize: 5, opacity: .7 }}>{gi+1}</span>
                {isCp && <span style={{ position: 'absolute', top: -5, right: -4, fontSize: 5 }}>🔒</span>}
              </motion.div>
            );
          })}
        </div>
      ))}
    </div>
  </div>
);

// ─────────────────────────────────────────────────
// DeckDisplay – mazzo + scarti visuali
// ─────────────────────────────────────────────────
const DeckDisplay = ({ deckCount, discardCount, label }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center', flexShrink: 0 }}>
    {label && <div style={{ fontSize: 8, color: '#303050', letterSpacing: 1 }}>{label}</div>}

    {/* Mazzo */}
    <div style={{ textAlign: 'center' }}>
      <div style={{ position: 'relative', width: 40, height: 56, margin: '0 auto 4px' }}>
        {deckCount > 0
          ? [...Array(Math.min(deckCount, 5))].map((_, i) => (
            <div key={i} style={{
              position: 'absolute', top: -i*2, left: i,
              width: 38, height: 54, borderRadius: 5,
              background: 'linear-gradient(135deg,#1a1a2e,#16213e)',
              border: '1px solid #2a2a4a',
            }}/>
          ))
          : <div style={{ width: 38, height: 54, borderRadius: 5, border: '2px dashed #1a1a30' }}/>
        }
      </div>
      <div style={{ fontSize: 8, color: '#303050' }}>Mazzo</div>
      <div style={{ fontSize: 10, color: '#444466', fontWeight: 700 }}>{deckCount}</div>
    </div>

    {/* Scarti */}
    <div style={{ textAlign: 'center' }}>
      <div style={{
        width: 38, height: 54, margin: '0 auto 4px', borderRadius: 5,
        background: discardCount > 0 ? '#fefefe' : 'transparent',
        border: discardCount > 0 ? '1px solid #ccc' : '2px dashed #1a1a30',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        boxShadow: discardCount > 0 ? '0 2px 8px rgba(0,0,0,.5)' : 'none',
      }}>
        {discardCount > 0 && <span style={{ fontSize: 18, color: '#555' }}>♠</span>}
      </div>
      <div style={{ fontSize: 8, color: '#303050' }}>Scarti</div>
      <div style={{ fontSize: 10, color: '#444466', fontWeight: 700 }}>{discardCount}</div>
    </div>
  </div>
);

// ─────────────────────────────────────────────────
// BattleRow – mostra 3 carte reveal di un giocatore
// ─────────────────────────────────────────────────
const BattleRow = ({ choices, revealed, label, color }) => (
  <div style={{ textAlign: 'center' }}>
    <div style={{ fontSize: 9, color, letterSpacing: 2, marginBottom: 6 }}>{label}</div>
    <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
      {['unus','duo','tres'].map(s => {
        const card = revealed[s] ? choices?.[s] : null;
        return (
          <div key={s} style={{ textAlign: 'center' }}>
            <AnimatePresence>
              {card
                ? <motion.div key={card.id}
                    initial={{ rotateY: 90, opacity: 0 }}
                    animate={{ rotateY: 0,  opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 200, damping: 18 }}
                  >
                    <Card data={card} isMini disabled/>
                  </motion.div>
                : <div style={{
                    width: 52, height: 74, borderRadius: 5,
                    background: 'linear-gradient(135deg,#1a1a2e,#16213e)',
                    border: `1px solid ${SLOT_COLORS[s]}44`,
                  }}/>
              }
            </AnimatePresence>
            <div style={{ fontSize: 8, color: SLOT_COLORS[s], marginTop: 3, letterSpacing: 1 }}>
              {s === 'unus' ? 'ATK' : s === 'duo' ? 'DEF' : 'WEAK'}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

// ─────────────────────────────────────────────────
// BattleOutcomeOverlay
// ─────────────────────────────────────────────────
const BattleOutcomeOverlay = ({ outcome }) => {
  const cfg = {
    2:    { text: 'PUNTO DEBOLE!', color: '#ff3a3a' },
    1:    { text: 'COLPO NORMALE', color: '#00ffcc' },
    '-1': { text: 'PARATA!',       color: '#ffaa00' },
  }[String(outcome)] ?? { text: '—', color: '#fff' };
  return (
    <motion.div
      initial={{ opacity: 0, scale: .3, y: 20 }}
      animate={{ opacity: 1, scale: 1,  y: 0  }}
      exit={{    opacity: 0, scale: 1.4, y: -20 }}
      style={{
        position: 'fixed', top: '50%', left: '50%',
        transform: 'translate(-50%,-50%)',
        zIndex: 200, pointerEvents: 'none',
        fontSize: '2.2rem', fontWeight: 900, letterSpacing: 4,
        color: cfg.color, textShadow: `0 0 30px ${cfg.color}99`,
      }}
    >{cfg.text}</motion.div>
  );
};

// ═══════════════════════════════════════════════════
//  APP
// ═══════════════════════════════════════════════════
function App() {
  const [gameStatus,    setGameStatus]    = useState('home');
  const [hand,          setHand]          = useState([]);
  const [slots,         setSlots]         = useState({ unus: null, duo: null, tres: null });
  const [rankMe,        setRankMe]        = useState(0);
  const [rankOpp,       setRankOpp]       = useState(0);
  const [roomId,        setRoomId]        = useState(null);
  const [submitted,     setSubmitted]     = useState(false);
  const [deckCount,     setDeckCount]     = useState(0);
  const [discardCount,  setDiscardCount]  = useState(0);
  const [oppDeckCount,  setOppDeckCount]  = useState(0);
  const [oppDiscardCount,setOppDiscardCount]=useState(0);
  const [oppSlots,      setOppSlots]      = useState({ unus: null, duo: null, tres: null });

  // Drag state: { card, fromSlot: null|'unus'|'duo'|'tres' }
  const dragRef = useRef(null);
  const [draggingSlot, setDraggingSlot]  = useState(null); // slot correntemente trascinato (per nasconderlo)

  // Reveal state
  const [revealed,      setRevealed]      = useState({ p1: {}, p2: {} });
  const [p1Choices,     setP1Choices]     = useState(null);
  const [p2Choices,     setP2Choices]     = useState(null);
  const [battleOutcome, setBattleOutcome] = useState(null);
  const [highlightBody, setHighlightBody] = useState(null);

  const [gameOverWon,   setGameOverWon]   = useState(false);

  const myIdRef  = useRef(socket.id);
  const oppIdRef = useRef(null);

  useEffect(() => {
    const f = () => { myIdRef.current = socket.id; };
    socket.on('connect', f);
    return () => socket.off('connect', f);
  }, []);

  // ── handleReveal ──────────────────────────────────
  const handleReveal = useCallback(async (data) => {
    setGameStatus('revealing');
    setBattleOutcome(null);
    setHighlightBody(null);
    setP1Choices(data.p1.choices);
    setP2Choices(data.p2.choices);
    setRevealed({ p1: {}, p2: {} });

    // 1. Rivela attacchi (unus) di entrambi
    await delay(700);
    setRevealed({ p1: { unus: true }, p2: { unus: true } });
    playSfx('flip');

    // 2. Rivela difese e debolezze
    await delay(1000);
    setRevealed({ p1: { unus: true, duo: true, tres: true }, p2: { unus: true, duo: true, tres: true } });
    playSfx('defense');

    // 3. Esito
    await delay(900);
    const iAmP1    = data.p1.id === myIdRef.current;
    const myOutcome = iAmP1 ? data.battleDetails.p1Outcome : data.battleDetails.p2Outcome;
    setBattleOutcome(myOutcome);
    setHighlightBody(myOutcome === 2 ? 'tres' : myOutcome === -1 ? 'duo' : 'unus');
    playSfx(myOutcome > 0 ? 'up' : 'down');

    // 4. Ranghi
    await delay(1000);
    const myD  = iAmP1 ? data.p1 : data.p2;
    const oppD = iAmP1 ? data.p2 : data.p1;
    setRankMe (RANKS.indexOf(myD.newRank));
    setRankOpp(RANKS.indexOf(oppD.newRank));
    setDeckCount(myD.deckCount);
    setDiscardCount(myD.discardCount);
    setOppDeckCount(oppD.deckCount);
    setOppDiscardCount(oppD.discardCount);

    // 5. Reset
    await delay(2000);
    setGameStatus('playing');
    setBattleOutcome(null);
    setRevealed({ p1: {}, p2: {} });
    setHighlightBody(null);
    setOppSlots({ unus: null, duo: null, tres: null });
  }, []);

  // ── Socket events ──────────────────────────────────
  useEffect(() => {
    const onWaiting = () => setGameStatus('waiting');

    const onStart = ({ roomId: rid, hand: h, deckCount: dc, discardCount: disc, oppId, oppState }) => {
      oppIdRef.current = oppId;
      setRoomId(rid);
      setHand(h);
      setSlots({ unus: null, duo: null, tres: null });
      setOppSlots({ unus: null, duo: null, tres: null });
      setRankMe(0); setRankOpp(0);
      setSubmitted(false);
      setDeckCount(dc); setDiscardCount(disc);
      setOppDeckCount(oppState.deckCount);
      setOppDiscardCount(oppState.discardCount);
      setGameStatus('playing');
    };

    // updateTurnState: emesso a tutta la room col punto di vista di chi ha mosso
    // self = chi ha mosso, opp = l'altro
    const onUpdate = ({ self, opp }) => {
      if (opp.id === oppIdRef.current) {
        // Sono io ad aver mosso → aggiorno me
        setHand(self.hand);
        setDeckCount(self.deckCount);
        setDiscardCount(self.discardCount);
        setOppDeckCount(opp.deckCount);
        setOppDiscardCount(opp.discardCount);
        // NON aggiorno slots qui: li gestisco localmente per reattività immediata
      } else {
        // Ha mosso l'avversario → aggiorno opp
        setOppSlots(self.slots);
        setOppDeckCount(self.deckCount);
        setOppDiscardCount(self.discardCount);
        setDeckCount(opp.deckCount);
        setDiscardCount(opp.discardCount);
      }
    };

    const onResult = (r) => handleReveal(r);

    // newHand arriva DUE VOLTE alla room (una per p1, una per p2)
    const onNewHand = (data) => {
      if (data.id === myIdRef.current) {
        setHand(data.hand);
        setSlots({ unus: null, duo: null, tres: null });
        setSubmitted(false);
        setDeckCount(data.deckCount);
        setDiscardCount(data.discardCount);
      } else {
        setOppDeckCount(data.deckCount);
        setOppDiscardCount(data.discardCount);
      }
    };

    const onOver = ({ winner }) => {
      setGameOverWon(winner === socket.id);
      setGameStatus('gameover');
    };

    const onDisc = () => { alert('Avversario disconnesso.'); setGameStatus('home'); };

    socket.on('waitingForOpponent',   onWaiting);
    socket.on('gameStart',            onStart);
    socket.on('updateTurnState',      onUpdate);
    socket.on('turnResult',           onResult);
    socket.on('newHand',              onNewHand);
    socket.on('gameOver',             onOver);
    socket.on('opponentDisconnected', onDisc);

    return () => {
      socket.off('waitingForOpponent',   onWaiting);
      socket.off('gameStart',            onStart);
      socket.off('updateTurnState',      onUpdate);
      socket.off('turnResult',           onResult);
      socket.off('newHand',              onNewHand);
      socket.off('gameOver',             onOver);
      socket.off('opponentDisconnected', onDisc);
    };
  }, [handleReveal]);

  // ── Drag handlers ──────────────────────────────────

  const startDragFromHand = (card) => (e) => {
    e.dataTransfer.effectAllowed = 'move';
    dragRef.current = { card, fromSlot: null };
  };

  const startDragFromSlot = (slotName) => (e) => {
    e.dataTransfer.effectAllowed = 'move';
    dragRef.current = { card: slots[slotName], fromSlot: slotName };
    setDraggingSlot(slotName);
  };

  const endDrag = () => {
    dragRef.current = null;
    setDraggingSlot(null);
  };

  // Drop su slot target
  const dropOnSlot = (targetSlot) => (e) => {
    e.preventDefault();
    const drag = dragRef.current;
    if (!drag) return;

    const { card, fromSlot } = drag;
    const displaced = slots[targetSlot]; // carta già nel target (può essere null)

    setSlots(prev => {
      const next = { ...prev };
      next[targetSlot] = card;
      if (fromSlot) {
        // slot→slot: swap (displaced va nello slot sorgente)
        next[fromSlot] = displaced ?? null;
      } else {
        // mano→slot: metti in mano la carta scalzata (se c'è)
        setHand(h => {
          const filtered = h.filter(c => c.id !== card.id);
          return displaced ? [...filtered, displaced] : filtered;
        });
      }
      return next;
    });

    // Informa server
    socket.emit('playerMoveSlot', { roomId, slot: targetSlot, cardId: card.id });
    endDrag();
  };

  // Drop sulla mano: riporta slot→mano
  const dropOnHand = (e) => {
    e.preventDefault();
    const drag = dragRef.current;
    if (!drag?.fromSlot) { endDrag(); return; }

    const { card, fromSlot } = drag;
    setSlots(prev => ({ ...prev, [fromSlot]: null }));
    // Fix duplicazione: aggiungi solo se non già presente
    setHand(prev => prev.some(c => c.id === card.id) ? prev : [...prev, card]);
    endDrag();
  };

  // Click carta in mano → primo slot libero
  const clickFromHand = (card) => {
    if (submitted || gameStatus !== 'playing') return;
    const firstEmpty = ['unus','duo','tres'].find(k => !slots[k]);
    if (!firstEmpty) return;
    setSlots(prev => ({ ...prev, [firstEmpty]: card }));
    setHand(prev => prev.filter(c => c.id !== card.id));
    socket.emit('playerMoveSlot', { roomId, slot: firstEmpty, cardId: card.id });
  };

  // Click carta in slot → torna in mano
  const removeFromSlot = (slotName) => {
    if (submitted || gameStatus !== 'playing') return;
    const card = slots[slotName];
    if (!card) return;
    setSlots(prev => ({ ...prev, [slotName]: null }));
    // Fix duplicazione: aggiungi solo se non già presente
    setHand(prev => prev.some(c => c.id === card.id) ? prev : [...prev, card]);
  };

  const handleSubmit = () => {
    if (!slots.unus || !slots.duo || !slots.tres || submitted) return;
    socket.emit('submitTurn', { roomId, choices: slots });
    setSubmitted(true);
  };

  const isInGame    = gameStatus === 'playing' || gameStatus === 'revealing';
  const isRevealing = gameStatus === 'revealing';
  const canInteract = gameStatus === 'playing' && !submitted;

  // Quale row è p1/p2 durante il reveal
  const iAmP1      = p1Choices && p1Choices && myIdRef.current;
  const myChoices  = isRevealing ? (p1Choices?.id === myIdRef.current ? p1Choices : p2Choices) : null;
  const oppChoices = isRevealing ? (p1Choices?.id === myIdRef.current ? p2Choices : p1Choices) : null;

  // ────────────────────────────────────────────────
  return (
    <div style={{ backgroundColor: '#06060f', minHeight: '100vh', color: '#fff', fontFamily: "'Segoe UI',system-ui,sans-serif", overflowX: 'hidden' }}>

      {/* ══ HOME ══ */}
      <AnimatePresence>
        {gameStatus === 'home' && (
          <motion.div key="home" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:'100vh', gap:28 }}>
            <motion.h1 initial={{ y:-40 }} animate={{ y:0 }}
              style={{ margin:0, fontSize:'2.6rem', letterSpacing:12, color:'#00ffcc', textShadow:'0 0 35px #00ffcc55' }}>
              UNUS · DUO · TRES
            </motion.h1>
            <p style={{ margin:0, color:'#252545', letterSpacing:4, fontSize:11 }}>GIOCO DI CARTE TATTICO</p>
            <motion.button whileHover={{ scale:1.06 }} whileTap={{ scale:.94 }}
              onClick={() => socket.emit('joinGame')}
              style={{ padding:'14px 60px', background:'transparent', color:'#00ffcc', border:'2px solid #00ffcc', borderRadius:50, fontSize:'1rem', fontWeight:700, cursor:'pointer', letterSpacing:3 }}>
              GIOCA
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ══ WAITING ══ */}
      <AnimatePresence>
        {gameStatus === 'waiting' && (
          <motion.div key="wait" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:'100vh', gap:22 }}>
            <motion.div animate={{ rotate:360 }} transition={{ repeat:Infinity, duration:1.6, ease:'linear' }}
              style={{ width:44, height:44, borderRadius:'50%', border:'3px solid #0f0f25', borderTop:'3px solid #00ffcc' }}/>
            <p style={{ color:'#00ffcc', letterSpacing:4, fontSize:13 }}>IN ATTESA DI UN AVVERSARIO…</p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ══ GAME ══ */}
      <AnimatePresence>
        {isInGame && (
          <motion.div key="game" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            style={{ padding:'12px 14px', display:'flex', flexDirection:'column', minHeight:'100vh', gap:10, boxSizing:'border-box' }}>

            {/* RANK BAR (nodi + card stack) */}
            <div style={{ background:'#0d0d1c', borderRadius:12, padding:'12px 14px', display:'flex', flexDirection:'column', gap:12 }}>
              <RankDisplay currentRankIndex={rankOpp} color="#ff00ff" label="AVVERSARIO" />
              <div style={{ borderTop:'1px solid #1a1a2c' }}/>
              <RankDisplay currentRankIndex={rankMe}  color="#00ffff" label="TU" />
            </div>

            {/* ARENA */}
            <div style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:10 }}>

              {/* ── Durante reveal: BattleRow di entrambi ── */}
              {isRevealing && (
                <motion.div initial={{ opacity:0, y:-10 }} animate={{ opacity:1, y:0 }}
                  style={{ background:'#0d0d1c', borderRadius:12, padding:'14px 20px', width:'100%', boxSizing:'border-box', display:'flex', flexDirection:'column', gap:14 }}>
                  <BattleRow choices={oppChoices} revealed={revealed.p2} label="AVVERSARIO" color="#ff00ff"/>
                  <div style={{ borderTop:'1px solid #1a1a2c' }}/>
                  <BattleRow choices={myChoices}  revealed={revealed.p1} label="TU"         color="#00ffff"/>
                </motion.div>
              )}

              {/* ── Slot avversario in realtime (solo quando non reveal) ── */}
              {!isRevealing && (
                <div style={{ display:'flex', gap:8, alignItems:'flex-start' }}>
                  <DeckDisplay deckCount={oppDeckCount} discardCount={oppDiscardCount} label="OPP"/>
                  <div style={{ display:'flex', gap:8 }}>
                    {['unus','duo','tres'].map(s => {
                      const card = oppSlots[s];
                      const color = SLOT_COLORS[s];
                      return (
                        <div key={s} style={{ textAlign:'center' }}>
                          <div style={{
                            width:58, height:80, borderRadius:7,
                            border:`2px ${card ? 'solid' : 'dashed'} ${card ? color : `${color}33`}`,
                            display:'flex', alignItems:'center', justifyContent:'center',
                            background:'#0a0a18',
                            boxShadow: card ? `0 0 8px ${color}33` : 'none',
                          }}>
                            {card
                              ? <Card data={card} faceDown isMini disabled/>
                              : <span style={{ fontSize:8, color:`${color}44` }}>{s.toUpperCase()}</span>
                            }
                          </div>
                          <div style={{ fontSize:8, color:`${color}66`, marginTop:2, letterSpacing:1 }}>
                            {s === 'unus' ? 'ATK' : s === 'duo' ? 'DEF' : 'WEAK'}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* ── BodyMap + miei slot ── */}
              <div style={{ display:'flex', alignItems:'center', gap:20 }}>
                <BodyMap highlight={highlightBody}/>
                <div style={{ display:'flex', gap:10 }}>
                  {[{k:'unus',l:'ATK'},{k:'duo',l:'DEF'},{k:'tres',l:'WEAK'}].map(({ k, l }) => (
                    <CardSlot key={k} slotName={k} card={slots[k]} label={l}
                      disabled={isRevealing || submitted}
                      isBeingDragged={draggingSlot === k}
                      onDrop={canInteract ? dropOnSlot(k) : (e) => e.preventDefault()}
                      onRemove={canInteract ? removeFromSlot : () => {}}
                      onSlotDragStart={canInteract ? startDragFromSlot(k) : null}
                      onSlotDragEnd={endDrag}
                    />
                  ))}
                </div>
              </div>

              {/* ── Mano + mio Deck/Discard ── */}
              <div style={{ display:'flex', alignItems:'center', gap:10, width:'100%', boxSizing:'border-box' }}>
                <DeckDisplay deckCount={deckCount} discardCount={discardCount} label="TU"/>
                <motion.div layout
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={canInteract ? dropOnHand : undefined}
                  style={{
                    flex:1, padding:'10px 12px', background:'#0a0a18', borderRadius:14,
                    display:'flex', justifyContent:'center', gap:8, flexWrap:'wrap', minHeight:100,
                    border: draggingSlot ? '2px dashed #252540' : '2px solid transparent',
                    transition: 'border-color .2s',
                  }}
                >
                  <AnimatePresence>
                    {hand.map(card => (
                      <motion.div key={card.id}
                        initial={{ y:40, opacity:0 }}
                        animate={{ y:0, opacity:(isRevealing||submitted) ? .3 : 1 }}
                        exit={{ y:30, opacity:0 }}
                        transition={{ type:'spring', stiffness:260, damping:24 }}
                      >
                        <Card data={card} disabled={isRevealing||submitted}
                          onDragStart={canInteract ? startDragFromHand(card) : null}
                          onDragEnd={endDrag}
                          onClick={canInteract ? () => clickFromHand(card) : null}
                        />
                      </motion.div>
                    ))}
                  </AnimatePresence>
                </motion.div>
              </div>

              {/* ── Conferma ── */}
              <motion.button
                disabled={!slots.unus || !slots.duo || !slots.tres || submitted || isRevealing}
                whileHover={slots.unus&&slots.duo&&slots.tres&&!submitted ? { scale:1.05 } : {}}
                whileTap={ slots.unus&&slots.duo&&slots.tres&&!submitted ? { scale:.95  } : {}}
                onClick={handleSubmit}
                style={{
                  padding:'12px 50px',
                  background: (slots.unus&&slots.duo&&slots.tres&&!submitted) ? '#00ffcc' : '#0e0e1e',
                  color:      (slots.unus&&slots.duo&&slots.tres&&!submitted) ? '#000'    : '#202040',
                  border:'none', borderRadius:50, fontSize:'.88rem', fontWeight:800,
                  cursor:'pointer', letterSpacing:3,
                  transition:'background .3s, color .3s',
                  boxShadow: (slots.unus&&slots.duo&&slots.tres&&!submitted) ? '0 0 20px #00ffcc44' : 'none',
                }}
              >
                {submitted ? 'IN ATTESA…' : 'CONFERMA DUELLE'}
              </motion.button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ══ BATTLE OVERLAY ══ */}
      <AnimatePresence>
        {isRevealing && battleOutcome !== null && (
          <BattleOutcomeOverlay key="outcome" outcome={battleOutcome}/>
        )}
      </AnimatePresence>

      {/* ══ GAME OVER ══ */}
      <AnimatePresence>
        {gameStatus === 'gameover' && (
          <motion.div key="over" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
            style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:'100vh', gap:28 }}>
            <motion.h2 initial={{ scale:.3 }} animate={{ scale:1 }}
              transition={{ type:'spring', stiffness:200, damping:14 }}
              style={{ margin:0, fontSize:'3rem', letterSpacing:6, color:gameOverWon?'#00ffcc':'#ff3a3a', textShadow:`0 0 35px ${gameOverWon?'#00ffcc88':'#ff3a3a88'}` }}>
              {gameOverWon ? 'VITTORIA!' : 'SCONFITTA'}
            </motion.h2>
            <motion.button whileHover={{ scale:1.06 }} whileTap={{ scale:.94 }}
              onClick={() => {
                setGameStatus('home');
                setHand([]); setSlots({unus:null,duo:null,tres:null});
                setRankMe(0); setRankOpp(0); setSubmitted(false);
              }}
              style={{ padding:'14px 52px', background:'transparent', color:'#00ffcc', border:'2px solid #00ffcc', borderRadius:50, fontSize:'1rem', fontWeight:700, cursor:'pointer', letterSpacing:3 }}>
              RIGIOCA
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;