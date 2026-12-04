"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const powerState = require("../common/power-state.cjs");

test("macOS pmset parser detects battery power, AC power, and desktop Macs", async () => {
  const onBattery = powerState.parseDarwinPmset(
    "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=12345)\t78%; discharging; 4:12 remaining\n",
  );
  assert.equal(onBattery.onBattery, true);
  assert.equal(onBattery.hasBattery, true);
  assert.equal(onBattery.percent, 78);
  assert.equal(onBattery.platform, "darwin");
  assert.equal(onBattery.source, "pmset");

  const onAc = powerState.parseDarwinPmset(
    "Now drawing from 'AC Power'\n -InternalBattery-0 (id=12345)\t100%; charged; 0:00 remaining\n",
  );
  assert.equal(onAc.onBattery, false);
  assert.equal(onAc.hasBattery, true);
  assert.equal(onAc.percent, 100);

  const desktop = powerState.parseDarwinPmset("Now drawing from 'AC Power'\n");
  assert.equal(desktop.onBattery, false);
  assert.equal(desktop.hasBattery, false);
  assert.equal(desktop.percent, null);

  const detected = await powerState.detectPowerState({
    platform: "darwin",
    runProgram: async (cmd, args) => {
      assert.equal(cmd, "/usr/bin/pmset");
      assert.deepEqual(args, ["-g", "ps"]);
      return {
        stdout: "Now drawing from 'Battery Power'\n -InternalBattery-0 62%; discharging\n",
      };
    },
  });
  assert.equal(detected.onBattery, true);
  assert.equal(detected.percent, 62);
});

test("Linux sysfs reader handles discharging, AC charging, charge-threshold AC, and desktops", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "agpa-sysfs-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  // 1. Desktop (empty sysfs)
  let res = await powerState.readLinuxPowerSupply({ sysfsRoot: root });
  assert.equal(res.onBattery, false);
  assert.equal(res.hasBattery, false);

  // 2. Laptop on battery (AC offline, BAT0 discharging)
  await fs.mkdir(path.join(root, "AC"), { recursive: true });
  await fs.mkdir(path.join(root, "BAT0"), { recursive: true });
  await fs.writeFile(path.join(root, "AC", "type"), "Mains\n");
  await fs.writeFile(path.join(root, "AC", "online"), "0\n");
  await fs.writeFile(path.join(root, "BAT0", "type"), "Battery\n");
  await fs.writeFile(path.join(root, "BAT0", "status"), "Discharging\n");
  await fs.writeFile(path.join(root, "BAT0", "capacity"), "54\n");

  res = await powerState.detectPowerState({
    platform: "linux",
    sysfsRoot: root,
  });
  assert.equal(res.onBattery, true);
  assert.equal(res.hasBattery, true);
  assert.equal(res.percent, 54);
  assert.equal(res.source, "sysfs");

  // 3. Laptop plugged in with battery charge threshold ("Not charging" + Mains online=1)
  await fs.writeFile(path.join(root, "AC", "online"), "1\n");
  await fs.writeFile(path.join(root, "BAT0", "status"), "Not charging\n");
  await fs.writeFile(path.join(root, "BAT0", "capacity"), "80\n");

  res = await powerState.readLinuxPowerSupply({ sysfsRoot: root });
  assert.equal(res.onBattery, false);
  assert.equal(res.hasBattery, true);
  assert.equal(res.percent, 80);
});

test("Windows PowerStatus parser handles offline battery, online AC, localized decimals, and desktops", async () => {
  const onBattery = powerState.parseWindowsPowerStatus("Offline|High|0.72\r\n");
  assert.equal(onBattery.onBattery, true);
  assert.equal(onBattery.hasBattery, true);
  assert.equal(onBattery.percent, 72);
  assert.equal(onBattery.platform, "win32");

  const localized = powerState.parseWindowsPowerStatus("Offline|Low|0,64\r\n");
  assert.equal(localized.onBattery, true);
  assert.equal(localized.percent, 64);

  const onAc = powerState.parseWindowsPowerStatus("Online|High, Charging|0.91\r\n");
  assert.equal(onAc.onBattery, false);
  assert.equal(onAc.hasBattery, true);
  assert.equal(onAc.percent, 91);

  const desktop = powerState.parseWindowsPowerStatus(
    "Online|NoSystemBattery|1\r\n",
  );
  assert.equal(desktop.onBattery, false);
  assert.equal(desktop.hasBattery, false);

  const detected = await powerState.detectPowerState({
    platform: "win32",
    runProgram: async (cmd, args) => {
      assert.equal(cmd, "powershell.exe");
      assert.ok(args.includes("-NoProfile"));
      return { stdout: "Offline|High|0.48\r\n" };
    },
  });
  assert.equal(detected.onBattery, true);
  assert.equal(detected.percent, 48);
});

