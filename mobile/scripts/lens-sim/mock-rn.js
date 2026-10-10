import React from "react";
const listeners = new Set();
export const AppState = {
  currentState: "active",
  addEventListener(_type, fn) { listeners.add(fn); return { remove: () => listeners.delete(fn) }; },
  __emit(state) { AppState.currentState = state; for (const fn of [...listeners]) fn(state); },
};
export const StyleSheet = { create: (x) => x, absoluteFill: {}, hairlineWidth: 1 };
export const View = (props) => React.createElement("View", props);
export const Text = (props) => React.createElement("Text", props);
