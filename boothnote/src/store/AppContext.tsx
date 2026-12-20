import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { getSettings, saveSetting, getCompanies, getEvents, getAllGoods, getCategories } from '../api';
import type { PrintCompany, EventSummary, Goods, GoodsCategory } from '../types';

interface AppContextValue {
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  settings: Record<string, string>;
  updateSetting: (key: string, value: string) => Promise<void>;
  companies: PrintCompany[];
  reloadCompanies: () => Promise<void>;
  events: EventSummary[];
  reloadEvents: () => Promise<void>;
  goods: Goods[];
  reloadGoods: () => Promise<void>;
  categories: GoodsCategory[];
  reloadCategories: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [companies, setCompanies] = useState<PrintCompany[]>([]);
  const [events, setEvents] = useState<EventSummary[]>([]);
  const [goods, setGoods] = useState<Goods[]>([]);
  const [categories, setCategories] = useState<GoodsCategory[]>([]);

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

  const reloadCompanies = useCallback(async () => {
    try {
      const rows = await getCompanies();
      // 会社名・料金参照ラベルともに、よみがな（なければ表示名）で50音順ソート
      const key = (reading: string | undefined, fallback: string) => reading?.trim() || fallback;
      const sorted = rows
        .map(c => ({
          ...c,
          price_links: [...c.price_links].sort((a, b) =>
            key(a.reading, a.label).localeCompare(key(b.reading, b.label), 'ja')),
        }))
        .sort((a, b) => key(a.reading, a.name).localeCompare(key(b.reading, b.name), 'ja'));
      setCompanies(sorted);
    }
    catch (e) { console.error('companies load error', e); }
  }, []);

  const reloadEvents = useCallback(async () => {
    try { setEvents(await getEvents()); }
    catch (e) { console.error('events load error', e); }
  }, []);

  const reloadGoods = useCallback(async () => {
    try { setGoods(await getAllGoods()); }
    catch (e) { console.error('goods load error', e); }
  }, []);

  const reloadCategories = useCallback(async () => {
    try {
      const rows = await getCategories();
      // よみがな（なければ名前）で50音順（日本語ロケール）ソート
      rows.sort((a, b) => {
        const ka = a.reading?.trim() || a.name;
        const kb = b.reading?.trim() || b.name;
        return ka.localeCompare(kb, 'ja');
      });
      setCategories(rows);
    } catch (e) { console.error('categories load error', e); }
  }, []);

  useEffect(() => {
    loadSettings();
    reloadCompanies();
    reloadEvents();
    reloadGoods();
    reloadCategories();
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

  return (
    <AppContext.Provider value={{
      theme, toggleTheme,
      settings, updateSetting,
      companies, reloadCompanies,
      events, reloadEvents,
      goods, reloadGoods,
      categories, reloadCategories,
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