test("power monitor emits onChange on initial state and onBattery transitions only", async () => {
  const samples = [
    { onBattery: false, hasBattery: true, percent: 100, source: "pmset", platform: "darwin" },
    { onBattery: false, hasBattery: true, percent: 99, source: "pmset", platform: "darwin" },
    { onBattery: true, hasBattery: true, percent: 98, source: "pmset", platform: "darwin" },
  ];
  let idx = 0;
  const changes = [];
  const monitor = powerState.createMonitor({
    platform: "darwin",
    intervalMs: 60000,
    detect: async () => samples[Math.min(idx++, samples.length - 1)],
    onChange: (next) => changes.push(next.onBattery),
  });

  await monitor.refresh();
  await monitor.refresh();
  await monitor.refresh();
  assert.deepEqual(changes, [false, true]);
  assert.equal(monitor.getState().onBattery, true);
  assert.equal(monitor.getState().percent, 98);
  monitor.stop();
});

test("power monitor watches real-time plug/unplug events across macOS, Linux, and Windows", async () => {
  const { EventEmitter } = require("node:events");
  const makeFakeChild = () => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.killed = false;
    child.unref = () => {};
    child.kill = () => {
      child.killed = true;
      child.emit("exit", 0);
    };
    return child;
  };

  // 1. macOS: pmset -g pslog streams instant unplug/plug transitions
  {
    let spawned = null;
    const child = makeFakeChild();
    const events = [];
    const monitor = powerState.createMonitor({
      platform: "darwin",
      intervalMs: 60000,
      spawnProgram: (cmd, args) => {
        spawned = { cmd, args };
        return child;
      },
      detect: async () => ({
        onBattery: false,
        hasBattery: true,
        percent: 100,
        source: "pmset",
        platform: "darwin",
      }),
      onChange: (next) => events.push(next.onBattery),
    });
    monitor.start();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(spawned.cmd, "/usr/bin/pmset");
    assert.deepEqual(spawned.args, ["-g", "pslog"]);
    assert.equal(monitor.getState().watcherActive, true);

    child.stdout.emit(
      "data",
      Buffer.from("Now drawing from 'Battery Power'\n -InternalBattery-0 82%; discharging\n"),
    );
    assert.equal(monitor.getState().onBattery, true);
    assert.equal(monitor.getState().percent, 82);

    child.stdout.emit(
      "data",
      Buffer.from("Now drawing from 'AC Power'\n -InternalBattery-0 82%; charging\n"),
    );
    assert.equal(monitor.getState().onBattery, false);
    assert.deepEqual(events, [false, true, false]);

    monitor.stop();
    assert.equal(child.killed, true);
  }

  // 2. Linux: falls back from udevadm to upower --monitor on spawn error and refreshes sysfs on uevent
  {
    const calls = [];
    const udevChild = makeFakeChild();
    const upowerChild = makeFakeChild();
    let currentBattery = false;
    const events = [];
    const monitor = powerState.createMonitor({
      platform: "linux",
      intervalMs: 60000,
      spawnProgram: (cmd, args) => {
        calls.push({ cmd, args });
        return calls.length === 1 ? udevChild : upowerChild;
      },
      detect: async () => ({
        onBattery: currentBattery,
        hasBattery: true,
        percent: currentBattery ? 60 : 100,
        source: "sysfs",
        platform: "linux",
      }),
      onChange: (next) => events.push(next.onBattery),
    });
    monitor.start();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(calls[0].cmd, "udevadm");
    udevChild.emit("error", new Error("ENOENT"));
    assert.equal(calls.length, 2);
    assert.equal(calls[1].cmd, "upower");

    currentBattery = true;
    upowerChild.stdout.emit(
      "data",
      Buffer.from("[22:10:00] device changed: /org/freedesktop/UPower/devices/line_power_AC\n"),
    );
    await new Promise((r) => setTimeout(r, 180));
    assert.equal(monitor.getState().onBattery, true);
    assert.deepEqual(events, [false, true]);

    monitor.stop();
    assert.equal(upowerChild.killed, true);
  }

  // 3. Windows: persistent PowerModeChanged listener streams instant Offline/Online lines
  {
    let spawned = null;
    const child = makeFakeChild();
    const events = [];
    const monitor = powerState.createMonitor({
      platform: "win32",
      intervalMs: 60000,
      spawnProgram: (cmd, args) => {
        spawned = { cmd, args };
        return child;
      },
      detect: async () => ({
        onBattery: false,
        hasBattery: true,
        percent: 95,
        source: "win32-power-status",
        platform: "win32",
      }),
      onChange: (next) => events.push(next.onBattery),
    });
    monitor.start();
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(spawned.cmd, "powershell.exe");

    child.stdout.emit("data", Buffer.from("Offline|High|0.62\r\n"));
    assert.equal(monitor.getState().onBattery, true);
    assert.equal(monitor.getState().percent, 62);

    child.stdout.emit("data", Buffer.from("Online|High, Charging|0.63\r\n"));
    assert.equal(monitor.getState().onBattery, false);
    assert.deepEqual(events, [false, true, false]);

    monitor.stop();
    assert.equal(child.killed, true);
  }
});
