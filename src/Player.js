import * as THREE from 'three';

// Punch definitions: name → { staminaCost, baseDamage, headMult, bodyMult, speed, range }
export const PUNCH_DEFS = {
  leftJab:    { staminaCost: 8,  baseDamage: 6,  headMult: 1.0, bodyMult: 0.6, speed: 1.8, range: 1.8 },
  rightCross: { staminaCost: 14, baseDamage: 14, headMult: 1.0, bodyMult: 0.7, speed: 1.2, range: 2.0 },
  leftHook:   { staminaCost: 18, baseDamage: 12, headMult: 1.2, bodyMult: 0.8, speed: 1.1, range: 1.6 },
  rightHook:  { staminaCost: 18, baseDamage: 12, headMult: 1.2, bodyMult: 0.8, speed: 1.1, range: 1.6 },
};

// Per-glove rest, windup, and extension positions in camera-local space
const GLOVE_POSES = {
  rest: {
    left:  new THREE.Vector3(-0.30, -0.33, -0.52),
    right: new THREE.Vector3( 0.30, -0.33, -0.52),
  },
  guard: {
    left:  new THREE.Vector3(-0.20, -0.12, -0.42),
    right: new THREE.Vector3( 0.20, -0.12, -0.42),
  },
  lowGuard: {
    left:  new THREE.Vector3(-0.22, -0.38, -0.42),
    right: new THREE.Vector3( 0.22, -0.38, -0.42),
  },
  windup: {
    leftJab:    { left:  new THREE.Vector3(-0.38, -0.32, -0.38), right: null },
    rightCross: { left:  null, right: new THREE.Vector3( 0.40, -0.28, -0.38) },
    leftHook:   { left:  new THREE.Vector3(-0.42, -0.22, -0.38), right: null },
    rightHook:  { left:  null, right: new THREE.Vector3( 0.42, -0.22, -0.38) },
  },
  extend: {
    leftJab:    { left:  new THREE.Vector3(-0.08, -0.12, -1.00), right: null },
    rightCross: { left:  null, right: new THREE.Vector3( 0.08, -0.12, -1.00) },
    leftHook:   { left:  new THREE.Vector3( 0.12, -0.10, -0.90), right: null },
    rightHook:  { left:  null, right: new THREE.Vector3(-0.12, -0.10, -0.90) },
  },
};

// Which glove each punch animates
const PUNCH_SIDE = {
  leftJab: 'left', rightCross: 'right', leftHook: 'left', rightHook: 'right',
};

export class PunchState {
  constructor() {
    this.active = false;
    this.type   = null;     // punch type key
    this.phase  = 'idle';   // 'windup' | 'extend' | 'recover'
    this.t      = 0;        // 0-1 within phase
    this.hitLanded = false; // so we only deal damage once per punch
  }
  reset() {
    this.active = false; this.type = null;
    this.phase = 'idle'; this.t = 0; this.hitLanded = false;
  }
}

export class Player {
  constructor(camera, scene) {
    this.camera = camera;
    this.scene  = scene;

    this.health    = 100;
    this.maxHealth = 100;
    this.stamina    = 100;
    this.maxStamina = 100;

    // Camera yaw/pitch (radians) — we rotate camera directly
    this.yaw   = 0;
    this.pitch = 0;

    // World position (eye level)
    this.position = new THREE.Vector3(0, 1.72, 2.8);

    this.leftPunch  = new PunchState();
    this.rightPunch = new PunchState();

    // Guard
    this.guardMode = 'none'; // 'high' | 'low' | 'none'

    // Camera shake
    this._shake = 0;
    this._shakeDx = 0;
    this._shakeDy = 0;

    // Idle sway
    this._swayT = 0;

    this._buildGloves();
  }

  _buildGloves() {
    const geo = new THREE.BoxGeometry(0.13, 0.15, 0.18);

    const leftMat  = new THREE.MeshLambertMaterial({ color: 0xdd2222 });
    const rightMat = new THREE.MeshLambertMaterial({ color: 0x2255dd });

    this.leftGloveMesh  = new THREE.Mesh(geo, leftMat);
    this.rightGloveMesh = new THREE.Mesh(geo, rightMat);

    // Attach to camera so they follow head rotation automatically
    this.camera.add(this.leftGloveMesh);
    this.camera.add(this.rightGloveMesh);

    this.leftGloveMesh.position.copy(GLOVE_POSES.rest.left);
    this.rightGloveMesh.position.copy(GLOVE_POSES.rest.right);
  }

  // Called each frame. dt in seconds.
  update(dt, input) {
    this._handleMovement(dt, input);
    this._handleGuard(input);
    this._handleStamina(dt);
    this._updatePunchAnimations(dt);
    this._updateGlovePoses(dt);
    this._updateCameraShake(dt);
    this._updateSway(dt);
  }

