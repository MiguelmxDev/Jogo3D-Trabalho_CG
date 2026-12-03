/* ---------- Músicas ----------
   Uma trilha por momento do jogo, sempre em loop (ao acabar, volta do começo):
     lobby e sorteio            -> audio/lobby.mp3
     escolha de personagem e    -> audio/escondendo.mp3
     fase de esconder
     fase de procura e fim      -> audio/procurando.mp3
   A troca entre trilhas é um crossfade. O navegador só libera som depois de um clique
   ou tecla do jogador, então a música começa na primeira interação. */

const MUSIC_TRACKS = {
  lobby: 'audio/lobby.mp3',
  hide: 'audio/escondendo.mp3',
  seek: 'audio/procurando.mp3',
};
const MUSIC_TRACK_BY_PHASE = {
  lobby: 'lobby',
  roleReveal: 'lobby',
  characterSelect: 'hide',
  hide: 'hide',
  seek: 'seek',
  finished: 'seek',
};
const MUSIC_VOLUME = 0.4;
const MUSIC_FADE_SECONDS = 1.5;
const MUSIC_MUTED_STORAGE_KEY = 'hideSeekMusicMuted';

const music = {
  players: {},
  fade: {},           // 0..1 de cada trilha (crossfade)
  unlocked: false,
  lastUpdate: 0,
  muted: localStorage.getItem(MUSIC_MUTED_STORAGE_KEY) === '1',
  button: null,
};

Object.entries(MUSIC_TRACKS).forEach(([name, src]) => {
  const audio = new Audio(src);
  audio.loop = true;
  audio.preload = name === 'lobby' ? 'auto' : 'metadata';
  audio.volume = 0;
  music.players[name] = audio;
  music.fade[name] = 0;
});

function unlockMusic() {
  music.unlocked = true;
}

function setMusicMuted(muted) {
  music.muted = muted;
  localStorage.setItem(MUSIC_MUTED_STORAGE_KEY, muted ? '1' : '0');
  if (music.button) {
    music.button.textContent = muted ? '🔇' : '🔊';
    music.button.title = muted ? 'Ligar música' : 'Desligar música';
  }
}

// Chamada a cada quadro pelo game.js com a fase atual. O fade usa o relógio real
// (não o passo limitado do jogo), então dura o mesmo em qualquer FPS.
function updateMusic(phase) {
  const now = performance.now();
  const elapsed = music.lastUpdate ? Math.min(0.5, (now - music.lastUpdate) / 1000) : 0;
  music.lastUpdate = now;
  const current = music.unlocked ? MUSIC_TRACK_BY_PHASE[phase] || null : null;
  const step = elapsed / MUSIC_FADE_SECONDS;
  Object.entries(music.players).forEach(([name, audio]) => {
    const target = name === current ? 1 : 0;
    if (target === 1 && audio.paused) {
      // Trilha que estava parada começa do início.
      if (music.fade[name] === 0) audio.currentTime = 0;
      audio.play().catch(() => {});
    }
    music.fade[name] = target > music.fade[name]
      ? Math.min(1, music.fade[name] + step)
      : Math.max(0, music.fade[name] - step);
    audio.volume = music.muted ? 0 : MUSIC_VOLUME * music.fade[name];
    if (music.fade[name] === 0 && !audio.paused) audio.pause();
  });
}

['pointerdown', 'keydown'].forEach((type) => {
  window.addEventListener(type, unlockMusic, { capture: true });
});

window.addEventListener('DOMContentLoaded', () => {
  music.button = document.getElementById('musicToggle');
  if (!music.button) return;
  setMusicMuted(music.muted);
  music.button.addEventListener('click', (event) => {
    event.stopPropagation();
    setMusicMuted(!music.muted);
    music.button.blur();
  });
});
