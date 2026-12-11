'use strict';

// BTHome payload field (as decoded by the Shelly script) -> capability.
// `setting` is the device checkbox that decides whether it is shown, and
// `hidden` marks the ones whose checkbox is off by default (keep in step
// with driver.compose.json). Fields without a setting (battery) are always
// shown when present.
module.exports = [
  { field: 'Temperature', cap: 'measure_temperature', setting: 'show_temperature' },
  { field: 'Humidity', cap: 'measure_humidity', setting: 'show_humidity' },
  { field: 'Battery', cap: 'measure_battery' },
  { field: 'rssi', cap: 'measure_rssi', setting: 'show_rssi', hidden: true },
  { field: 'Pressure', cap: 'measure_pressure', setting: 'show_pressure' },
  { field: 'Illuminance', cap: 'measure_luminance', setting: 'show_luminance' },
  { field: 'Window', cap: 'alarm_contact', setting: 'show_contact', bool: true },
  { field: 'Door', cap: 'alarm_contact', setting: 'show_contact', bool: true },
  { field: 'Motion', cap: 'alarm_motion', setting: 'show_motion', bool: true },
];
