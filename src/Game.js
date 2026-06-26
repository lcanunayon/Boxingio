import * as THREE from 'three';
import { Player }        from './Player.js';
import { Opponent }      from './Opponent.js';
import { InputHandler }  from './InputHandler.js';
import { CombatSystem }  from './CombatSystem.js';
import { HUD }           from './HUD.js';

const MOUSE_SENSITIVITY = 0.0018;
const PITCH_LIMIT       = Math.PI / 3; // 60 degrees up/down

export class Game {
  constructor() {
    this._running = false;
    this._yaw     = 0;
    this._pitch   = 0;

    this._lastTime   = 0;
    this._rafHandle  = null;

    this._state = 'menu'; // 'menu' | 'fighting' | 'win' | 'lose'

    this._buildRenderer();
    this._buildScene();

    this.input   = new InputHandler(this.renderer.domElement);
    this.player  = new Player(this.camera, this.scene);
    this.opponent= new Opponent(this.scene);
    this.combat  = new CombatSystem(this.player, this.opponent);
    this.hud     = new HUD();

    this._bindUI();
    this._onResize();
    window.addEventListener('resize', () => this._onResize());
  }

  _buildRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping       = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.domElement.id = 'game-canvas';
    document.body.prepend(this.renderer.domElement);
  }

  _buildScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111114);
    this.scene.fog = new THREE.Fog(0x111114, 6, 18);

    // Camera
    this.camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 50);
    this.camera.position.set(0, 1.72, 2.8);
    this.scene.add(this.camera); // camera in scene so attached gloves render

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.35);
    this.scene.add(ambient);

    const keyLight = new THREE.DirectionalLight(0xfffbe8, 1.4);
    keyLight.position.set(2, 6, 4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width  = 1024;
    keyLight.shadow.mapSize.height = 1024;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far  = 20;
    this.scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0x8888ff, 0.4);
    fillLight.position.set(-3, 4, -2);
    this.scene.add(fillLight);

    // Ring spotlight overhead
    const spot = new THREE.SpotLight(0xffffff, 2.5, 12, Math.PI / 5, 0.3);
    spot.position.set(0, 7, 0);
    spot.target.position.set(0, 0, 0);
    spot.castShadow = true;
    this.scene.add(spot);
    this.scene.add(spot.target);

    this._buildArena();
  }

  _buildArena() {
    // Floor — dark canvas mat
    const floorGeo = new THREE.PlaneGeometry(12, 12);
    const floorMat = new THREE.MeshLambertMaterial({ color: 0x2a1f14 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Ring ropes (3 horizontal loops)
    const ropeMat = new THREE.MeshLambertMaterial({ color: 0xcc3333 });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x888866 });

    const RING = 4.0;
    for (const h of [0.60, 0.95, 1.30]) {
      const ropeGeo = new THREE.TorusGeometry(RING, 0.025, 6, 60);
      const rope = new THREE.Mesh(ropeGeo, ropeMat);
      rope.rotation.x = Math.PI / 2;
      rope.position.y = h;
      this.scene.add(rope);
    }

    // Corner posts
    for (const [sx, sz] of [[-1,  1], [1,  1], [-1, -1], [1, -1]]) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.04, 0.04, 1.6, 8),
        postMat
      );
      post.position.set(sx * RING, 0.8, sz * RING);
      this.scene.add(post);
    }

    // Audience — simple dark boxes in the background to give depth
    const audMat = new THREE.MeshLambertMaterial({ color: 0x1a1a2a });
    for (let i = 0; i < 24; i++) {
      const angle = (i / 24) * Math.PI * 2;
      const r = 5.5 + Math.random() * 1.5;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8 + Math.random() * 0.6, 0.4), audMat);
      box.position.set(Math.sin(angle) * r, 0.5, Math.cos(angle) * r);
      this.scene.add(box);
    }
  }

  _bindUI() {
    document.getElementById('start-btn').addEventListener('click', () => this.startFight());
  }

  startFight() {
    document.getElementById('overlay').classList.add('hidden');
    this.hud.showHUD();
    this.hud.setRound(1, 3);
    this._state = 'fighting';

    if (!this._running) {
      this._running = true;
      this._lastTime = performance.now();
      this._loop(this._lastTime);
    }
  }

  _loop(now) {
    this._rafHandle = requestAnimationFrame((t) => this._loop(t));

    const rawDt = (now - this._lastTime) / 1000;
    this._lastTime = now;
    // Cap dt so physics don't explode on tab-switch
    const dt = Math.min(rawDt, 0.05);

    this._update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  _update(dt) {
    if (this._state !== 'fighting') return;

    // --- Input → look ---
    const { dx, dy } = this.input.consumeMouseDelta();
    if (this.input.locked) {
      this._yaw   -= dx * MOUSE_SENSITIVITY;
      this._pitch -= dy * MOUSE_SENSITIVITY;
      this._pitch  = THREE.MathUtils.clamp(this._pitch, -PITCH_LIMIT, PITCH_LIMIT);
    }
    this.player.applyCameraRotation(this._yaw, this._pitch);

    // --- Punch input ---
    const punches = this.input.consumePunches();
    for (const type of punches) {
      this.player.tryPunch(type);
    }

    // --- Player update ---
    this.player.update(dt, this.input);

    // --- Opponent update ---
    this.opponent.update(dt, this.player.position);

    // --- Combat ---
    this.combat.update();

    for (const ev of this.combat.getEvents()) {
      if (ev.type === 'playerHit') {
        this.hud.flashHit(ev.damage);
        if (ev.ko) this._endFight('lose');
      }
    }

    if (this.opponent.isKO) this._endFight('win');

    // --- HUD ---
    this.hud.update(this.player, this.opponent);
  }

  _endFight(result) {
    this._state = 'over';
    const overlay = document.getElementById('overlay');
    overlay.querySelector('h1').textContent = result === 'win' ? 'KO!' : 'DOWN!';
    overlay.querySelector('p').textContent  = result === 'win'
      ? 'You knocked out the opponent.'
      : 'You were knocked out.';
    overlay.querySelector('button').textContent = 'REMATCH';
    overlay.classList.remove('hidden');

    // Rematch — reset game state on next click
    document.getElementById('start-btn').onclick = () => this._resetAndStart();
  }

  _resetAndStart() {
    // Remove old opponent model
    this.scene.remove(this.opponent.group);

    // Re-create player/opponent state (camera stays)
    this.player.health  = this.player.maxHealth;
    this.player.stamina = this.player.maxStamina;
    this.player.leftPunch.reset();
    this.player.rightPunch.reset();
    this.player.position.set(0, 1.72, 2.8);
    this._yaw   = 0;
    this._pitch = 0;

    this.opponent = new Opponent(this.scene);
    this.combat   = new CombatSystem(this.player, this.opponent);

    this.startFight();
  }

  _onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }
}
