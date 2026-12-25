/**
 * Système audio multijoueur pour les rangs de Style du Fiel-Lame (D → SSS).
 * - Mode "auto" : joue un fichier audio personnalisé (D.mp3 .. SSS.mp3 / .ogg / .wav)
 *   pour TOUS les joueurs via `foundry.audio.AudioHelper.play(..., true)`.
 * - Si aucun fichier audio n'est présent, bascule automatiquement sur un annonceur vocal
 *   dramatique (Web Speech API + impact sonore) diffusé à tous les clients via socket Foundry.
 */

import { STYLE_RANKS } from "./fl-engine.mjs";

export const MODULE_ID = "dnd5e-classes-homebrew";
const SOCKET_NAME = `module.${MODULE_ID}`;

const ANNOUNCER_LINES = Object.freeze({
  D: "Dismal!",
  C: "Crazy!",
  B: "Badass!",
  A: "Apocalyptic!",
  S: "Savage!",
  SS: "Sick Skills!",
  SSS: "Smokin' Sexy Style!"
});

/**
 * Enregistre les paramètres Foundry VTT pour l'annonceur de Style.
 */
export function registerFielLameAudioSettings() {
  game.settings.register(MODULE_ID, "fielLameSoundsEnabled", {
    name: "Fiel-Lame : Annonceur de Style (Audio)",
    hint: "Joue un effet vocal pour tous les joueurs lors des montées de rang de Style (D → SSS).",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "fielLameSoundMode", {
    name: "Fiel-Lame : Mode Audio",
    hint: "Auto utilise vos fichiers audio DMC s'ils existent, sinon la voix synthétisée intégrée.",
    scope: "world",
    config: true,
    type: String,
    choices: {
      auto: "Automatique (Fichier audio perso → sinon Voix intégrée)",
      files: "Fichiers audio personnalisés uniquement",
      tts: "Voix synthétisée intégrée uniquement"
    },
    default: "auto"
  });

  game.settings.register(MODULE_ID, "fielLameSoundDir", {
    name: "Fiel-Lame : Dossier des sons de Style",
    hint: "Dossier contenant D.mp3, C.mp3, B.mp3, A.mp3, S.mp3, SS.mp3, SSS.mp3 (ou .ogg / .wav).",
    scope: "world",
    config: true,
    type: String,
    filePicker: "folder",
    default: `modules/${MODULE_ID}/sounds/fiel-lame`
  });

  game.settings.register(MODULE_ID, "fielLameSoundExt", {
    name: "Fiel-Lame : Extension des fichiers audio",
    hint: "Format de vos fichiers audio personnalisés (mp3, ogg ou wav).",
    scope: "world",
    config: true,
    type: String,
    choices: { mp3: ".mp3", ogg: ".ogg", wav: ".wav" },
    default: "mp3"
  });

  game.settings.register(MODULE_ID, "fielLameSoundVolume", {
    name: "Fiel-Lame : Volume de l'annonceur",
    hint: "Volume local de l'annonceur de Style pour votre navigateur.",
    scope: "client",
    config: true,
    type: Number,
    range: { min: 0, max: 1, step: 0.05 },
    default: 0.85
  });
}

/**
 * Initialise l'écouteur socket pour diffuser la voix synthétisée à tous les clients connectés.
 */
export function registerFielLameAudioSocket() {
  game.socket?.on(SOCKET_NAME, (payload) => {
    if (payload?.type === "fielLameAnnouncer") {
      playLocalSynthesizedAnnouncer(payload.letter);
    }
  });
}

/**
 * Joue localement un court impact sonore + la voix synthétisée dramatique.
 * @param {string} letter
 */
function playLocalSynthesizedAnnouncer(letter) {
  if (!game.settings.get(MODULE_ID, "fielLameSoundsEnabled")) return;
  const volume = game.settings.get(MODULE_ID, "fielLameSoundVolume") ?? 0.85;
  if (volume <= 0) return;

  const line = ANNOUNCER_LINES[letter] ?? letter;

  // Petit impact synthétique Web Audio (non bloquant)
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const rankIdx = STYLE_RANKS.find(r => r.letter === letter)?.index ?? 0;
      osc.type = rankIdx >= 4 ? "sawtooth" : "triangle";
      osc.frequency.setValueAtTime(140 + rankIdx * 35, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(55, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.18 * volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.2);
      setTimeout(() => ctx.close().catch(() => {}), 300);
    }
  } catch {
    // Ignore si Web Audio bloqué avant interaction
  }

  // Annonceur vocal via Web Speech API
  try {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(line);
      utter.lang = "en-US";
      utter.volume = Math.max(0, Math.min(1, volume));
      utter.pitch = letter === "SSS" ? 0.65 : letter === "D" ? 0.55 : 0.75;
      utter.rate = letter === "SSS" ? 0.92 : 1.02;
      window.speechSynthesis.speak(utter);
    }
  } catch {
    // Ignore silencieusement si speechSynthesis indisponible
  }
}

/**
 * Vérifie si un fichier audio existe sur le serveur Foundry.
 * @param {string} url
 */
async function audioFileExists(url) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Diffuse l'effet sonore du rang de Style (`D` à `SSS`) à TOUS les joueurs connectés.
 * @param {number|string} rankOrLetter Index (0..6) ou lettre ("D".."SSS")
 */
export async function playStyleRankSound(rankOrLetter) {
  if (typeof game === "undefined" || !game.settings?.get(MODULE_ID, "fielLameSoundsEnabled")) return;

  const letter = typeof rankOrLetter === "number"
    ? (STYLE_RANKS[rankOrLetter]?.letter ?? "D")
    : String(rankOrLetter || "D").toUpperCase();

  const mode = game.settings.get(MODULE_ID, "fielLameSoundMode") ?? "auto";
  const volume = game.settings.get(MODULE_ID, "fielLameSoundVolume") ?? 0.85;
  const dir = (game.settings.get(MODULE_ID, "fielLameSoundDir") || `modules/${MODULE_ID}/sounds/fiel-lame`).replace(/\/+$/, "");
  const ext = game.settings.get(MODULE_ID, "fielLameSoundExt") || "mp3";
  const fileUrl = `${dir}/${letter}.${ext}`;

  if (mode === "files" || mode === "auto") {
    const exists = await audioFileExists(fileUrl);
    if (exists) {
      const AudioHelperCls = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
      await AudioHelperCls.play({ src: fileUrl, volume, autoplay: true, loop: false }, true);
      return;
    }
    if (mode === "files") return;
  }

  // Fallback / mode TTS : joue localement + diffuse à tous les autres clients via socket
  playLocalSynthesizedAnnouncer(letter);
  game.socket?.emit(SOCKET_NAME, { type: "fielLameAnnouncer", letter });
}
