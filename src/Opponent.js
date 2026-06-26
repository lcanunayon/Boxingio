import * as THREE from 'three';

// AI states
const S = { IDLE: 0, APPROACH: 1, CIRCLE: 2, ATTACKING: 3, DEFENDING: 4, STUNNED: 5, KO: 6 };

// Opponent punch definitions
export const OPP_PUNCH_DEFS = {
  jab:      { baseDamage: 8,  headMult: 1.0, bodyMult: 0.6, telegraphTime: 0.25, speed: 1.6 },
  cross:    { baseDamage: 16, headMult: 1.0, bodyMult: 0.7, telegraphTime: 0.40, speed: 1.0 },
  hook:     { baseDamage: 13, headMult: 1.2, bodyMult: 0.9, telegraphTime: 0.35, speed: 1.1 },
  uppercut: { baseDamage: 18, headMult: 1.5, bodyMult: 0.5, telegraphTime: 0.45, speed: 0.9 },
};

export class Opponent {
  constructor(scene) {
    this.scene = scene;

    this.health    = 100;
    this.maxHealth = 100;

    // World position (root, at feet)
    this.position = new THREE.Vector3(0, 0, -1.2);

    // Current state
    this.state      = S.IDLE;
    this.stateTimer = 0;

    // Punch state
    this.currentPunch = null;  // null or { type, phase:'telegraph'|'extend'|'recover', t:0-1, hitLanded }
    this.guardMode    = 'none'; // 'high' | 'low' | 'none'

    // Hit flash for visual feedback
    this._flashTimer = 0;

    // AI cooldowns
    this._attackCooldown  = 1.5;
    this._defendCooldown  = 0;
    this._circleDir       = 1;
    this._circleSwitchT   = 0;

    this._buildModel(scene);
  }

  _buildModel(scene) {
    this.group = new THREE.Group();
    this.group.position.copy(this.position);
    scene.add(this.group);

    const mat      = new THREE.MeshLambertMaterial({ color: 0x888888 });
    const matHead  = new THREE.MeshLambertMaterial({ color: 0xffcc99 });
    const matGlove = new THREE.MeshLambertMaterial({ color: 0x555566 });
    this._mats = [mat, matHead, matGlove];

    // Torso
    this.torso = _box(0.42, 0.50, 0.28, mat);
    this.torso.position.set(0, 1.20, 0);
    this.group.add(this.torso);

    // Head
    this.head = _box(0.28, 0.30, 0.26, matHead);
    this.head.position.set(0, 1.72, 0);
    this.group.add(this.head);

    // Neck
    const neck = _box(0.12, 0.12, 0.12, mat);
    neck.position.set(0, 1.55, 0);
    this.group.add(neck);

    // Hips
    this.hips = _box(0.38, 0.20, 0.26, mat);
    this.hips.position.set(0, 0.92, 0);
    this.group.add(this.hips);

    // Upper arms (shoulder pivots)
    this.leftShoulderPivot  = _pivot(this.group, -0.28, 1.38, 0);
    this.rightShoulderPivot = _pivot(this.group,  0.28, 1.38, 0);

    this.leftUpperArm  = _box(0.13, 0.26, 0.13, mat);
    this.leftUpperArm.position.set(0, -0.13, 0);
    this.leftShoulderPivot.add(this.leftUpperArm);

    this.rightUpperArm  = _box(0.13, 0.26, 0.13, mat);
    this.rightUpperArm.position.set(0, -0.13, 0);
    this.rightShoulderPivot.add(this.rightUpperArm);

    // Forearm/glove pivots (at elbow)
    this.leftElbowPivot  = _pivot(this.leftShoulderPivot,  0, -0.26, 0);
    this.rightElbowPivot = _pivot(this.rightShoulderPivot, 0, -0.26, 0);

    this.leftForearm  = _box(0.12, 0.24, 0.12, mat);
    this.leftForearm.position.set(0, -0.12, 0);
    this.leftElbowPivot.add(this.leftForearm);

    this.rightForearm  = _box(0.12, 0.24, 0.12, mat);
    this.rightForearm.position.set(0, -0.12, 0);
    this.rightElbowPivot.add(this.rightForearm);

    // Gloves
    this.leftGlove  = _box(0.16, 0.18, 0.22, matGlove);
    this.leftGlove.position.set(0, -0.30, 0);
    this.leftElbowPivot.add(this.leftGlove);

    this.rightGlove  = _box(0.16, 0.18, 0.22, matGlove);
    this.rightGlove.position.set(0, -0.30, 0);
    this.rightElbowPivot.add(this.rightGlove);

    // Legs
    for (const side of [-1, 1]) {
      const upper = _box(0.16, 0.36, 0.16, mat);
      upper.position.set(side * 0.10, 0.54, 0);
      this.group.add(upper);
      const lower = _box(0.14, 0.34, 0.14, mat);
      lower.position.set(side * 0.10, 0.17, 0);
      this.group.add(lower);
      const foot = _box(0.16, 0.08, 0.28, mat);
      foot.position.set(side * 0.10, 0.04, 0.04);
      this.group.add(foot);
    }

    // Idle arm pose
    this._setArmIdle();
  }

