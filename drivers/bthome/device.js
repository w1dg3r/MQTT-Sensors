'use strict';

const Homey = require('homey');
const FIELDS = require('./fields');

const TICK_MS = 60 * 1000;

class BTHomeDevice extends Homey.Device {

  async onInit() {
    this.lastPid = null;
    this.lastPayload = null;
    // Until the sensor is heard, count from now, so an app restart doesn't
    // raise a false "silent" alarm.
    this.lastSeen = Date.now();

    // Drop capabilities whose checkbox is off (also devices paired before
    // the checkboxes existed, which follow the defaults).
    for (const { cap, setting } of FIELDS) {
      if (setting && !this.shown(setting) && this.hasCapability(cap)) {
        await this.removeCapability(cap).catch(this.error);
      }
    }

    // Fill values right away: from what the app has heard (e.g. during
    // pairing), else from the last message stored before an app restart.
    // Either way with the message's real time, so "Last heard" is honest.
    const seen = this.homey.app.seen.get(this.getData().id) || this.getStoreValue('last');
    if (seen && seen.payload) await this.onPayload(seen.payload, seen.topic, seen.ts);

    this.tick = this.homey.setInterval(() => this.updateSilence(), TICK_MS);
    await this.updateSilence();
  }

  async onDeleted() {
    this.homey.clearInterval(this.tick);
  }

  shown(setting) {
    if (!setting) return true;
    const value = this.getSetting(setting);
    if (value === undefined || value === null) {
      return !FIELDS.find((f) => f.setting === setting).hidden;
    }
    return value !== false;
  }

  async onPayload(payload, topic, ts = Date.now()) {
    // The same advertisement can arrive twice (two bridges, or a repeat).
    if (payload.pid !== undefined && payload.pid === this.lastPid) return;
    this.lastPid = payload.pid;
    // Last known value per field, so a checkbox turned on later can be
    // filled even if the latest message lacked that field.
    this.lastPayload = { ...this.lastPayload, ...payload };
    this.lastSeen = ts;

    for (const { field, cap, setting, bool } of FIELDS) {
      if (payload[field] === undefined || payload[field] === null) continue;
      if (!this.shown(setting)) continue;
      const value = bool ? Boolean(payload[field]) : Number(payload[field]);
      if (!bool && !Number.isFinite(value)) continue;
      if (!this.hasCapability(cap)) await this.addCapability(cap).catch(this.error);
      await this.setCapabilityValue(cap, value).catch(this.error);
    }

    if (this.getSetting('topic') !== topic) {
      await this.setSettings({ topic }).catch(this.error);
    }
    // Survives app restarts (a BLU H&T sends every few minutes at most,
    // so this is a handful of small writes per hour).
    await this.setStoreValue('last', { payload: this.lastPayload, topic, ts }).catch(this.error);
    await this.updateSilence();
  }

  // Checkbox changed: remove hidden capabilities, re-add shown ones from the
  // last message (after Homey has stored the new settings).
  async onSettings({ changedKeys }) {
    const touched = FIELDS.filter((f) => f.setting && changedKeys.includes(f.setting));
    if (touched.length === 0) return;
    this.homey.setTimeout(async () => {
      for (const { cap, setting } of touched) {
        if (!this.shown(setting) && this.hasCapability(cap)) {
          await this.removeCapability(cap).catch(this.error);
        }
      }
      if (this.lastPayload) {
        this.lastPid = null;
        await this.onPayload(this.lastPayload, this.getSetting('topic'), this.lastSeen);
      }
    }, 500);
  }

  async updateSilence() {
    const minutes = Math.floor((Date.now() - this.lastSeen) / 60000);
    const limit = Number(this.getSetting('stale_minutes')) || 30;
    await this.setCapabilityValue('measure_minutes_since_seen', minutes).catch(this.error);
    await this.setCapabilityValue('alarm_stale', minutes >= limit).catch(this.error);
  }

}

module.exports = BTHomeDevice;
