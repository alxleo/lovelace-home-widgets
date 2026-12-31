import { describe, expect, it } from "vitest";
import { authoritativeMode, durationLabel, endLabel, minutesToSlider, parseTimedAwayConfig, remainingLabel, sliderToMinutes } from "../src/cards/timed-away/model";
import type { HassState } from "../src/shared/home-assistant";

describe("timed away", () => {
  it("scenario: quick presets and non-linear scrubber cover useful short through two-day durations", () => {
    expect([60, 240, 510].map((minutes) => durationLabel(minutes))).toEqual(["1h", "4h", "8h 30m"]);
    expect(sliderToMinutes(0)).toBe(30);
    expect(sliderToMinutes(minutesToSlider(510))).toBe(510);
    expect(sliderToMinutes(100)).toBe(2880);
    for (const minutes of [30, 60, 240, 510, 900, 1440, 2880]) {
      expect(Math.abs(sliderToMinutes(minutesToSlider(minutes)) - minutes)).toBeLessThanOrEqual(30);
    }
    expect(endLabel(60, Date.parse("2026-08-30T14:00:00Z"))).toMatch(/:00/);
  });

  it("scenario: remaining time counts in seconds under an hour, minutes above it, and never goes negative", () => {
    const now = Date.parse("2026-08-30T14:00:00Z");
    const left = (seconds: number): string => remainingLabel(new Date(now + seconds * 1000).toISOString(), now);
    expect([30_600, 3_660, 3_600].map(left)).toEqual(["8h 30m left", "1h 1m left", "1h left"]);
    expect([3_599, 872, 65, 60].map(left)).toEqual(["59m 59s left", "14m 32s left", "1m 05s left", "1m 00s left"]);
    expect([59, 0.4].map(left)).toEqual(["59s left", "1s left"]);
    expect([0, -30].map(left)).toEqual(["Ending now", "Ending now"]);
  });

  it("scenario: pause durations support quick presets, exact short pauses and configured bounds", () => {
    const pause = parseTimedAwayConfig({
      type: "custom:alx-timed-away-card", intent: "pause",
      start_action: "script.example_apply_timed_pause", cancel_action: "script.example_cancel_timed_away",
      mode_entity: "sensor.example_away_control", mode_attribute: "mode",
      ends_at_entity: "timer.example_timed_away", ends_at_attribute: "finishes_at",
    });
    expect(pause.duration).toEqual({ min_minutes: 1, max_minutes: 2880, presets: [15, 30, 60, 120], default_minutes: 60 });
    expect(pause.title).toBe("Heating");
    for (const minutes of [1, 15, 30, 47, 60, 120, 1440, 2880]) {
      expect(sliderToMinutes(minutesToSlider(minutes, pause.duration), pause.duration)).toBe(minutes);
    }
    for (const duration of [null, [], { min_minutes: 0 }, { min_minutes: 50, max_minutes: 20 }, { presets: [0] }, { presets: [2881] }, { default_minutes: 0 }]) {
      expect(() => parseTimedAwayConfig({ ...pause, duration })).toThrow(/duration/);
    }
    expect(() => parseTimedAwayConfig({ ...pause, intent: "off" })).toThrow(/intent/);
    const modes = (mode: string, timer: string): Record<string, HassState> => ({
      "sensor.example_away_control": { entity_id: "sensor.example_away_control", state: "backend", attributes: { mode } },
      "timer.example_timed_away": { entity_id: "timer.example_timed_away", state: timer, attributes: { finishes_at: "2026-08-31T08:30:00Z" } },
    });
    expect(authoritativeMode(pause, modes("Applying pause", "idle"))).toBe("applying-pause");
    expect(authoritativeMode(pause, modes("Paused", "active"))).toBe("paused");
    expect(authoritativeMode(pause, modes("Paused", "idle"))).toBe("mismatch");
    expect(authoritativeMode(pause, modes("Paused", "paused"))).toBe("mismatch");
    expect(authoritativeMode(pause, modes("Away", "active"))).toBe("away");
    expect(authoritativeMode(pause, modes("Schedule", "active"))).toBe("mismatch");
  });

  it("scenario: action and state configuration rejects ambiguous or unsafe shapes", () => {
    const config = parseTimedAwayConfig({
      type: "custom:alx-timed-away-card",
      start_action: "script.example_apply_timed_away",
      cancel_action: "script.example_cancel_timed_away",
      mode_entity: "sensor.example_away_control",
      mode_attribute: "mode",
      ends_at_entity: "timer.example_timed_away",
      ends_at_attribute: "finishes_at",
    });
    expect(config.duration_field).toBe("duration_minutes");
    expect(() => parseTimedAwayConfig({ ...config, start_action: "not-an-action" })).toThrow(/domain.service/);
    expect(() => parseTimedAwayConfig({ ...config, mode_entity: "not-an-entity" })).toThrow(/entity id/);
    expect(() => parseTimedAwayConfig({ ...config, ends_at_entity: undefined, ends_at_attribute: "finishes_at" })).toThrow(/requires ends_at_entity/);
    expect(() => parseTimedAwayConfig({ ...config, duration_field: "__proto__" })).toThrow(/safe service-data key/);
    for (const field of ["start_data", "cancel_data"] as const) {
      for (const invalid of [null, [], "duration_minutes=60", 60, true]) {
        expect(() => parseTimedAwayConfig({ ...config, [field]: invalid }), `${field}: ${String(invalid)}`).toThrow(`${field} must be an object`);
      }
    }
  });

  it("scenario: authoritative backend modes expose progress, faults, and timer contradictions without optimistic schedule claims", () => {
    const config = parseTimedAwayConfig({
      type: "custom:alx-timed-away-card",
      start_action: "script.example_apply_timed_away",
      cancel_action: "script.example_cancel_timed_away",
      mode_entity: "sensor.example_away_control",
      mode_attribute: "mode",
      ends_at_entity: "timer.example_timed_away",
      ends_at_attribute: "finishes_at",
    });
    const state = (entity_id: string, value: string, attributes: Record<string, unknown> = {}): HassState => ({
      entity_id, state: value, attributes,
    });
    const states = (mode: unknown, timer: string, finishesAt: unknown = "2026-08-31T08:30:00Z"): Record<string, HassState> => ({
      "sensor.example_away_control": state("sensor.example_away_control", "backend", { mode }),
      "timer.example_timed_away": state("timer.example_timed_away", timer, { finishes_at: finishesAt }),
    });
    expect(authoritativeMode(config, states("Schedule", "idle"))).toBe("schedule");
    expect(authoritativeMode(config, states("Applying away", "active"))).toBe("applying-away");
    expect(authoritativeMode(config, states("Away", "active"))).toBe("away");
    expect(authoritativeMode(config, states("Restoring", "idle"))).toBe("restoring");
    expect(authoritativeMode(config, states("Fault", "idle"))).toBe("fault");
    expect(authoritativeMode(config, states("Mismatch", "idle"))).toBe("mismatch");
    expect(authoritativeMode(config, states("Schedule", "active"))).toBe("mismatch");
    expect(authoritativeMode(config, states("Away", "idle"))).toBe("mismatch");
    expect(authoritativeMode(config, states("Away", "active", "unknown"))).toBe("mismatch");
    expect(authoritativeMode(config, states("Away", "active", null))).toBe("mismatch");
    expect(authoritativeMode(config, {
      "sensor.example_away_control": state("sensor.example_away_control", "backend", { mode: "Schedule" }),
    })).toBe("mismatch");
    expect(authoritativeMode(config, {})).toBe("mismatch");

    const directConfig = parseTimedAwayConfig({ ...config, mode_entity: "input_select.example_away_mode", mode_attribute: undefined });
    expect(authoritativeMode(directConfig, {
      "input_select.example_away_mode": state("input_select.example_away_mode", "Applying away"),
      "timer.example_timed_away": state("timer.example_timed_away", "idle"),
    })).toBe("applying-away");
  });

  it("scenario: the exact v0.1.0 active-entity example remains compatible without overriding a new mode authority", () => {
    const legacy = parseTimedAwayConfig({
      type: "custom:alx-timed-away-card",
      title: "Away",
      start_action: "script.example_apply_timed_away",
      cancel_action: "script.example_cancel_timed_away",
      active_entity: "timer.example_timed_away",
      ends_at_entity: "timer.example_timed_away",
      ends_at_attribute: "finishes_at",
      duration_field: "duration_minutes",
    });
    const timer = (value: string, finishes_at: unknown = "2026-08-31T08:30:00Z"): Record<string, HassState> => ({
      "timer.example_timed_away": {
        entity_id: "timer.example_timed_away",
        state: value,
        attributes: { finishes_at },
      },
    });
    expect(authoritativeMode(legacy, timer("active"))).toBe("away");
    expect(authoritativeMode(legacy, timer("idle"))).toBe("schedule");
    expect(authoritativeMode(legacy, timer("unavailable"))).toBe("mismatch");
    expect(authoritativeMode(legacy, timer("active", "unknown"))).toBe("mismatch");

    const migrated = parseTimedAwayConfig({ ...legacy, mode_entity: "sensor.example_away_control", mode_attribute: "mode" });
    expect(authoritativeMode(migrated, {
      ...timer("idle"),
      "sensor.example_away_control": {
        entity_id: "sensor.example_away_control",
        state: "backend",
        attributes: { mode: "Fault" },
      },
    })).toBe("fault");
  });
});
