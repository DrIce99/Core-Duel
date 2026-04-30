const handleReveal = async (data) => {
    // 1. Fase di Attesa (Suspensce)
    setGameStatus("REVEALING");
    
    // 2. Rivela UNUS (Attacco) di entrambi
    await delay(1000);
    setRevealedCards(prev => ({ ...prev, p1Unus: data.p1.choices.unus, p2Unus: data.p2.choices.unus }));
    playSfx("card-flip");

    // 3. Rivela DUO e TRES (Difesa)
    await delay(1500);
    setRevealedCards(prev => ({ 
        ...prev, 
        p1Defense: { duo: data.p1.choices.duo, tres: data.p1.choices.tres },
        p2Defense: { duo: data.p2.choices.duo, tres: data.p2.choices.tres }
    }));
    playSfx("reveal-defense");

    // 4. Calcolo Visivo degli Scontri (Mostra chi ha colpito cosa)
    await delay(1000);
    // Qui puoi attivare animazioni di "colpo" o "parata" sugli slot
    setBattleFeedback(data.battleDetails); // Es: "P1 colpisce Punto Debole!"

    // 5. Aggiornamento Finale del Rango (La barra si muove)
    await delay(1000);
    setCurrentRankP1(data.p1.newRank);
    setCurrentRankP2(data.p2.newRank);
    
    if (data.p1.points > 0) playSfx("point-up");
    if (data.p1.points < 0) playSfx("point-down");

    // 6. Reset per il nuovo turno
    await delay(2000);
    setGameStatus("PLAYING");
    setSlots({ unus: null, duo: null, tres: null });
    setRevealedCards({});
};

// Utility per gestire i tempi
const delay = (ms) => new Promise(res => setTimeout(res, ms));

const RankProgressBar = ({ currentRankIndex }) => {
  return (
    <div className="rank-bar">
      {RANKS.map((rank, index) => (
        <motion.div 
          key={rank}
          className={`rank-node ${CHECKPOINTS.includes(index) ? 'checkpoint' : ''}`}
          animate={{
            scale: currentRankIndex === index ? 1.2 : 1,
            backgroundColor: currentRankIndex === index ? "#00ffff" : "#333",
            boxShadow: currentRankIndex === index ? "0 0 15px #00ffff" : "none"
          }}
        >
          {rank}
          {CHECKPOINTS.includes(index) && <i className="fas fa-lock" />}
        </motion.div>
      ))}
    </div>
  );
};