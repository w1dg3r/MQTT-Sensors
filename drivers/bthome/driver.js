'use strict';

const Homey = require('homey');
const FIELDS = require('./fields');

const ALWAYS = ['measure_battery', 'measure_minutes_since_seen', 'alarm_stale'];

class BTHomeDriver extends Homey.Driver {

  // Offer every BTHome sensor the app has heard on MQTT and not paired yet,
  // with the capabilities its last message showed, so the new device has
  // its values right away. Nothing heard yet? Wait until the sensor sends
  // (BLU H&T: on change, or press its button), then open pairing again.
  async onPairListDevices() {
    return this.homey.app.unpairedSensors().map(({ addr, topic, payload }) => {
      const caps = new Set(ALWAYS);
      for (const { field, cap, hidden } of FIELDS) {
        if (hidden) continue;
        if (payload[field] !== undefined && payload[field] !== null) caps.add(cap);
      }
      return {
        name: topic.split('/').pop(),
        data: { id: addr },
        settings: { topic, addr },
        capabilities: [...caps],
      };
    });
  }

}

module.exports = BTHomeDriver;
