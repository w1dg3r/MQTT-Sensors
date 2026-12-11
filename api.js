'use strict';

module.exports = {
  async getStatus({ homey }) {
    const { app } = homey;
    return {
      status: app.status,
      messages: app.messageCount,
      lastMessageAt: app.lastMessageAt,
      sensors: [...app.seen.entries()].map(([addr, info]) => ({
        addr,
        topic: info.topic,
        ts: info.ts,
        payload: info.payload,
      })),
    };
  },
};
