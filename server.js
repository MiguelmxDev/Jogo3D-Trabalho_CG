const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const PORT = process.env.PORT || 3000;

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = {
  pai: 'Pai',
  mae: 'Mãe',
  filho: 'Filho',
};
const FAMILY_COLORS = {
  pai: '#2D6CDF',
  mae: '#D94D5F',
  filho: '#2EA76E',
};
const MAX_PLAYERS = 2;
const ARENA_LIMIT = 14;
const ROLE_REVEAL_DURATION_MS = 3000;

class Match {
  constructor() {
    this.players = new Map();
    this.phase = 'waiting';
    this.roundNumber = 0;
    this.currentCharacter = 'pai';
    this.message = 'Aguardando jogadores...';
    this.tickHandle = null;
    this.roundStartedAt = 0;
    this.lastStateBroadcastAt = 0;
    this.hideTimerEnds = 0;
    this.seekTimerEnds = 0;
    this.hidden = {
      pai: { confirmed: false, found: false, position: { x: 0, z: 0 } },
      mae: { confirmed: false, found: false, position: { x: 0, z: 0 } },
      filho: { confirmed: false, found: false, position: { x: 0, z: 0 } },
    };
    this.winner = null;
    this.currentPlayers = 0;
    this.startLoop();
  }

  startLoop() {
    this.tickHandle = setInterval(() => this.tick(), 100);
  }

