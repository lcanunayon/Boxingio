export class HUD {
  constructor() {
    this._playerHPBar  = document.getElementById('player-health-bar');
    this._oppHPBar     = document.getElementById('opponent-health-bar');
    this._staminaBar   = document.getElementById('stamina-bar');
    this._hitFlash     = document.getElementById('hit-flash');
    this._guardLabel   = document.getElementById('guard-indicator');
    this._roundInfo    = document.getElementById('round-info');

    this._flashTimeout = null;
    this._flashOpacity = 0;
  }

  update(player, opponent) {
    // Health bars
    this._playerHPBar.style.width  = `${player.healthRatio  * 100}%`;
    this._oppHPBar.style.width     = `${opponent.healthRatio * 100}%`;

    // Color shift: green → yellow → red
    this._playerHPBar.style.background = _hpColor(player.healthRatio);

    // Stamina
    this._staminaBar.style.width = `${player.staminaRatio * 100}%`;
    // Yellow at full, orange-red when low
    this._staminaBar.style.background = _stamColor(player.staminaRatio);

    // Guard indicator
    if (player.guardMode !== 'none') {
      const label = player.guardMode === 'high' ? 'HIGH GUARD' : 'LOW GUARD';
      this._guardLabel.textContent = label;
      this._guardLabel.style.opacity = '1';
    } else {
      this._guardLabel.style.opacity = '0';
    }

    // Decay hit flash
    if (this._flashOpacity > 0) {
      this._flashOpacity = Math.max(0, this._flashOpacity - 0.04);
      this._hitFlash.style.opacity = this._flashOpacity.toFixed(3);
    }
  }

  // Call when player takes a hit
  flashHit(damage) {
    this._flashOpacity = Math.min(1, 0.3 + damage / 60);
    this._hitFlash.style.opacity = this._flashOpacity.toFixed(3);
  }

  setRound(n, totalRounds) {
    this._roundInfo.textContent = `ROUND ${n} / ${totalRounds}`;
  }

  showHUD()  { document.getElementById('hud').classList.remove('hidden'); }
  hideHUD()  { document.getElementById('hud').classList.add('hidden'); }
}

// Interpolate from green (1.0) through yellow (0.5) to red (0.0)
function _hpColor(ratio) {
  if (ratio > 0.6) {
    const t = (ratio - 0.6) / 0.4;
    return `rgb(${Math.round(255 * (1 - t))}, 200, 50)`;
  }
  if (ratio > 0.3) {
    const t = (ratio - 0.3) / 0.3;
    return `rgb(255, ${Math.round(200 * t)}, 20)`;
  }
  return `rgb(220, 30, 30)`;
}

function _stamColor(ratio) {
  if (ratio > 0.4) return '#fc0';
  if (ratio > 0.2) return '#f80';
  return '#f33';
}
