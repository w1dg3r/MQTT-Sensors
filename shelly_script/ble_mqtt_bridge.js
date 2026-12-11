/**
 * BLE -> MQTT bridge for Shelly BLU / BTHome v2 sensors.
 *
 * Runs on a Shelly Gen2/Gen3 device (Plus/Pro/Gen3 plug etc.) with MQTT
 * enabled. Listens passively for BTHome advertisements from the sensors
 * listed in CONFIG, decodes them and publishes one JSON message per new
 * packet to the sensor's topic. The MQTT Sensors Homey app subscribes to
 * those topics. See README.md, "Shelly side".
 *
 * Based on Shelly's BLE scanner example, with error handling, iteration
 * limits, per-sensor packet dedup and a health report per bridge.
 */

// CHANGE THE CONFIG OBJECT TO MATCH YOUR NEEDS

let CONFIG = {
    // Sensor MAC (from the Shelly app: device info) -> MQTT topic.
    // One level under shelly/ so the app's default filter shelly/+ finds it.
    shelly_blu_address: {
        "aa:bb:cc:dd:ee:01": "shelly/bedroom_ht",
        "aa:bb:cc:dd:ee:02": "shelly/hall_ht"
    },
    // Health check interval (5 minutes) - publishes status to MQTT
    health_interval_ms: 300000,
    // MQTT topic for health status (set to null to disable)
    health_topic: "shelly/ble_bridge_kitchen/health",
    // Watchdog timeout (10 minutes) - warns if no packets received
    watchdog_timeout_ms: 600000
};

// Convert addresses to uppercase
for (let key in CONFIG.shelly_blu_address) {
    CONFIG.shelly_blu_address[key.toUpperCase()] = CONFIG.shelly_blu_address[key];
}

// END OF CHANGE

// MQTT publish function
function mqtt_publish(topic, payload) {
    if (!MQTT.isConnected()) {
        return false;
    }
    try {
        let message = JSON.stringify(payload);
        MQTT.publish(topic, message, 0, false);
        return true;
    } catch (error) {
        console.log("MQTT error:", error);
        return false;
    }
}

let ALLTERCO_MFD_ID_STR = "0ba9";
let BTHOME_SVC_ID_STR = "fcd2";

let ALLTERCO_MFD_ID = JSON.parse("0x" + ALLTERCO_MFD_ID_STR);
let BTHOME_SVC_ID = JSON.parse("0x" + BTHOME_SVC_ID_STR);

let SCAN_DURATION = BLE.Scanner.INFINITE_SCAN;

let uint8 = 0;
let int8 = 1;
let uint16 = 2;
let int16 = 3;
let uint24 = 4;
let int24 = 5;

function getByteSize(type) {
    if (type === uint8 || type === int8) return 1;
    if (type === uint16 || type === int16) return 2;
    if (type === uint24 || type === int24) return 3;
    return 255;
}

let BTH = {};
BTH[0x00] = { n: "pid", t: uint8 };
BTH[0x01] = { n: "Battery", t: uint8, u: "%" };
BTH[0x15] = { n: "Battery-OK", t: uint8 };
BTH[0x16] = { n: "Battery-Charging", t: uint8 };
BTH[0x05] = { n: "Illuminance", t: uint24, f: 0.01 };
BTH[0x3f] = { n: "Rotation", t: int16, f: 0.1 };
BTH[0x02] = { n: "Temperature", t: int16, f: 0.01, u: "tC" };
BTH[0x45] = { n: "Temperature", t: int16, f: 0.1, u: "tF" };
BTH[0x04] = { n: "Pressure", t: uint24, f: 0.01 };
BTH[0x03] = { n: "Humidity", t: uint16, f: 0.01, u: "%" };
BTH[0x2e] = { n: "Humidity", t: uint8, f: 1, u: "%" };
BTH[0x08] = { n: "Dewpoint", t: uint16, f: 0.01 };
BTH[0x14] = { n: "Moisture", t: uint16, f: 0.01 };
BTH[0x2f] = { n: "Moisture", t: uint8, f: 1 };
BTH[0x20] = { n: "Moisture", t: uint8 };
BTH[0x12] = { n: "co2", t: uint16 };
BTH[0x17] = { n: "co", t: uint8 };
BTH[0x0c] = { n: "Voltage", t: uint16, f: 0.001 };
BTH[0x4a] = { n: "Voltage", t: uint16, f: 0.1 };
BTH[0x18] = { n: "Cold", t: uint8 };
BTH[0x1c] = { n: "Gas", t: uint8 };
BTH[0x1d] = { n: "Heat", t: uint8 };
BTH[0x1e] = { n: "Light", t: uint8 };
BTH[0x1f] = { n: "Lock", t: uint8 };
BTH[0x1a] = { n: "Door", t: uint8 };
BTH[0x1b] = { n: "Garage-Door", t: uint8 };
BTH[0x21] = { n: "Motion", t: uint8 };
BTH[0x2d] = { n: "Window", t: uint8 };
BTH[0x3a] = { n: "Button", t: uint8 };