  registerPlayer(ws) {
    const playerId = `player-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const player = {
      id: playerId,
      ws,
      role: null,
      position: { x: 0, z: 0 },
      rotationY: 0,
      connected: true,
    };

    this.players.set(playerId, player);
    this.currentPlayers = this.players.size;
    this.sendStateToPlayer(playerId);

    if (this.players.size === MAX_PLAYERS) {
      this.startMatch();
    }
    return playerId;
  }

  disconnectPlayer(playerId) {
    if (!this.players.has(playerId)) {
      return;
    }

    const player = this.players.get(playerId);
    player.connected = false;
    this.players.delete(playerId);
    this.currentPlayers = this.players.size;

    if (this.players.size < 2) {
      this.phase = 'waiting';
      this.message = 'Aguardando outro jogador para iniciar uma nova partida.';
      this.winner = null;
      this.players.forEach((remainingPlayer) => {
        remainingPlayer.role = null;
      });
      this.resetRoundState();
      this.broadcastPlayersState();
    }
  }

  resetRoundState() {
    this.currentCharacter = 'pai';
    this.roundStartedAt = 0;
    this.hideTimerEnds = 0;
    this.seekTimerEnds = 0;
    this.hidden = {
      pai: { confirmed: false, found: false, position: { x: 0, z: 0 } },
      mae: { confirmed: false, found: false, position: { x: 0, z: 0 } },
      filho: { confirmed: false, found: false, position: { x: 0, z: 0 } },
    };
    this.winner = null;
    this.players.forEach((player) => {
      player.position = player.role === 'seeker' ? { x: 0, z: 12 } : { x: 0, z: 0 };
      player.rotationY = 0;
    });
  }

  startMatch() {
    this.resetRoundState();
    this.roundNumber += 1;
    const ids = [...this.players.keys()];
    const hiderId = ids[Math.floor(Math.random() * ids.length)];
    this.players.forEach((player) => {
      player.role = player.id === hiderId ? 'hider' : 'seeker';
      player.rotationY = Math.PI;
    });
    const seeker = [...this.players.values()].find((player) => player.role === 'seeker');
    if (seeker) {
      seeker.position = { x: 0, z: 12 };
    }

    this.phase = 'roleReveal';
    this.message = 'Sorteio realizado! Verificando as funções...';
    this.roundStartedAt = Date.now();
    this.hideTimerEnds = 0;
    this.seekTimerEnds = 0;
    this.broadcastPlayersState();

  }

  beginHidePhase() {
    this.phase = 'hide';
    this.currentCharacter = null;
    this.message = 'Escolha um personagem para esconder.';
    this.hideTimerEnds = 0;
    this.broadcastPlayersState();
  }

  advanceToNextCharacter() {
    this.currentCharacter = null;
    this.hideTimerEnds = 0;

    if (FAMILY.every((member) => this.hidden[member].confirmed)) {
      this.phase = 'seek';
      this.seekTimerEnds = Date.now() + 300000;
      this.message = 'A fase de procura começou!';
    } else {
      this.message = 'Escolha o próximo personagem para esconder.';
    }

    this.broadcastPlayersState();
  }

  selectCharacter(playerId, member) {
    if (this.phase !== 'hide' || this.currentCharacter !== null) return;

    const player = this.players.get(playerId);
    if (!player || player.role !== 'hider' || !FAMILY.includes(member)
      || this.hidden[member].confirmed) {
      return;
    }

    this.currentCharacter = member;
    this.hideTimerEnds = Date.now() + 120000;
    this.message = `Esconda o ${FAMILY_LABELS[member]}. Você tem 2 minutos.`;
    this.broadcastPlayersState();
  }

  confirmHidePosition(playerId) {
    if (this.phase !== 'hide') return;

    const player = this.players.get(playerId);
    if (!player || player.role !== 'hider') return;

    const char = this.currentCharacter;
    if (!char || !FAMILY.includes(char)) return;

    this.hidden[char] = {
      confirmed: true,
      found: false,
      position: { ...player.position },
    };

    this.message = `${FAMILY_LABELS[char]} escondido com sucesso!`;
    this.advanceToNextCharacter();
  }

  handlePlayerPosition(playerId, payload) {
    const player = this.players.get(playerId);
    if (!player || !payload || !['hide', 'seek'].includes(this.phase)) {
      return;
    }
    if (this.phase === 'hide' && this.currentCharacter === null) {
      return;
    }

    if ((this.phase === 'hide' && player.role !== 'hider')
      || (this.phase === 'seek' && player.role !== 'seeker')) {
      return;
    }

    const { x, z, rotationY } = payload || {};
    if (![x, z, rotationY].every((value) => Number.isFinite(Number(value)))) {
      return;
    }

    player.position = {
      x: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Number(x))),
      z: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Number(z))),
    };
    player.rotationY = Number(rotationY);

    this.broadcastPlayersState();
  }

  handleCapture(playerId, member) {
  const reject = (why) => console.log(`[capture] recusado: ${why}`);
  console.log(`[capture] recebido member=${member}`);

  if (this.phase !== 'seek') return reject(`fase=${this.phase}`);

  const player = this.players.get(playerId);
  if (!player || player.role !== 'seeker') return reject('jogador não é procurador');

  const familyMember = FAMILY.includes(member) ? member : null;
  if (!familyMember) return reject(`membro inválido (${member})`);
  if (this.hidden[familyMember].found) return reject('já encontrado');

  const target = this.hidden[familyMember].position;
  const distance = Math.hypot(
    player.position.x - target.x,
    player.position.z - target.z,
  );
  console.log(`[capture] distância no servidor=${distance.toFixed(1)}`);
  if (distance > 40) return reject(`distância=${distance.toFixed(1)}`);

  this.hidden[familyMember].found = true;
  this.message = `Você encontrou ${FAMILY_LABELS[familyMember]}!`;

  const foundCount = Object.values(this.hidden).filter((item) => item.found).length;
  if (foundCount >= 3) {
    this.phase = 'finished';
    this.winner = 'seeker';
    this.message = 'O procurador venceu! Todos os personagens foram encontrados.';
  }

  this.broadcastPlayersState();
}

  tick() {
    if (this.phase === 'hide' && this.currentCharacter && this.hideTimerEnds > 0
      && Date.now() >= this.hideTimerEnds) {
      if (this.hidden[this.currentCharacter].confirmed === false) {
        const hider = [...this.players.values()].find((player) => player.role === 'hider');
        if (hider) {
          this.confirmHidePosition(hider.id);
        }
      }
    }

    if (this.phase === 'seek' && this.seekTimerEnds > 0 && Date.now() >= this.seekTimerEnds) {
      const foundCount = Object.values(this.hidden).filter((item) => item.found).length;
      if (foundCount < 3) {
        this.phase = 'finished';
        this.winner = 'hider';
        this.message = 'Tempo esgotado! O escondedor venceu.';
      }
      this.broadcastPlayersState();
    }

    if (this.phase === 'roleReveal' && this.roundStartedAt > 0
      && Date.now() - this.roundStartedAt >= ROLE_REVEAL_DURATION_MS) {
      this.beginHidePhase();
    }

    if (['hide', 'seek'].includes(this.phase)
      && Date.now() - this.lastStateBroadcastAt >= 250) {
      this.lastStateBroadcastAt = Date.now();
      this.broadcastPlayersState();
    }
  }

  getPublicStateFor(playerId) {
    const player = this.players.get(playerId);
    const role = player ? player.role : null;
    const remainingTime = (() => {
      if (this.phase === 'hide' && this.currentCharacter) {
        return Math.max(0, Math.ceil((this.hideTimerEnds - Date.now()) / 1000));
      }
      if (this.phase === 'seek') {
        return Math.max(0, Math.ceil((this.seekTimerEnds - Date.now()) / 1000));
      }
      return 0;
    })();

    const foundCount = Object.values(this.hidden).filter((item) => item.found).length;
    const maySeeLocations = this.phase === 'seek' || this.phase === 'finished'
      || (role === 'hider' && this.phase === 'hide');

    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      winner: this.winner,
      message: this.getMessageFor(role),
      role,
      currentCharacter: this.currentCharacter,
      currentPlayerId: playerId,
      timer: remainingTime,
      foundCount,
      playerCount: this.players.size,
      family: Object.fromEntries(
        FAMILY.map((name) => [
          name,
          {
            name: FAMILY_LABELS[name],
            color: FAMILY_COLORS[name],
            position: maySeeLocations ? this.hidden[name].position : { x: 0, z: 0 },
            confirmed: maySeeLocations && this.hidden[name].confirmed,
            found: this.hidden[name].found,
          },
        ]),
      ),
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        role: p.role,
        position: role === 'seeker' && this.phase === 'hide' && p.role === 'hider'
          ? { x: 0, z: 12 }
          : p.position,
        rotationY: p.rotationY,
      })),
    };
  }

  getMessageFor(role) {
    const foundCount = Object.values(this.hidden).filter((item) => item.found).length;
    if (this.phase === 'roleReveal') {
      return role === 'hider'
        ? 'Sorteio concluído: você foi escolhido para esconder!'
        : 'Sorteio concluído: você foi escolhido para procurar!';
    }

    if (this.phase === 'hide' && role === 'seeker') {
      return 'O escondedor está preparando os personagens. Aguarde do lado de fora.';
    }

    if (this.phase === 'seek') {
      if (this.message.startsWith('Você encontrou')) {
        return role === 'seeker'
          ? this.message
          : this.message.replace('Você encontrou', 'O procurador encontrou');
      }
      return role === 'seeker'
        ? 'A procura começou! Encontre os três personagens.'
        : 'Todos os personagens estão escondidos. Aguarde o resultado da procura.';
    }

    if (this.phase === 'finished') {
      const didWin = this.winner === role;
      return didWin
        ? `Você venceu! ${foundCount}/3 personagens encontrados.`
        : `Você perdeu. ${foundCount}/3 personagens foram encontrados.`;
    }

    return this.message;
  }

  sendStateToPlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player || !player.ws || player.ws.readyState !== 1) {
      return;
    }

    player.ws.send(JSON.stringify({
      type: 'state',
      state: this.getPublicStateFor(playerId),
    }));
  }

  broadcastPlayersState() {
    [...this.players.keys()].forEach((id) => this.sendStateToPlayer(id));
  }
}

const match = new Match();

app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_req, res) => {
  res.json({ ok: true, players: match.players.size, phase: match.phase });
});

wss.on('connection', (ws) => {
  if (match.players.size >= MAX_PLAYERS) {
    ws.close(1013, 'A partida aceita exatamente dois jogadores.');
    return;
  }
  const playerId = match.registerPlayer(ws);

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw));
      const { type, payload } = data;

      if (type === 'playerState') {
        match.handlePlayerPosition(playerId, payload || {});
      }

      if (type === 'confirmHide') {
        match.confirmHidePosition(playerId);
      }

      if (type === 'selectCharacter') {
        match.selectCharacter(playerId, payload?.member);
      }

      if (type === 'capture') {
        match.handleCapture(playerId, payload?.member || data.member);
      }
    } catch (error) {
      console.error('Falha ao processar mensagem do cliente:', error);
    }
  });

  ws.on('close', () => {
    match.disconnectPlayer(playerId);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor iniciado na porta ${PORT}`);
});