  _handleMovement(dt, input) {
    const speed = 1.4; // m/s
    const dir = new THREE.Vector3();

    // Forward/back = along camera flat direction
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right   = new THREE.Vector3( Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    if (input.movingForward) dir.addScaledVector(forward,  speed * dt);
    if (input.movingBack)    dir.addScaledVector(forward, -speed * dt);
    if (input.movingLeft)    dir.addScaledVector(right,   -speed * dt * 0.7);
    if (input.movingRight)   dir.addScaledVector(right,    speed * dt * 0.7);

    // Clamp position so player stays in ring-ish area
    this.position.add(dir);
    this.position.x = THREE.MathUtils.clamp(this.position.x, -2.5, 2.5);
    this.position.z = THREE.MathUtils.clamp(this.position.z,  0.8, 4.0);

    this.camera.position.copy(this.position);
  }

  _handleGuard(input) {
    if (input.highGuard)      this.guardMode = 'high';
    else if (input.lowGuard)  this.guardMode = 'low';
    else                      this.guardMode = 'none';
  }

  _handleStamina(dt) {
    const guardDrain = (this.guardMode !== 'none') ? 6 : 0;
    const punchingLeft  = this.leftPunch.active;
    const punchingRight = this.rightPunch.active;
    const drain = guardDrain;

    if (!punchingLeft && !punchingRight && this.guardMode === 'none') {
      this.stamina = Math.min(this.maxStamina, this.stamina + 22 * dt);
    } else {
      this.stamina = Math.max(0, this.stamina - drain * dt);
    }
  }

  // Attempt to start a punch. Returns false if blocked by stamina or already punching same side.
  tryPunch(type) {
    const side = PUNCH_SIDE[type];
    const state = side === 'left' ? this.leftPunch : this.rightPunch;
    const def   = PUNCH_DEFS[type];

    if (state.active) return false;
    if (this.stamina < def.staminaCost * 0.5) return false; // too gassed

    this.stamina = Math.max(0, this.stamina - def.staminaCost);

    state.active = true;
    state.type   = type;
    state.phase  = 'windup';
    state.t      = 0;
    state.hitLanded = false;
    return true;
  }

  _updatePunchAnimations(dt) {
    this._stepPunch(this.leftPunch,  dt);
    this._stepPunch(this.rightPunch, dt);
  }

  _stepPunch(state, dt) {
    if (!state.active) return;

    const def   = PUNCH_DEFS[state.type];
    const speed = def.speed;

    const phaseSpeed = {
      windup:  speed * 3.5,
      extend:  speed * 5.0,
      recover: speed * 2.2,
    };

    state.t += dt * phaseSpeed[state.phase];

    if (state.t >= 1) {
      state.t = 0;
      if (state.phase === 'windup')  state.phase = 'extend';
      else if (state.phase === 'extend')  state.phase = 'recover';
      else { state.reset(); }
    }
  }

  // Returns { type, phase, t } if a punch is at contact point (extend phase, t ~0.5+)
  getPunchContactInfo() {
    const results = [];
    for (const state of [this.leftPunch, this.rightPunch]) {
      if (state.active && state.phase === 'extend' && state.t >= 0.45 && !state.hitLanded) {
        results.push(state);
      }
    }
    return results;
  }

  markHitLanded(state) { state.hitLanded = true; }

  _updateGlovePoses(dt) {
    this._applyGlovePose(this.leftGloveMesh,  'left',  this.leftPunch,  dt);
    this._applyGlovePose(this.rightGloveMesh, 'right', this.rightPunch, dt);
  }

  _applyGlovePose(mesh, side, state, dt) {
    let target;
    if (!state.active) {
      // Rest or guard
      if (this.guardMode === 'high')     target = GLOVE_POSES.guard[side];
      else if (this.guardMode === 'low') target = GLOVE_POSES.lowGuard[side];
      else                               target = GLOVE_POSES.rest[side];
    } else {
      const poses = GLOVE_POSES;
      const wu = poses.windup[state.type][side] || poses.rest[side];
      const ex = poses.extend[state.type][side] || poses.rest[side];
      const re = poses.rest[side];

      if (state.phase === 'windup')  target = wu.clone().lerp(wu, state.t); // stays at windup briefly
      else if (state.phase === 'extend')  target = wu.clone().lerp(ex, _easeOut(state.t));
      else                                target = ex.clone().lerp(re, _easeIn(state.t));
    }

    mesh.position.lerp(target, Math.min(1, dt * 28));
  }

  _updateCameraShake(dt) {
    if (this._shake <= 0) return;
    this._shake -= dt * 6;
    if (this._shake < 0) { this._shake = 0; return; }

    const amp = this._shake * 0.04;
    this._shakeDx = (Math.random() - 0.5) * amp;
    this._shakeDy = (Math.random() - 0.5) * amp;
  }

  applyShake(intensity) { this._shake = Math.min(1, this._shake + intensity); }

  _updateSway(dt) {
    this._swayT += dt * 0.9;
    const swayX =  Math.sin(this._swayT * 1.1) * 0.003;
    const swayY =  Math.sin(this._swayT * 2.2) * 0.0015;

    // Apply to gloves for subtle idle breathing movement
    this.leftGloveMesh.position.x  += swayX;
    this.rightGloveMesh.position.x += swayX;
    this.leftGloveMesh.position.y  += swayY;
    this.rightGloveMesh.position.y += swayY;
  }

  // Apply camera yaw/pitch from input, including shake offset
  applyCameraRotation(yaw, pitch) {
    this.yaw   = yaw;
    this.pitch = pitch;

    const euler = new THREE.Euler(
      pitch + this._shakeDy,
      yaw   + this._shakeDx,
      0, 'YXZ'
    );
    this.camera.quaternion.setFromEuler(euler);
  }

  takeDamage(amount) {
    this.health = Math.max(0, this.health - amount);
    this.applyShake(amount / 20);
    return this.health <= 0;
  }

  // World-space glove tip position for hit detection
  getGloveTipWorld(side) {
    const mesh = side === 'left' ? this.leftGloveMesh : this.rightGloveMesh;
    const tip = new THREE.Vector3(0, 0, -0.1); // front of glove
    mesh.localToWorld(tip);
    return tip;
  }

  get staminaRatio() { return this.stamina / this.maxStamina; }
  get healthRatio()  { return this.health  / this.maxHealth; }
  get isKO()         { return this.health <= 0; }
}

function _easeOut(t) { return 1 - (1 - t) ** 2; }
function _easeIn(t)  { return t * t; }
