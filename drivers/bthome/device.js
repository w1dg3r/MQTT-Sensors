'use strict';

const Homey = require('homey');

// BTHome payload field (as decoded by the Shelly script) -> capability.
// Capabilities are added the first time a field shows up, so the same
// driver fits H&T sensors, door/window sensors, motion sensors and so on.
const FIELDS = {
  Temperature: { cap: 'measure_temperature' },
  Humidity: { cap: 'measure_humidity' },
  Battery: { cap: 'measure_battery' },
  Pressure: { cap: 'measure_pressure' },
  Illuminance: { cap: 'measure_luminance' },
  Window: { cap: 'alarm_contact', bool: true },
  Door: { cap: 'alarm_contact', bool: true },
  Motion: { cap: 'alarm_motion', bool: true },
  rssi: { cap: 'measure_rssi' },
};

const TICK_MS = 60 * 1000;

class BTHomeDevice extends Homey.Device {

  async onInit() {
    // Unknown until the first message after an app start; count from now so
    // a restart doesn't raise a false "silent" alarm.
    this.lastSeen = Date.now();
    this.lastPid = null;
    this.tick = this.homey.setInterval(() => this.updateSilence(), TICK_MS);
    await this.updateSilence();
  }

  async onDeleted() {
    this.homey.clearInterval(this.tick);
  }

  async onPayload(payload, topic) {
    // The same advertisement can arrive twice (two bridges, or a repeat).
    if (payload.pid !== undefined && payload.pid === this.lastPid) return;
    this.lastPid = payload.pid;
    this.lastSeen = Date.now();

    for (const [field, { cap, bool }] of Object.entries(FIELDS)) {
      if (payload[field] === undefined || payload[field] === null) continue;
      const value = bool ? Boolean(payload[field]) : Number(payload[field]);
      if (!bool && !Number.isFinite(value)) continue;
      if (!this.hasCapability(cap)) await this.addCapability(cap).catch(this.error);
      await this.setCapabilityValue(cap, value).catch(this.error);
    }

    if (this.getSetting('topic') !== topic) {
      await this.setSettings({ topic }).catch(this.error);
    }
    await this.updateSilence();
  }

  async updateSilence() {
    const minutes = Math.floor((Date.now() - this.lastSeen) / 60000);
    const limit = Number(this.getSetting('stale_minutes')) || 30;
    await this.setCapabilityValue('measure_minutes_since_seen', minutes).catch(this.error);
    await this.setCapabilityValue('alarm_stale', minutes >= limit).catch(this.error);
  }

}

module.exports = BTHomeDevice;
