'use strict';

const Homey = require('homey');

class BTHomeDriver extends Homey.Driver {

  // Offer every BTHome sensor the app has heard on MQTT and not paired yet.
  // Nothing heard yet? Wait until the sensor sends (BLU H&T: on change, or
  // press its button), then open pairing again.
  async onPairListDevices() {
    return this.homey.app.unpairedSensors().map(({ addr, topic }) => ({
      name: topic.split('/').pop(),
      data: { id: addr },
      settings: { topic, addr },
    }));
  }

}

module.exports = BTHomeDriver;
