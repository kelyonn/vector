import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core';

export interface Tap {
  /** Rises with every tap. */
  n: number;
  date: string;
  id: string;
}

export interface WidgetState {
  date: string;
  room: string;
  style: string;
  habits: { id: string; name: string; step: number; p: number }[];
  /** PNGs of the metal at rising amounts of done, as base64. */
  frames: string[];
}

interface WidgetsPlugin {
  update(options: { state: string }): Promise<void>;
  /** Taps made on a widget and not yet cleared, oldest first. */
  pendingTaps(): Promise<{ taps: Tap[] }>;
  /** Forget taps numbered upTo and earlier, once they are safely saved. */
  clearTaps(options: { upTo: number }): Promise<void>;
  /** Ask the launcher to add a widget to the home screen. */
  addListener(event: 'resume', listener: () => void): Promise<PluginListenerHandle>;
  pin(options: { kind: 'list' | 'count' }): Promise<{ asked: boolean }>;
}

export const Widgets = registerPlugin<WidgetsPlugin>('VectorWidgets');
export const hasWidgets = Capacitor.getPlatform() === 'android';
