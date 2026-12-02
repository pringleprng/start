import { callable } from "@decky/api";
import { useEffect, useState } from "react";

/**
 * CPU and GPU temperatures (°C) from the Python backend (Linux's hardware sensors, nvidia-smi).
 * `apu` instead of both when the only sensor is one chip doing both jobs (a Steam Deck, say).
 * `from` says which sensor each came from (shown in Quick Access).
 */
export type Temps = {
  cpu?: number | null;
  gpu?: number | null;
  apu?: number | null;
  from?: { cpu?: string; gpu?: string; apu?: string };
};

const getTemps = callable<[], Temps | null>("get_temps");

/** Asks for the temperatures every few seconds while `on`. */
export function useTemps(on: boolean, every = 4000): Temps | null {
  const [temps, setTemps] = useState<Temps | null>(null);
  useEffect(() => {
    if (!on) {
      setTemps(null);
      return undefined;
    }
    let alive = true;
    let busy = false;
    let last = "";
    const poll = async () => {
      if (busy) return;
      busy = true;
      try {
        const t = (await getTemps()) ?? null;
        // Only redraw when something changed.
        const key = JSON.stringify(t);
        if (alive && key !== last) {
          last = key;
          setTemps(t);
        }
      } catch {
        /* backend not ready: try again next time */
      } finally {
        busy = false;
      }
    };
    poll();
    const id = setInterval(poll, every);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [on, every]);
  return temps;
}

/** What to show: [label, °C] for each temperature there is. */
export function tempItems(t: Temps | null): [string, number][] {
  if (!t) return [];
  const out: [string, number][] = [];
  if (typeof t.apu === "number") out.push(["APU", t.apu]);
  if (typeof t.cpu === "number") out.push(["CPU", t.cpu]);
  if (typeof t.gpu === "number") out.push(["GPU", t.gpu]);
  return out;
}

export const formatTemp = (c: number, fahrenheit: boolean) => `${Math.round(fahrenheit ? (c * 9) / 5 + 32 : c)}°`;

/** Getting warm (80 °C) / hot (90 °C): the number changes colour. */
export const tempLevel = (c: number) => (c >= 90 ? "hot" : c >= 80 ? "warm" : "");
