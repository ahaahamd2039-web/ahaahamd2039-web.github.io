import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from 'react';
import { getSettings, saveSetting, getCategories, getBoards, getDrawLogs } from '../api';
import type { PromptCategory, Board, DrawLog, ShortcutSite } from '../types';

interface AppContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  settings: Record<string, string>;
  updateSetting: (key: string, value: string) => Promise<void>;
  categories: PromptCategory[];
  reloadCategories: () => Promise<void>;
  boards: Board[];
  reloadBoards: () => Promise<void>;
  logs: DrawLog[];
  reloadLogs: () => Promise<void>;
  shortcutSites: ShortcutSite[];
  updateShortcutSites: (sites: ShortcutSite[]) => Promise<void>;
}

// settings.shortcut_sites(JSON文字列) を安全にパースする
function parseShortcutSites(raw: string | undefined): ShortcutSite[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter(s => s && typeof s.title === 'string' && typeof s.url === 'string')
      .map(s => ({ title: s.title, url: s.url }));
  } catch {
    return [];
  }
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [categories, setCategories] = useState<PromptCategory[]>([]);
  const [boards, setBoards] = useState<Board[]>([]);
  const [logs, setLogs] = useState<DrawLog[]>([]);

  const loadSettings = useCallback(async () => {
    try {
      const rows = await getSettings();
      const map: Record<string, string> = {};
      rows.forEach(r => { map[r.key] = r.value; });
      setSettings(map);
      setTheme(map.theme === 'light' ? 'light' : 'dark');
    } catch (e) {
      console.error('settings load error', e);
    }
  }, []);

  const reloadCategories = useCallback(async () => {
    try { setCategories(await getCategories()); }
    catch (e) { console.error('categories load error', e); }
  }, []);

  const reloadBoards = useCallback(async () => {
    try { setBoards(await getBoards()); }
    catch (e) { console.error('boards load error', e); }
  }, []);

  const reloadLogs = useCallback(async () => {
    try { setLogs(await getDrawLogs()); }
    catch (e) { console.error('logs load error', e); }
  }, []);

  useEffect(() => {
    loadSettings();
    reloadCategories();
    reloadBoards();
    reloadLogs();
  }, []);

  const toggleTheme = useCallback(async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    await saveSetting('theme', next);
  }, [theme]);

  const updateSetting = useCallback(async (key: string, value: string) => {
    await saveSetting(key, value);
    setSettings(prev => ({ ...prev, [key]: value }));
  }, []);

  // ショートカットサイト（settings.shortcut_sites を派生）
  const shortcutSites = useMemo(
    () => parseShortcutSites(settings.shortcut_sites),
    [settings.shortcut_sites],
  );

  const updateShortcutSites = useCallback(async (sites: ShortcutSite[]) => {
    const json = JSON.stringify(sites);
    await saveSetting('shortcut_sites', json);
    setSettings(prev => ({ ...prev, shortcut_sites: json }));
  }, []);

  return (
    <AppContext.Provider value={{
      theme, toggleTheme,
      settings, updateSetting,
      categories, reloadCategories,
      boards, reloadBoards,
      logs, reloadLogs,
      shortcutSites, updateShortcutSites,
    }}>
      <div className={theme === 'dark' ? 'theme-dark' : 'theme-light'} style={{ height: '100%' }}>
        {children}
      </div>
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be inside AppProvider');
  return ctx;
};
