# MQTT Sensors (Homey app)

Read-only Homey devices from MQTT topics. One broker connection; the app
never publishes and never accepts commands.

## How the data gets there

```
BLU sensor --BLE (BTHome v2)--> Shelly Gen2/Gen3 running the bridge script
           --MQTT JSON--> broker --> MQTT Sensors app --> Homey device
```

The app does **not** talk Bluetooth itself. It needs, outside Homey:

1. **An MQTT broker** the app can reach (for example the *MQTT Server* app on
   the same Homey, or Mosquitto elsewhere).
2. **At least one Shelly Gen2/Gen3 device as a bridge**, within Bluetooth
   range of the sensors, with MQTT enabled and the script
   [`shelly_script/ble_mqtt_bridge.js`](shelly_script/ble_mqtt_bridge.js)
   running. See "Shelly side" below.

## Drivers

- **BTHome sensor (via MQTT)**: Shelly BLU sensors (H&T, door/window,
  motion...) as published by the bridge script, e.g. topic `shelly/hall_ht`:

  ```json
  {"encryption":false,"BTHome_version":2,"pid":81,"Battery":86,"Humidity":40,
   "Temperature":21.1,"addr":"aa:bb:cc:dd:ee:02","rssi":-65}
  ```

  A sensor is identified by its MAC (`addr`), not its topic, so it can move
  to another bridge without re-pairing. Capabilities are added the first
  time a field appears. Every device also has **Last heard** (minutes) and
  **Sensor silent** (alarm after a per-device number of minutes, default 30).
  Encrypted sensors are not supported (the script can't decrypt them).

## Shelly side (the bridge)

Per bridge device, in the Shelly web UI or app:

1. **MQTT**: enable, server `<broker-ip>:1883`, a broker user for the bridge.
   Turn **off** "RPC over MQTT" / control (`enable_rpc`, `enable_control`),
   otherwise anyone on the broker can control the plug. The device may
   reboot when MQTT is changed: don't do it while the load (e.g. a
   dishwasher) is running.
2. **Script**: create a script, paste `shelly_script/ble_mqtt_bridge.js`,
   edit `CONFIG`:
   - `shelly_blu_address`: sensor MAC -> topic. Find the MAC in the Shelly
     app under the sensor's device info. Keep topics one level under
     `shelly/` (e.g. `shelly/emma_ht`) so the app's default filter
     `shelly/+` finds them.
   - `health_topic`: one per bridge, e.g. `shelly/ble_bridge_kitchen/health`.
     Two levels deep on purpose, so the app ignores it.
3. Enable **Run on startup** and start the script.
4. Check with an MQTT client (e.g. MQTT Explorer): one message per sensor
   update on its topic, and every 5 minutes on the health topic with
   `sensors_seconds_since_packet` per sensor (`null` = never heard, i.e.
   out of range or wrong MAC).

Notes:

- **Range**: Bluetooth reaches roughly 10-15 m indoors, less through
  floors. A sensor that the bridge never hears shows `null` in the health
  report. Use another bridge closer to it; the same sensor may be in two
  bridges' lists (the app drops duplicate packets by `pid`).
- **Script memory**: Gen3 plugs give scripts much less memory than Gen2
  (about 2.5 kB free with this script on a Plug S Gen3, versus about
  19 kB on a Plus Plug S). Watch `mem_free` in `Script.GetStatus`.
- **Sending interval**: BLU H&T sends when a value changes, so a quiet room
  can go minutes without a message. Set "Silent after" with margin.
- Shelly's own "Bluetooth gateway"/"Assigned Bluetooth devices" in the Shelly
  app only relays to **Shelly Cloud**; it does not make the sensor visible
  locally or to this app.

## App setup

1. Install: `npm install`, then `homey app install` (sideloads to your Homey;
   it then shows under Settings -> Apps, not in the developer portal's
   "My Apps", which only lists published apps).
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
