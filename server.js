const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const PORT = process.env.PORT || 3000;

const FAMILY = ['pai', 'mae', 'filho'];
const FAMILY_LABELS = { pai: 'Matthew', mae: 'Lisa', filho: 'James' };
const MAX_PLAYERS = 4;
const MAX_SEEKER_SHOTS = 5;
// Portas dos quartos (as mesmas ids de DOOR_DEFINITIONS no cliente).
const DOOR_IDS = ['casal', 'filho', 'hospedes'];
const ARENA_LIMIT = 55;
const SEEKER_HALF_EXTENTS = [0.193, 0.811];
const FAMILY_HALF_EXTENTS = [0.501, 0.118];
const CHARACTER_COLLISION_PADDING = 0.05;
const SEEKER_MODEL_YAW_OFFSET = Math.PI / 2;
const SEEKER_HEIGHT = 1.93;
const FAMILY_HEIGHT = 1.21;
const ROLE_REVEAL_DURATION_MS = 4500;
const HIDE_DURATION_MS = 120000;
// Área interna do lobby (entre as paredes do lobby.glb) e altura máxima de pulo, para
// alcançar os cubinhos presos nas paredes.
const LOBBY_BOUNDS = { minX: -3.85, maxX: 16.88, minZ: -12.79, maxZ: 7.67 };
const LOBBY_MAX_JUMP_HEIGHT = 25;
const LOBBY_SPAWN_CENTER = { x: 6.7681508, z: -2.6975102 };
const LOBBY_SPAWN_RADIUS = 3.7;

function randomLobbyColor(players) {
  const usedColors = new Set([...players.values()].map((player) => player.color));
  let color;
  do {
    const hue = Math.floor(Math.random() * 360);
    const chroma = 0.78;
    const secondary = chroma * (1 - Math.abs((hue / 60) % 2 - 1));
    const sector = Math.floor(hue / 60);
    const channels = [
      [chroma, secondary, 0],
      [secondary, chroma, 0],
      [0, chroma, secondary],
      [0, secondary, chroma],
      [secondary, 0, chroma],
      [chroma, 0, secondary],
    ][sector];
    const offset = 0.11;
    color = `#${channels.map((channel) => Math.round((channel + offset) * 255)
      .toString(16).padStart(2, '0')).join('')}`;
  } while (usedColors.has(color));
  return color;
}

function getLobbySpawn(index) {
  const angle = index * Math.PI * 2 / MAX_PLAYERS;
  return {
    position: {
      x: LOBBY_SPAWN_CENTER.x + Math.sin(angle) * LOBBY_SPAWN_RADIUS,
      y: 0,
      z: LOBBY_SPAWN_CENTER.z + Math.cos(angle) * LOBBY_SPAWN_RADIUS,
    },
    rotationY: angle + Math.PI / 2,
  };
}

class Match {
  constructor() {
    this.players = new Map();
    this.phase = 'lobby';
    this.roundNumber = 0;
    this.message = 'Todos os jogadores devem confirmar para iniciar o sorteio.';
    this.roundStartedAt = 0;
    this.hideTimerEnds = 0;
    this.seekTimerEnds = 0;
    this.lastStateBroadcastAt = 0;
    this.lastMovementBroadcastAt = 0;
    this.movementBroadcastTimer = null;
    this.pendingMovementBroadcast = false;
    this.hidden = this.createHiddenState();
    this.doors = this.createDoorState();
    this.winner = null;
    this.startLoop();
  }

  createHiddenState() {
    return Object.fromEntries(FAMILY.map((name) => [
      name,
      {
        confirmed: false, found: false, ownerId: null, position: { x: 0, y: 0, z: -10 }, rotationY: 0,
      },
    ]));
  }

  createDoorState() {
    return Object.fromEntries(DOOR_IDS.map((id) => [id, { open: false, side: 1 }]));
  }

  setDoor(playerId, payload) {
    if (!['hide', 'seek'].includes(this.phase) || !this.players.has(playerId)) return;
    const door = this.doors[payload?.id];
    if (!door) return;
    door.open = Boolean(payload.open);
    if (door.open) door.side = payload.side === -1 ? -1 : 1;
    this.broadcastPlayersState();
  }

  startLoop() {
    setInterval(() => this.tick(), 100);
  }

