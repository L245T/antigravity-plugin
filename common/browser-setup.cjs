"use strict";
const BROWSERS = Object.freeze([
  {
    id: "brave",
    label: "Brave",
    debugUrl: "brave://inspect/#remote-debugging",
    profiles: {
      linux: "BraveSoftware/Brave-Browser",
      win32: "BraveSoftware/Brave-Browser/User Data",
      darwin: "BraveSoftware/Brave-Browser",
    },
    linux: ["brave-browser", "brave"],
    windows: ["BraveSoftware/Brave-Browser/Application/brave.exe"],
    macos: ["Brave Browser.app/Contents/MacOS/Brave Browser"],
  },
  {
    id: "chrome",
    label: "Chrome",
    debugUrl: "chrome://inspect/#remote-debugging",
    profiles: {
      linux: "google-chrome",
      win32: "Google/Chrome/User Data",
      darwin: "Google/Chrome",
    },
    linux: ["google-chrome-stable", "google-chrome"],
    windows: ["Google/Chrome/Application/chrome.exe"],
    macos: ["Google Chrome.app/Contents/MacOS/Google Chrome"],
  },
  {
    id: "edge",
    label: "Edge",
    debugUrl: "edge://inspect",
    profiles: {
      linux: "microsoft-edge",
      win32: "Microsoft/Edge/User Data",
      darwin: "Microsoft Edge",
    },
    linux: ["microsoft-edge-stable", "microsoft-edge"],
    windows: ["Microsoft/Edge/Application/msedge.exe"],
    macos: ["Microsoft Edge.app/Contents/MacOS/Microsoft Edge"],
  },
  {
    id: "vivaldi",
    label: "Vivaldi",
    debugUrl: "vivaldi://inspect/#remote-debugging",
    profiles: {
      linux: "vivaldi",
      win32: "Vivaldi/User Data",
      darwin: "Vivaldi",
    },
    linux: ["vivaldi-stable", "vivaldi"],
    windows: ["Vivaldi/Application/vivaldi.exe"],
    macos: ["Vivaldi.app/Contents/MacOS/Vivaldi"],
  },
  {
    id: "opera",
    label: "Opera",
    debugUrl: "opera://inspect/#remote-debugging",
    profiles: {
      linux: "opera",
      win32: "Opera Software/Opera Stable",
      darwin: "com.operasoftware.Opera",
    },
    linux: ["opera"],
    windows: ["Programs/Opera/opera.exe", "Opera/opera.exe"],
    macos: ["Opera.app/Contents/MacOS/Opera"],
  },
  {
    id: "chromium",
    label: "Chromium",
    debugUrl: "chrome://inspect/#remote-debugging",
    profiles: {
      linux: "chromium",
      win32: "Chromium/User Data",
      darwin: "Chromium",
    },
    linux: ["chromium", "chromium-browser"],
    windows: ["Chromium/Application/chrome.exe"],
    macos: ["Chromium.app/Contents/MacOS/Chromium"],
  },
]);
module.exports = { BROWSERS };