  _setArmIdle() {
    // Arms slightly out and bent — guard up position
    this.leftShoulderPivot.rotation.z  =  0.3;
    this.leftShoulderPivot.rotation.x  = -0.5;
    this.rightShoulderPivot.rotation.z = -0.3;
    this.rightShoulderPivot.rotation.x = -0.5;
    this.leftElbowPivot.rotation.x     = -0.8;
    this.rightElbowPivot.rotation.x    = -0.8;
  }

  _setArmGuardHigh() {
    this.leftShoulderPivot.rotation.z  =  0.1;
    this.leftShoulderPivot.rotation.x  = -1.0;
    this.rightShoulderPivot.rotation.z = -0.1;
    this.rightShoulderPivot.rotation.x = -1.0;
    this.leftElbowPivot.rotation.x     = -1.2;
    this.rightElbowPivot.rotation.x    = -1.2;
  }

  update(dt, playerPos) {
    this.stateTimer += dt;
    this._attackCooldown  = Math.max(0, this._attackCooldown  - dt);
    this._defendCooldown  = Math.max(0, this._defendCooldown  - dt);
    this._circleSwitchT   = Math.max(0, this._circleSwitchT   - dt);
    this._flashTimer      = Math.max(0, this._flashTimer - dt);

    if (this.state === S.KO) return;

    // Update flash tint
    this._applyFlash();

    // Update punch animation if active
    if (this.currentPunch) this._stepPunch(dt);

    // AI state machine
    this._runAI(dt, playerPos);

    // Apply arm animations
    this._animateArms(dt);

    // Sync group position
    this.group.position.copy(this.position);

    // Face the player (rotate around Y)
    const dx = playerPos.x - this.position.x;
    const dz = playerPos.z - this.position.z;
    this.group.rotation.y = Math.atan2(dx, dz);
  }

  _runAI(dt, playerPos) {
    const dist = this.position.distanceTo(new THREE.Vector3(playerPos.x, this.position.y, playerPos.z));

    switch (this.state) {
      case S.IDLE:
        if (this.stateTimer > 0.8) this._setState(S.APPROACH);
        break;

      case S.APPROACH:
        this._moveToward(playerPos, dt, 1.2);
        if (dist < 1.6) this._setState(S.CIRCLE);
        break;

      case S.CIRCLE:
        this._circlePlayer(playerPos, dt);
        if (dist > 2.5) { this._setState(S.APPROACH); break; }
        if (this._attackCooldown <= 0 && dist < 1.8) {
          this._setState(S.ATTACKING);
        }
        // Occasionally defend
        if (this._defendCooldown <= 0 && Math.random() < 0.008) {
          this._setState(S.DEFENDING);
        }
        break;

      case S.ATTACKING:
        if (!this.currentPunch) {
          this._launchPunch();
        }
        // Return to circling once punch animation finishes
        if (this.currentPunch === null && this.stateTimer > 0.1) {
          this._attackCooldown = 1.0 + Math.random() * 1.5;
          this._setState(S.CIRCLE);
        }
        break;

      case S.DEFENDING:
        this.guardMode = 'high';
        if (this.stateTimer > 0.6 + Math.random() * 0.5) {
          this.guardMode = 'none';
          this._defendCooldown = 2.0;
          this._setState(S.CIRCLE);
        }
        break;

      case S.STUNNED:
        if (this.stateTimer > 0.5) this._setState(S.CIRCLE);
        break;
    }
  }

  _setState(s) { this.state = s; this.stateTimer = 0; }

  _moveToward(target, dt, speed) {
    const dx = target.x - this.position.x;
    const dz = target.z - this.position.z;
    const len = Math.sqrt(dx * dx + dz * dz);
    if (len < 0.01) return;
    this.position.x += (dx / len) * speed * dt;
    this.position.z += (dz / len) * speed * dt;
  }

  _circlePlayer(target, dt) {
    if (this._circleSwitchT <= 0) {
      this._circleDir = Math.random() < 0.5 ? 1 : -1;
      this._circleSwitchT = 0.8 + Math.random();
    }
    // Orbit at ~1.5m radius
    const dx = this.position.x - target.x;
    const dz = this.position.z - target.z;
    const angle = Math.atan2(dx, dz);
    const speed = 1.0 * dt;
    const newAngle = angle + speed * this._circleDir;
    const r = 1.55;
    this.position.x = target.x + Math.sin(newAngle) * r;
    this.position.z = target.z + Math.cos(newAngle) * r;
  }

  _launchPunch() {
    const types = ['jab', 'jab', 'cross', 'hook'];
    const type  = types[Math.floor(Math.random() * types.length)];
    this.currentPunch = { type, phase: 'telegraph', t: 0, hitLanded: false };
  }