  registerPlayer(ws) {
    const playerId = `player-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
    const spawn = getLobbySpawn(this.players.size);
    this.players.set(playerId, {
      id: playerId,
      ws,
      color: randomLobbyColor(this.players),
      role: null,
      selectedCharacter: null,
      characterReady: false,
      controllingCharacter: false,
      ready: false,
      shotsRemaining: MAX_SEEKER_SHOTS,
      position: spawn.position,
      rotationY: spawn.rotationY,
    });
    this.broadcastPlayersState();
    return playerId;
  }

  disconnectPlayer(playerId) {
    this.players.delete(playerId);
    if (this.phase !== 'lobby') {
      this.resetToLobby();
    } else {
      this.broadcastPlayersState();
    }
  }

  resetToLobby() {
    this.phase = 'lobby';
    this.roundStartedAt = 0;
    this.hideTimerEnds = 0;
    this.seekTimerEnds = 0;
    this.hidden = this.createHiddenState();
    this.doors = this.createDoorState();
    this.winner = null;
    this.message = 'Todos os jogadores devem confirmar para iniciar o sorteio.';
    let spawnIndex = 0;
    this.players.forEach((player) => {
      const spawn = getLobbySpawn(spawnIndex);
      spawnIndex += 1;
      player.role = null;
      player.selectedCharacter = null;
      player.characterReady = false;
      player.controllingCharacter = false;
      player.ready = false;
      player.shotsRemaining = MAX_SEEKER_SHOTS;
      player.position = spawn.position;
      player.rotationY = spawn.rotationY;
    });
    this.broadcastPlayersState();
  }

  selectCharacter(playerId, member) {
    if (this.phase !== 'characterSelect' || !FAMILY.includes(member)) return;
    const player = this.players.get(playerId);
    if (!player || player.role !== 'hider' || player.characterReady) return;

    const usedByOther = [...this.players.values()].some((other) =>
      other.id !== playerId && other.selectedCharacter === member,
    );
    if (usedByOther) return;

    player.selectedCharacter = member;
    this.broadcastPlayersState();
  }

  confirmCharacterSelection(playerId) {
    if (this.phase !== 'characterSelect') return;
    const player = this.players.get(playerId);
    if (!player || player.role !== 'hider' || !player.selectedCharacter) return;

    player.characterReady = true;
    this.hidden[player.selectedCharacter].ownerId = player.id;
    this.broadcastPlayersState();

    const hiders = [...this.players.values()].filter((entry) => entry.role === 'hider');
    if (hiders.every((entry) => entry.characterReady)) {
      this.beginHidePhase();
    }
  }

  confirmLobbyReady(playerId) {
    if (this.phase !== 'lobby') return;
    const player = this.players.get(playerId);
    if (!player) return;
    player.ready = true;
    this.broadcastPlayersState();
    this.tryStartMatch();
  }

  tryStartMatch() {
    if (this.players.size < 2) return;
    const allReady = [...this.players.values()].every((player) => player.ready);
    if (!allReady) return;
    this.startMatch();
  }

  startMatch() {
    this.roundNumber += 1;
    this.hidden = this.createHiddenState();
    this.doors = this.createDoorState();
    this.winner = null;

    const ids = [...this.players.keys()];
    const seekerId = ids[Math.floor(Math.random() * ids.length)];
    this.players.forEach((player) => {
      player.role = player.id === seekerId ? 'seeker' : 'hider';
      player.selectedCharacter = null;
      player.characterReady = false;
      player.controllingCharacter = false;
      player.shotsRemaining = MAX_SEEKER_SHOTS;
    });

    this.phase = 'roleReveal';
    this.roundStartedAt = Date.now();
    this.message = 'Sorteio realizado!';
    this.broadcastPlayersState();
  }

  beginHidePhase() {
    this.phase = 'hide';
    this.hideTimerEnds = Date.now() + HIDE_DURATION_MS;
    this.message = 'Cada jogador deve esconder seu personagem.';
    this.broadcastPlayersState();
  }

  confirmHidePosition(playerId) {
    if (this.phase !== 'hide') return;
    const player = this.players.get(playerId);
    if (!player || player.role !== 'hider') return;
    const member = player.selectedCharacter;
    if (!member || this.hidden[member].ownerId !== playerId
      || this.hidden[member].confirmed) return;

    this.hidden[member] = {
      confirmed: true,
      found: false,
      ownerId: playerId,
      position: { ...player.position },
      rotationY: Number(player.rotationY) || 0,
    };
    this.message = `${FAMILY_LABELS[member]} foi escondido.`;
    this.advanceHidePhase();
  }

  startCharacterControl(playerId) {
    if (this.phase !== 'seek') return;
    const player = this.players.get(playerId);
    const member = player?.selectedCharacter;
    if (!player || player.role !== 'hider' || !member
      || !this.hidden[member].confirmed || this.hidden[member].found) return;

    player.controllingCharacter = true;
    player.position = { ...this.hidden[member].position };
    this.broadcastPlayersState();
  }

  confirmCharacterMove(playerId) {
    if (this.phase !== 'seek') return;
    const player = this.players.get(playerId);
    const member = player?.selectedCharacter;
    if (!player || player.role !== 'hider' || !player.controllingCharacter
      || !member || this.hidden[member].found) return;

    this.hidden[member].position = { ...player.position };
    player.controllingCharacter = false;
    this.broadcastPlayersState();
  }

  advanceHidePhase() {
    const assigned = FAMILY.filter((member) => this.hidden[member].ownerId);
    if (assigned.length > 0 && assigned.every((member) => this.hidden[member].confirmed)) {
      this.phase = 'seek';
      this.seekTimerEnds = Date.now() + 300000;
      this.message = 'A fase de procura começou!';
    }
    this.broadcastPlayersState();
  }

  handlePlayerPosition(playerId, payload) {
    if (!payload) return;
    const player = this.players.get(playerId);
    if (!player) return;
    if (this.phase === 'lobby') {
      if (player.ready) return;
      const { x, z, y, rotationY } = payload;
      if (![x, z, rotationY].every((value) => Number.isFinite(Number(value)))) return;
      player.position = {
        x: Math.max(LOBBY_BOUNDS.minX, Math.min(LOBBY_BOUNDS.maxX, Number(x))),
        y: Math.max(0, Math.min(LOBBY_MAX_JUMP_HEIGHT, Number.isFinite(Number(y)) ? Number(y) : 0)),
        z: Math.max(LOBBY_BOUNDS.minZ, Math.min(LOBBY_BOUNDS.maxZ, Number(z))),
      };
      player.rotationY = Number(rotationY);
      this.scheduleMovementBroadcast();
      return;
    }
    if (!['hide', 'seek'].includes(this.phase)) return;
    const canMoveWhileHiding = this.phase === 'hide' && player.role === 'hider';
    const canMoveWhileSeeking = this.phase === 'seek'
      && (player.role === 'seeker'
        || (player.role === 'hider' && player.controllingCharacter));
    if (!canMoveWhileHiding && !canMoveWhileSeeking) return;

    const { x, z, y, rotationY } = payload;
    if (![x, z, rotationY].every((value) => Number.isFinite(Number(value)))) return;

    const nextPosition = {
      x: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Number(x))),
      z: Math.max(-ARENA_LIMIT, Math.min(ARENA_LIMIT, Number(z))),
      y: Math.max(0, Math.min(10, Number.isFinite(Number(y)) ? Number(y) : 0)),
    };
    if (this.phase === 'seek' && player.role === 'seeker'
      && this.isBlockedByHiddenCharacter(nextPosition, rotationY)) return;
    const movingCharacter = this.phase === 'seek' && player.role === 'hider'
      ? this.hidden[player.selectedCharacter]
      : null;
    if (this.phase === 'seek' && player.role === 'hider'
      && (!movingCharacter || movingCharacter.found)) return;
    player.position = nextPosition;
    player.rotationY = Number(rotationY);
    if (movingCharacter) {
      movingCharacter.position = { ...nextPosition };
      movingCharacter.rotationY = player.rotationY;
    }
    if (this.phase === 'seek') this.scheduleMovementBroadcast();
  }

  scheduleMovementBroadcast() {
    this.pendingMovementBroadcast = true;
    if (this.movementBroadcastTimer) return;

    const delay = Math.max(0, 33 - (Date.now() - this.lastMovementBroadcastAt));
    this.movementBroadcastTimer = setTimeout(() => {
      this.movementBroadcastTimer = null;
      if (!this.pendingMovementBroadcast) return;
      this.pendingMovementBroadcast = false;
      this.lastMovementBroadcastAt = Date.now();
      this.broadcastPlayersState();
    }, delay);
  }

  isBlockedByHiddenCharacter(position, rotationY) {
    const yaw = Number(rotationY) + SEEKER_MODEL_YAW_OFFSET;
    const cosYaw = Math.abs(Math.cos(yaw));
    const sinYaw = Math.abs(Math.sin(yaw));
    const seekerHalfX = SEEKER_HALF_EXTENTS[0] * cosYaw
      + SEEKER_HALF_EXTENTS[1] * sinYaw + CHARACTER_COLLISION_PADDING;
    const seekerHalfZ = SEEKER_HALF_EXTENTS[0] * sinYaw
      + SEEKER_HALF_EXTENTS[1] * cosYaw + CHARACTER_COLLISION_PADDING;
    const playerBottom = Number(position.y) || 0;
    const playerTop = playerBottom + SEEKER_HEIGHT;
    return FAMILY.some((member) => {
      const character = this.hidden[member];
      const characterBottom = Number(character.position.y) || 0;
      const characterTop = characterBottom + FAMILY_HEIGHT;
      if (playerTop <= characterBottom || playerBottom >= characterTop) return false;
      return character.confirmed && !character.found
        && Math.abs(position.x - character.position.x)
          < seekerHalfX + FAMILY_HALF_EXTENTS[0] + CHARACTER_COLLISION_PADDING
        && Math.abs(position.z - character.position.z)
          < seekerHalfZ + FAMILY_HALF_EXTENTS[1] + CHARACTER_COLLISION_PADDING;
    });
  }

  handleCapture(playerId, member) {
    if (this.phase !== 'seek') return;
    const player = this.players.get(playerId);
    if (!player || player.role !== 'seeker' || player.shotsRemaining <= 0) return;

    player.shotsRemaining -= 1;
    let captured = false;
    if (FAMILY.includes(member)) {
      const familyMember = this.hidden[member];
      // Sem limite de distância: se o procurador mirou e acertou, captura.
      if (familyMember.confirmed && !familyMember.found) {
        familyMember.found = true;
        captured = true;
        const owner = [...this.players.values()].find((entry) => entry.id === familyMember.ownerId);
        if (owner) owner.controllingCharacter = false;
        this.message = `Você encontrou ${FAMILY_LABELS[member]}!`;
      }
    }
    if (!captured) this.message = 'Tentativa perdida!';

    const assigned = FAMILY.filter((name) => this.hidden[name].ownerId);
    if (assigned.every((name) => this.hidden[name].found)) {
      this.phase = 'finished';
      this.winner = 'seeker';
      this.message = 'O procurador venceu!';
    } else if (player.shotsRemaining === 0) {
      this.phase = 'finished';
      this.winner = 'hider';
      this.players.forEach((entry) => { entry.controllingCharacter = false; });
      this.message = 'O procurador ficou sem tentativas. Os escondedores venceram!';
    }
    this.broadcastPlayersState();
  }

  tick() {
    if (this.phase === 'roleReveal' && Date.now() - this.roundStartedAt >= ROLE_REVEAL_DURATION_MS) {
      this.players.forEach((player) => {
        player.position = player.role === 'seeker'
          ? { x: -3, y: 0, z: 20 }
          : { x: 0, y: 0, z: -10 };
        player.rotationY = Math.PI;
      });
      this.phase = 'characterSelect';
      this.message = 'Escondedores: escolham e confirmem seus personagens.';
      this.broadcastPlayersState();
    }

    if (this.phase === 'hide' && this.hideTimerEnds > 0 && Date.now() >= this.hideTimerEnds) {
      [...this.players.values()].forEach((player) => {
        if (player.role === 'hider') this.confirmHidePosition(player.id);
      });
      this.advanceHidePhase();
    }

    if (this.phase === 'seek' && this.seekTimerEnds > 0 && Date.now() >= this.seekTimerEnds) {
      this.phase = 'finished';
      this.winner = 'hider';
      this.players.forEach((player) => { player.controllingCharacter = false; });
      this.message = 'Tempo esgotado! Os escondedores venceram.';
      this.broadcastPlayersState();
    }

    if (['lobby', 'characterSelect', 'hide', 'seek'].includes(this.phase)
      && Date.now() - this.lastStateBroadcastAt >= 250) {
      this.lastStateBroadcastAt = Date.now();
      this.broadcastPlayersState();
    }
  }

  getPublicStateFor(playerId) {
    const player = this.players.get(playerId);
    const role = player?.role || null;
    const remainingTime = this.phase === 'hide'
      ? Math.max(0, Math.ceil((this.hideTimerEnds - Date.now()) / 1000))
      : this.phase === 'seek'
        ? Math.max(0, Math.ceil((this.seekTimerEnds - Date.now()) / 1000))
        : 0;
    const assigned = FAMILY.filter((name) => this.hidden[name].ownerId);
    const foundCount = assigned.filter((name) => this.hidden[name].found).length;
    const maySeeLocations = this.phase === 'seek' || this.phase === 'finished'
      || (role === 'hider' && this.phase === 'hide');

    return {
      phase: this.phase,
      roundNumber: this.roundNumber,
      winner: this.winner,
      message: this.getMessageFor(role),
      role,
      controllingCharacter: player?.controllingCharacter || false,
      currentCharacter: role === 'hider' ? player?.selectedCharacter : null,
      selectedCharacter: player?.selectedCharacter || null,
      characterReady: player?.characterReady || false,
      lobbyReady: player?.ready || false,
      currentPlayerId: playerId,
      timer: remainingTime,
      foundCount,
      assignedCount: assigned.length,
      shotsRemaining: role === 'seeker' ? player.shotsRemaining : null,
      playerCount: this.players.size,
      doors: this.doors,
      family: Object.fromEntries(FAMILY.map((name) => [
        name,
        {
          name: FAMILY_LABELS[name],
          position: maySeeLocations ? this.hidden[name].position : { x: 0, y: 0, z: 0 },
          rotationY: maySeeLocations ? this.hidden[name].rotationY || 0 : 0,
          confirmed: maySeeLocations && this.hidden[name].confirmed,
          found: this.hidden[name].found,
          ownerId: this.hidden[name].ownerId,
        },
      ])),
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        color: p.color,
        role: p.role,
        selectedCharacter: p.selectedCharacter,
        characterReady: p.characterReady,
        controllingCharacter: p.controllingCharacter,
        ready: p.ready,
        position: p.position,
        rotationY: p.rotationY,
      })),
    };
  }

  getMessageFor(role) {
    if (this.phase === 'lobby') return this.message;
    if (this.phase === 'roleReveal') {
      return role === 'hider'
        ? 'Sorteio concluído: você vai esconder seu personagem.'
        : 'Sorteio concluído: você vai procurar.';
    }
    if (this.phase === 'finished') {
      const didWin = this.winner === role;
      return didWin ? 'Você venceu!' : 'Você perdeu.';
    }
    return this.message;
  }

  sendStateToPlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player?.ws || player.ws.readyState !== 1) return;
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
    ws.close(1013, 'Esta sala aceita no máximo quatro jogadores.');
    return;
  }
  const playerId = match.registerPlayer(ws);

  ws.on('message', (raw) => {
    try {
      const data = JSON.parse(String(raw));
      const { type, payload } = data;
      if (type === 'playerState') match.handlePlayerPosition(playerId, payload || {});
      if (type === 'confirmHide') match.confirmHidePosition(playerId);
      if (type === 'selectCharacter') match.selectCharacter(playerId, payload?.member);
      if (type === 'confirmCharacterSelection') match.confirmCharacterSelection(playerId);
      if (type === 'confirmLobbyReady') match.confirmLobbyReady(playerId);
      if (type === 'startCharacterControl') match.startCharacterControl(playerId);
      if (type === 'confirmCharacterMove') match.confirmCharacterMove(playerId);
      if (type === 'setDoor') match.setDoor(playerId, payload);
      if (type === 'capture') match.handleCapture(playerId, payload?.member ?? data.member);
    } catch (error) {
      console.error('Falha ao processar mensagem do cliente:', error);
    }
  });

  ws.on('close', () => match.disconnectPlayer(playerId));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor iniciado na porta ${PORT}`);
});
