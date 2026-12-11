# MQTT Sensors (Homey app)

Read-only Homey devices from MQTT topics. One broker connection; the app
never publishes and never accepts commands.

## Drivers

- **BTHome sensor (via MQTT)**: Shelly BLU sensors (H&T, door/window,
  motion...) whose BTHome advertisements are decoded by a Shelly script and
  published as JSON, e.g. `shelly/emma_ht`:

  ```json
  {"encryption":false,"BTHome_version":2,"pid":81,"Battery":86,"Humidity":40,
   "Temperature":21.1,"addr":"7c:c6:b6:9e:ed:35","rssi":-65}
  ```

  A sensor is identified by its MAC (`addr`), not its topic, so it can move
  to another bridge without re-pairing. Capabilities are added the first
  time a field appears. Every device also has **Last heard** (minutes) and
  **Sensor silent** (alarm after a per-device number of minutes, default 30).

## Setup

1. Install: `npm install`, then `homey app install` (or `homey app run`).
2. App settings: broker host/port/user/password and topic filters
   (default `shelly/+`). The settings page lists every sensor heard since
   the app started.
3. Add device -> MQTT Sensors -> BTHome sensor: every heard, unpaired sensor
   is listed. Nothing listed? Wait until the sensor sends (or press its
   button) and try again.

## Planned

- WS90 weather station as a driver (today in
  [shelly_ws90](https://github.com/w1dg3r/shelly_ws90)), moved only in a
  planned step, since flows depend on the WS90 device.
- Images under `assets/images` and `drivers/bthome/assets/images` are
  placeholders copied from the WS90 app.