  _stepPunch(dt) {
    const p   = this.currentPunch;
    const def = OPP_PUNCH_DEFS[p.type];
    const speeds = { telegraph: 1.0 / def.telegraphTime, extend: def.speed * 4, recover: def.speed * 2 };

    p.t += dt * speeds[p.phase];
    if (p.t >= 1) {
      p.t = 0;
      if (p.phase === 'telegraph') p.phase = 'extend';
      else if (p.phase === 'extend') p.phase = 'recover';
      else this.currentPunch = null;
    }
  }

  // Returns punch contact info if the punch is at the hitting frame
  getPunchContactInfo() {
    const p = this.currentPunch;
    if (!p) return null;
    if (p.phase === 'extend' && p.t >= 0.4 && !p.hitLanded) return p;
    return null;
  }

  markHitLanded(p) { p.hitLanded = true; }

  _animateArms(dt) {
    if (!this.currentPunch) {
      if (this.guardMode === 'high') this._setArmGuardHigh();
      else this._setArmIdle();
      return;
    }
    const p = this.currentPunch;
    const isPunchingRight = p.type === 'cross' || p.type === 'rightHook';
    const pivot   = isPunchingRight ? this.rightShoulderPivot : this.leftShoulderPivot;
    const ePivot  = isPunchingRight ? this.rightElbowPivot    : this.leftElbowPivot;
    const oppPivot  = isPunchingRight ? this.leftShoulderPivot  : this.rightShoulderPivot;
    const oppEPivot = isPunchingRight ? this.leftElbowPivot     : this.rightElbowPivot;

    // Non-punching arm stays guarded
    oppPivot.rotation.x  = -1.0;
    oppEPivot.rotation.x = -1.2;
    oppPivot.rotation.z  = isPunchingRight ? 0.1 : -0.1;

    // Punching arm
    let shoulderX, elbowX;
    if (p.phase === 'telegraph') {
      shoulderX = THREE.MathUtils.lerp(-0.5, -0.2, p.t);
      elbowX    = THREE.MathUtils.lerp(-0.8, -0.3, p.t);
    } else if (p.phase === 'extend') {
      shoulderX = THREE.MathUtils.lerp(-0.2, -1.3, _easeOut(p.t));
      elbowX    = THREE.MathUtils.lerp(-0.3,  0.1, _easeOut(p.t));
    } else {
      shoulderX = THREE.MathUtils.lerp(-1.3, -0.5, p.t);
      elbowX    = THREE.MathUtils.lerp( 0.1, -0.8, p.t);
    }
    pivot.rotation.x  = shoulderX;
    pivot.rotation.z  = isPunchingRight ? -0.05 : 0.05;
    ePivot.rotation.x = elbowX;
  }

  _applyFlash() {
    const flash = this._flashTimer > 0 ? Math.min(1, this._flashTimer * 4) : 0;
    const c = new THREE.Color(0x888888).lerp(new THREE.Color(0xffffff), flash);
    this._mats[0].color.copy(c);
  }

  takeDamage(amount) {
    this.health = Math.max(0, this.health - amount);
    this._flashTimer = 0.18;
    if (this.health <= 0) {
      this._setState(S.KO);
      this._doKOPose();
    } else if (amount > 10) {
      this._setState(S.STUNNED);
    } else {
      // Light hit — cancel attack, brief stun
      this.currentPunch = null;
      if (this.state === S.ATTACKING) this._setState(S.STUNNED);
    }
  }

  _doKOPose() {
    this.group.rotation.x = -0.9;
    this.group.position.y = -0.4;
  }

  // World-space position of the punching glove tip
  getGloveTipWorld() {
    const p = this.currentPunch;
    if (!p) return null;
    const isPunchingRight = p.type === 'cross';
    const glove = isPunchingRight ? this.rightGlove : this.leftGlove;
    const tip = new THREE.Vector3(0, -0.09, -0.11);
    return glove.localToWorld(tip);
  }

  // Box for hit detection: head and body regions
  getHitBoxes() {
    return {
      head: new THREE.Box3(
        this.position.clone().add(new THREE.Vector3(-0.18, 1.50, -0.18)),
        this.position.clone().add(new THREE.Vector3( 0.18, 1.90,  0.18))
      ),
      body: new THREE.Box3(
        this.position.clone().add(new THREE.Vector3(-0.25, 0.85, -0.20)),
        this.position.clone().add(new THREE.Vector3( 0.25, 1.48,  0.20))
      ),
    };
  }

  get isTelegraphing() {
    return this.currentPunch?.phase === 'telegraph';
  }

  get healthRatio() { return this.health / this.maxHealth; }
  get isKO()        { return this.state === S.KO; }
  get stateLabel() {
    return ['IDLE','APPROACH','CIRCLE','ATTACKING','DEFENDING','STUNNED','KO'][this.state];
  }
}

function _box(w, h, d, mat) {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
}

function _pivot(parent, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

function _easeOut(t) { return 1 - (1 - t) ** 2; }
