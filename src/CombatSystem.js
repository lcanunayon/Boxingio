import * as THREE from 'three';
import { PUNCH_DEFS } from './Player.js';
import { OPP_PUNCH_DEFS } from './Opponent.js';

// Block effectiveness: how much damage is absorbed per guard type vs zone
const BLOCK = {
  high: { head: 0.82, body: 0.05 },
  low:  { head: 0.05, body: 0.82 },
  none: { head: 0.00, body: 0.00 },
};

export class CombatSystem {
  constructor(player, opponent) {
    this.player   = player;
    this.opponent = opponent;

    this.events = []; // { type:'playerHit'|'opponentHit', zone, damage, punch }
  }

  // Call once per frame after player/opponent are updated
  update() {
    this.events.length = 0;
    this._checkPlayerPunches();
    this._checkOpponentPunches();
  }

  _checkPlayerPunches() {
    const contacts = this.player.getPunchContactInfo();
    for (const state of contacts) {
      const def  = PUNCH_DEFS[state.type];
      const hitBoxes = this.opponent.getHitBoxes();
      const side = _punchSide(state.type);
      const gloveTip = this.player.getGloveTipWorld(side);

      // Check which zone the glove tip is in
      let zone = null;
      if (hitBoxes.head.containsPoint(gloveTip)) zone = 'head';
      else if (hitBoxes.body.containsPoint(gloveTip)) zone = 'body';

      // Fallback: range + angle check so fast punches don't require pixel-perfect aim
      if (!zone) {
        const oppCenter = this.opponent.position.clone().add(new THREE.Vector3(0, 1.35, 0));
        const dist = gloveTip.distanceTo(oppCenter);
        const oppDir = oppCenter.clone().sub(gloveTip).normalize();
        const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.player.camera.quaternion);

        if (dist < def.range && oppDir.dot(camForward) > 0.55) {
          // Determine head vs body by vertical position
          const localY = gloveTip.y - this.opponent.position.y;
          zone = localY > 1.45 ? 'head' : 'body';
        }
      }

      if (!zone) continue;

      this.player.markHitLanded(state);

      const mult     = def[zone === 'head' ? 'headMult' : 'bodyMult'];
      const stamFactor = 0.7 + 0.3 * this.player.staminaRatio; // low stamina = less damage
      const counterMult = this.opponent.isTelegraphing ? 1.5 : 1.0; // counter bonus
      const raw      = def.baseDamage * mult * stamFactor * counterMult;
      const blockAbs = BLOCK[this.opponent.guardMode][zone];
      const damage   = Math.round(raw * (1 - blockAbs));

      if (damage > 0) {
        this.opponent.takeDamage(damage);
        this.events.push({ type: 'opponentHit', zone, damage, punch: state.type, counter: counterMult > 1 });
      }
    }
  }

  _checkOpponentPunches() {
    const punchContact = this.opponent.getPunchContactInfo();
    if (!punchContact) return;

    const def = OPP_PUNCH_DEFS[punchContact.type];
    const oppGlove = this.opponent.getGloveTipWorld();
    if (!oppGlove) return;

    // Distance to player head
    const playerHead = this.player.position.clone();
    const dist = oppGlove ? oppGlove.distanceTo(playerHead) : 99;
    if (dist > 1.7) return; // out of range

    this.opponent.markHitLanded(punchContact);

    // Determine what zone they're hitting
    const zone = oppGlove.y > 1.5 ? 'head' : 'body';

    const mult   = def[zone === 'head' ? 'headMult' : 'bodyMult'];
    const raw    = def.baseDamage * mult;
    const blockAbs = BLOCK[this.player.guardMode][zone];
    const damage = Math.round(raw * (1 - blockAbs));

    if (damage > 0) {
      const ko = this.player.takeDamage(damage);
      this.events.push({ type: 'playerHit', zone, damage, punch: punchContact.type, ko });
    }
  }

  // Returns array of events from this frame
  getEvents() { return this.events; }
}

function _punchSide(type) {
  return (type === 'leftJab' || type === 'leftHook') ? 'left' : 'right';
}