// Specific to Shelly BLU RC Button 4
const ACTION = {
    0x00: "None",
    0x01: "press",
    0x02: "double_press",
    0x03: "triple_press",
    0x04: "long_press",
    0x05: "long_double_press",
    0x06: "long_triple_press",
    0xFE: "hold_press",
};

let BTHomeDecoder = {
    utoi: function (num, bitsz) {
        let mask = 1 << (bitsz - 1);
        return num & mask ? num - (1 << bitsz) : num;
    },
    getUInt8: function (buffer) {
        return buffer.at(0);
    },
    getInt8: function (buffer) {
        return this.utoi(this.getUInt8(buffer), 8);
    },
    getUInt16LE: function (buffer) {
        return 0xffff & ((buffer.at(1) << 8) | buffer.at(0));
    },
    getInt16LE: function (buffer) {
        return this.utoi(this.getUInt16LE(buffer), 16);
    },
    getUInt24LE: function (buffer) {
        return (
            0x00ffffff & ((buffer.at(2) << 16) | (buffer.at(1) << 8) | buffer.at(0))
        );
    },
    getInt24LE: function (buffer) {
        return this.utoi(this.getUInt24LE(buffer), 24);
    },
    getBufValue: function (type, buffer) {
        if (buffer.length < getByteSize(type)) return null;
        let res = null;
        if (type === uint8) res = this.getUInt8(buffer);
        if (type === int8) res = this.getInt8(buffer);
        if (type === uint16) res = this.getUInt16LE(buffer);
        if (type === int16) res = this.getInt16LE(buffer);
        if (type === uint24) res = this.getUInt24LE(buffer);
        if (type === int24) res = this.getInt24LE(buffer);
        return res;
    },
    unpack: function (buffer) {
        if (typeof buffer !== "string" || buffer.length === 0) return null;
        let result = {};
        let tempButtons = [];
        let _dib = buffer.at(0);
        result["encryption"] = _dib & 0x1 ? true : false;
        result["BTHome_version"] = _dib >> 5;
        if (result["BTHome_version"] !== 2) return null;
        if (result["encryption"]) return result;
        buffer = buffer.slice(1);

        let _bth;
        let _value;
        let iterations = 0;
        const MAX_ITERATIONS = 50; // Safety limit to prevent infinite loops

        while (buffer.length > 0 && iterations < MAX_ITERATIONS) {
            iterations++;
            _bth = BTH[buffer.at(0)];
            if (typeof _bth === "undefined") {
                console.log("BTH: unknown type");
                break;
            }
            buffer = buffer.slice(1);
            _value = this.getBufValue(_bth.t, buffer);
            if (_value === null) break;
            if (typeof _bth.f !== "undefined") _value = _value * _bth.f;
            console.log("BTH: ", _bth.n, _value);

            // Collect all buttons
            if (_bth.n === "Button") {
                tempButtons.push(_value);
            } else {
                result[_bth.n] = _value;
            }

            buffer = buffer.slice(getByteSize(_bth.t));
        }

        if (iterations >= MAX_ITERATIONS) {
            console.log("WARNING: BTH decoder max iterations");
        }

        // Process buttons based on count
        if (tempButtons.length > 0) {
            if (tempButtons.length === 1) {
                result.Button = tempButtons[0];
            } else {
                result.Buttons = tempButtons;
            }
        }
        console.log("result: ", JSON.stringify(result));
        return result;
    },
};

