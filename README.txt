MQTT Sensors turns Shelly BLU Bluetooth sensors into Homey devices, through MQTT.

A Shelly Gen2 or Gen3 device near the sensors runs a small script (included in the source repository) that listens for the sensors' Bluetooth (BTHome) messages and publishes them to an MQTT broker. This app subscribes to the broker and updates one Homey device per sensor: temperature, humidity, battery, signal, and more as the sensor reports them.

Every device also shows when the sensor was last heard and raises a "Sensor silent" alarm when nothing has arrived for a configurable time, so a dead battery or a sensor out of range does not go unnoticed.

The app only reads. It never publishes to MQTT and never controls anything.

Requirements: an MQTT broker (for example the MQTT Server app on Homey) and at least one Shelly Gen2/Gen3 device running the bridge script. Setup instructions: https://github.com/w1dg3r/MQTT-Sensors
