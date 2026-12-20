type Properties = Record<string, string | number | boolean>;

// A thin wrapper so the analytics vendor can be swapped out.
export const analytics = {
  track(event: string, properties: Properties = {}) {
    navigator.sendBeacon("/analytics", JSON.stringify({ event, properties }));
  },
  identify(userId: string, traits: Properties = {}) {
    navigator.sendBeacon("/analytics/identify", JSON.stringify({ userId, traits }));
  },
};