let ShellyBLUParser = {
    getData: function (res) {
        let result = BTHomeDecoder.unpack(res.service_data[BTHOME_SVC_ID_STR]);
        result.addr = res.addr;
        result.rssi = res.rssi;
        return result;
    },
};

// Track stats for health monitoring, per sensor address
let lastPid = {};
let lastSeen = {};
let lastPacketTime = Date.now();
let packetCount = 0;

function scanCB(ev, res) {
    try {
        if (ev !== BLE.Scanner.SCAN_RESULT) return;

        // skip if there is no service_data member
        if (
            typeof res.service_data === "undefined" ||
            typeof res.service_data[BTHOME_SVC_ID_STR] === "undefined"
        )
            return;

        // skip if we are looking for name match but don't have active scan
        if (
            typeof CONFIG.shelly_blu_name_prefix !== "undefined" &&
            (typeof res.local_name === "undefined" ||
                res.local_name.indexOf(CONFIG.shelly_blu_name_prefix) !== 0)
        )
            return;

        // skip if we don't have address match
        if (
            typeof CONFIG.shelly_blu_address !== "undefined" &&
            !CONFIG.shelly_blu_address.hasOwnProperty(res.addr.toUpperCase())
        )
            return;

        let BTHparsed = ShellyBLUParser.getData(res);

        // skip if parsing failed
        if (BTHparsed === null) {
            console.log("Failed to parse BTH data");
            return;
        }

        // skip, we are deduping results (per sensor)
        let addrKey = res.addr.toUpperCase();
        if (lastPid[addrKey] === BTHparsed.pid) return;
        lastPid[addrKey] = BTHparsed.pid;

        // Update stats
        lastPacketTime = Date.now();
        lastSeen[addrKey] = lastPacketTime;
        packetCount++;

        console.log("Shelly BTH packet: ", JSON.stringify(BTHparsed));

        // Get the topic for the current address
        let topic = CONFIG.shelly_blu_address[res.addr.toUpperCase()];
        console.log("Topic for the current address: ", topic);

        // Publish the data
        mqtt_publish(topic, BTHparsed);

    } catch (error) {
        console.log("ERROR in scanCB:", error);
        // Don't let errors crash the scanner
    }
}

// Health check function - publishes status to MQTT
function publishHealth() {
    if (!CONFIG.health_topic) return;

    let now = Date.now();
    let timeSinceLastPacket = now - lastPacketTime;

    let sensors = {};
    for (let a in CONFIG.shelly_blu_address) {
        if (a !== a.toUpperCase()) continue;
        sensors[CONFIG.shelly_blu_address[a]] = lastSeen.hasOwnProperty(a)
            ? Math.floor((now - lastSeen[a]) / 1000) : null;
    }

    let health = {
        scanner_running: BLE.Scanner.isRunning(),
        sensors_seconds_since_packet: sensors,
        packets_received: packetCount,
        last_packet_seconds_ago: Math.floor(timeSinceLastPacket / 1000),
        mqtt_connected: MQTT.isConnected(),
        uptime_seconds: Math.floor(Shelly.getUptimeMs() / 1000),
        warning: timeSinceLastPacket > CONFIG.watchdog_timeout_ms ? "No packets - possible hang" : null
    };

    mqtt_publish(CONFIG.health_topic, health);

    // Also log critical warnings to console
    if (timeSinceLastPacket > CONFIG.watchdog_timeout_ms) {
        console.log("WARNING: No packets in", Math.floor(timeSinceLastPacket / 1000), "s");
    }
}

// Initialize
print("BLE-MQTT Bridge started");

// Start health check timer (runs every 5 minutes)
Timer.set(CONFIG.health_interval_ms, true, publishHealth);

// Start the scanner
BLE.Scanner.Start({ duration_ms: SCAN_DURATION, active: false }, scanCB);

