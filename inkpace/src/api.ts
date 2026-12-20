import { invoke } from '@tauri-apps/api/core';
import type { Project, CalendarEvent, Theme } from './types';

interface Setting {
  key: string;
  value: string;
}

// ─── 設定 ─────────────────────────────────────────
export const getSettings = () => invoke<Setting[]>('get_settings');
export const saveSetting = (key: string, value: string) =>
  invoke<void>('save_setting', { key, value });

export const getTheme = async (): Promise<Theme> => {
  const settings = await getSettings();
  const t = settings.find((s) => s.key === 'theme')?.value;
  return t === 'light' ? 'light' : 'dark';
};
export const saveTheme = (theme: Theme) => saveSetting('theme', theme);

// ─── プロジェクト ─────────────────────────────────
export const getProjects = () => invoke<Project[]>('get_projects');
export const saveProject = (project: Project) => invoke<void>('save_project', { project });
export const deleteProject = (id: string) => invoke<void>('delete_project', { id });
export const clearAllProjects = () => invoke<void>('clear_all_projects');

// ─── カレンダー予定 ───────────────────────────────
export const getEvents = () => invoke<CalendarEvent[]>('get_events');
export const saveEvent = (event: CalendarEvent) => invoke<void>('save_event', { event });
export const deleteEvent = (id: string) => invoke<void>('delete_event', { id });
