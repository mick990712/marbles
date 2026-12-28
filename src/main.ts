import './style.css';
import { GameAudio } from './game/audio';
import { GameEngine } from './game/engine';
import { GameUI } from './game/ui';

const canvas = document.querySelector<HTMLCanvasElement>('#game-canvas');
if (!canvas) throw new Error('找不到遊戲畫布。');

const audio = new GameAudio();
let engine: GameEngine;
const ui = new GameUI({
  start: () => engine.start(),
  restart: () => engine.restart(),
  togglePause: () => engine.togglePause(),
  toggleMute: () => engine.toggleMute(),
  useRecall: () => engine.useRecall(),
  recover: () => engine.recover(),
  setSpeed: (speed) => engine.setSpeed(speed),
  chooseReward: (selection) => engine.chooseReward(selection),
});
engine = new GameEngine(canvas, ui, audio);
window.addEventListener('beforeunload', () => engine.destroy(), { once: true });
