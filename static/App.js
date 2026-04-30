import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { io } from "socket.io-client";

const socket = io("http://localhost:3000", {
    transports: ["websocket"],
    upgrade: false
});

// Mappatura Carte -> Anatomia
const CARD_MAP = {
    'A': { label: 'Testa', type: 'head' },
    '4': { label: 'Tronco', type: 'torso' },
    '2N': { label: 'Braccio S.', type: 'arm' },
    '2R': { label: 'Braccio D.', type: 'arm' },
    '3N': { label: 'Gamba S.', type: 'leg' },
    '3R': { label: 'Gamba D.', type: 'leg' },
};


function App() {
    const [gameState, setGameState] = useState('home'); // home, lobby, game
    const [hand, setHand] = useState([]);
    const [slots, setSlots] = useState({ unus: null, duo: null, tres: null });
    const [result, setResult] = useState(null);
    const [roomId, setRoomId] = useState(null);

    // Effetto "Balatro": Oscillazione delle carte
    const cardVariants = {
        hover: {
            rotateY: 15,
            rotateX: -10,
            scale: 1.1,
            transition: { type: "spring", stiffness: 300 }
        },
        tap: { scale: 0.95 }
    };

    useEffect(() => {
        const onGameStart = (data) => {
            setRoomId(data.roomId);
            setGameState("game");
        };

        const onTurnResult = (data) => {
            setResult(data);
            handleReveal(data);
        };

        socket.on("gameStart", onGameStart);
        socket.on("turnResult", onTurnResult);

        socket.on("opponentDisconnected", () => {
            alert("L'avversario è fuggito come un codardo.");
            setGameState("home");
        });

        return () => {
            socket.off("gameStart", onGameStart);
            socket.off("turnResult", onTurnResult);
        };
    }, []);

    const handlePlay = () => {
        socket.emit('joinGame');
        setGameState('lobby');
    };

    const submitMove = () => {
        if (slots.unus && slots.duo && slots.tres) {
            socket.emit('submitTurn', {
                roomId,
                choices: slots
            });
        }
    };

    return (
        <div className="game-container crt-effect">
            <AnimatePresence mode="wait">
                {gameState === 'home' && (
                    <motion.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <h1>UNUS DUO TRES</h1>
                        <button onClick={handlePlay}>GIOCA ONLINE</button>
                    </motion.div>
                )}

                {gameState === 'game' && (
                    <motion.div key="game" className="board">
                        {/* Slot di Gioco (UNUS, DUO, TRES) */}
                        <div className="slots">
                            {['unus', 'duo', 'tres'].map(s => (
                                <div className="slot-target" key={s}>
                                    {slots[s] ? <Card data={slots[s]} /> : <span>{s.toUpperCase()}</span>}
                                </div>
                            ))}
                        </div>

                        {/* Mano del Giocatore */}
                        <div className="hand">
                            {hand.map((c, i) => (
                                <motion.div
                                    variants={cardVariants}
                                    whileHover="hover"
                                    whileTap="tap"
                                    key={i}
                                    onClick={() => {/* logica selezione slot */ }}
                                >
                                    <Card data={c} />
                                </motion.div>
                            ))}
                        </div>

                        <button onClick={submitMove}>CONFERMA</button>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}