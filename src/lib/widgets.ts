import { registerPlugin, Capacitor, type PluginListenerHandle } from '@capacitor/core';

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
  /** Taps made on a widget since last asked, oldest first. */
  takeTaps(): Promise<{ taps: { date: string; id: string }[] }>;
  /** Ask the launcher to add a widget to the home screen. */
  addListener(event: 'resume', listener: () => void): Promise<PluginListenerHandle>;
  pin(options: { kind: 'list' | 'count' }): Promise<{ asked: boolean }>;
}

export const Widgets = registerPlugin<WidgetsPlugin>('VectorWidgets');
export const hasWidgets = Capacitor.getPlatform() === 'android';
