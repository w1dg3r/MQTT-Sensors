'use strict';

const Homey = require('homey');
const mqtt = require('mqtt');

// MQTT Sensors: one broker connection, read-only. Subscribes to the topic
// filters in settings and hands each JSON message to the devices that own
// it. A BTHome sensor is identified by its MAC (`addr` in the payload), not
// by its topic, so a sensor can move to another Shelly bridge or topic
// without re-pairing.

const DEFAULT_FILTERS = 'shelly/+';

module.exports = class MqttSensorsApp extends Homey.App {

  async onInit() {
    this.status = 'Initializing';
    this.messageCount = 0;
    this.lastMessageAt = null;

    // addr (lowercase MAC) -> { topic, payload, ts }; filled by every
    // BTHome message, used by pairing and the settings page.
    this.seen = new Map();

    this.homey.settings.on('set', (key) => {
      if (!key.startsWith('mqtt_')) return;
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = this.homey.setTimeout(() => this.connect(), 1000);
    });

    this.connect();
  }

  async onUninit() {
    this.disconnect();
  }

  filters() {
    const raw = this.homey.settings.get('mqtt_filters') || DEFAULT_FILTERS;
    return raw.split(',').map((f) => f.trim()).filter(Boolean);
  }

  disconnect() {
    if (!this.client) return;
    try {
      this.client.removeAllListeners();
      this.client.end(true);
    } catch (err) {
      this.error('disconnect', err);
    }
    this.client = null;
  }

  connect() {
    this.disconnect();

    const host = this.homey.settings.get('mqtt_host') || '127.0.0.1';
    const port = Number(this.homey.settings.get('mqtt_port')) || 1883;
    const username = this.homey.settings.get('mqtt_user') || undefined;
    const password = this.homey.settings.get('mqtt_pass') || undefined;
    const url = `mqtt://${host}:${port}`;

    this.setStatus(`Connecting to ${url}`);
    this.client = mqtt.connect(url, {
      username,
      password,
      clientId: `homey_mqttsensors_${Math.random().toString(16).slice(2, 10)}`,
      clean: true,
      reconnectPeriod: 10000,
      connectTimeout: 10000,
    });

    this.client.on('connect', () => {
      const filters = this.filters();
      this.client.subscribe(filters, { qos: 0 }, (err) => {
        if (err) this.setStatus(`Subscribe error: ${err.message}`);
        else this.setStatus(`Connected, subscribed to ${filters.join(', ')}`);
      });
    });
    this.client.on('message', (topic, message) => this.onMessage(topic, message));
    this.client.on('offline', () => this.setStatus('Offline, reconnecting'));
    this.client.on('error', (err) => this.setStatus(`Error: ${err.message}`));
  }

  setStatus(text) {
    this.status = text;
    this.log(text);
    this.homey.api.realtime('status', text);
  }

  onMessage(topic, message) {
    let payload;
    try {
      payload = JSON.parse(message.toString());
    } catch (err) {
      return; // not JSON, not for us
    }
    if (!payload || typeof payload !== 'object') return;

    this.messageCount += 1;
    this.lastMessageAt = Date.now();

    // BTHome sensors bridged by the Shelly BLE scripts
    if (payload.BTHome_version !== undefined && typeof payload.addr === 'string') {
      const addr = payload.addr.toLowerCase();
      this.seen.set(addr, { topic, payload, ts: Date.now() });
      const driver = this.homey.drivers.getDriver('bthome');
      for (const device of driver.getDevices()) {
        if (device.getData().id === addr) device.onPayload(payload, topic);
      }
    }
  }

  // For pairing: sensors heard on MQTT that have no device yet.
  unpairedSensors() {
    const paired = new Set(
      this.homey.drivers.getDriver('bthome').getDevices().map((d) => d.getData().id),
    );
    return [...this.seen.entries()]
      .filter(([addr]) => !paired.has(addr))
      .map(([addr, info]) => ({ addr, ...info }));
  }

};
