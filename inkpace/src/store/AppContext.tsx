import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  type Project,
  type ProjectType,
  type Page,
  type PageStep,
  type StepStatus,
  type Theme,
  type ProjectPhase,
  type CalendarEvent,
  emptySteps,
  defaultPaceSettings,
  phasesForType,
  type PaceSettings,
} from '../types';
import * as api from '../api';

// ─── 簡易ID生成 ───────────────────────────────────
const genId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `id-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

// 旧データ/欠損フィールドを補完してPaceSettingsを正規化
const normalizePace = (pace: Partial<PaceSettings> | undefined): PaceSettings => ({
  ...defaultPaceSettings(),
  ...(pace ?? {}),
  allocation: { ...defaultPaceSettings().allocation, ...(pace?.allocation ?? {}) },
  estimatedHoursPerUnit:
    pace?.estimatedHoursPerUnit ?? defaultPaceSettings().estimatedHoursPerUnit,
});

const normalizeProject = (p: Project): Project => ({
  ...p,
  pace: normalizePace(p.pace),
  pages: p.pages ?? [],
});

// ─── Context 型 ───────────────────────────────────
interface AppContextValue {
  loading: boolean;
  projects: Project[];
  theme: Theme;
  toggleTheme: () => void;

  getProject: (id: string) => Project | undefined;
  createProject: (params: {
    type: ProjectType;
    title: string;
    deadline: string;
    memo?: string;
  }) => string;
  updateProject: (id: string, patch: Partial<Omit<Project, 'id'>>) => void;
  deleteProject: (id: string) => void;
  clearAllProjects: () => void;
  setPhase: (id: string, phase: ProjectPhase) => void;
  updatePace: (id: string, pace: PaceSettings) => void;

  addPage: (projectId: string, title: string) => void;
  updatePageTitle: (projectId: string, pageId: string, title: string) => void;
  removePage: (projectId: string, pageId: string) => void;
  setStepStatus: (
    projectId: string,
    pageId: string,
    step: PageStep,
    status: StepStatus,
  ) => void;

  // ─── カレンダーの自由予定 ───
  events: CalendarEvent[];
  addEvent: (params: { title: string; start: string; end: string }) => void;
  updateEvent: (id: string, patch: Partial<Omit<CalendarEvent, 'id'>>) => void;
  removeEvent: (id: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [theme, setThemeState] = useState<Theme>('dark');

  // ─── 起動時にDBから読み込み ───
  useEffect(() => {
    (async () => {
      try {
        const [ps, evs, th] = await Promise.all([
          api.getProjects(),
          api.getEvents(),
          api.getTheme(),
        ]);
        setProjects(ps.map(normalizeProject));
        setEvents(evs);
        setThemeState(th);
      } catch (e) {
        console.error('データの読み込みに失敗しました', e);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // ─── テーマ適用 ───
  useEffect(() => {
    document.documentElement.className = theme === 'light' ? 'theme-light' : 'theme-dark';
  }, [theme]);

  // ─── 永続化ヘルパ ───
  // プロジェクトを state 更新しつつ DB に保存する(upsert)
  const persistProject = (next: Project) => {
    setProjects((prev) => {
      const exists = prev.some((p) => p.id === next.id);
      return exists ? prev.map((p) => (p.id === next.id ? next : p)) : [...prev, next];
    });
    api.saveProject(next).catch((e) => console.error('プロジェクト保存に失敗', e));
  };

  // 指定プロジェクトに変換関数を適用して保存
  const mutateProject = (id: string, fn: (p: Project) => Project) => {
    const target = projects.find((p) => p.id === id);
    if (!target) return;
    persistProject(fn(target));
  };

  const persistEvent = (ev: CalendarEvent) => {
    setEvents((prev) => {
      const exists = prev.some((e) => e.id === ev.id);
      return exists ? prev.map((e) => (e.id === ev.id ? ev : e)) : [...prev, ev];
    });
    api.saveEvent(ev).catch((e) => console.error('予定保存に失敗', e));
  };

  const value = useMemo<AppContextValue>(() => ({
    loading,
    projects,
    theme,

    toggleTheme: () => {
      setThemeState((t) => {
        const next = t === 'dark' ? 'light' : 'dark';
        api.saveTheme(next).catch((e) => console.error('テーマ保存に失敗', e));
        return next;
      });
    },

    getProject: (id) => projects.find((p) => p.id === id),

    createProject: ({ type, title, deadline, memo }) => {
      const id = genId();
      const project: Project = {
        id,
        type,
        title,
        deadline,
        phase: phasesForType(type)[0],
        pages: [],
        pace: defaultPaceSettings(),
        memo,
        created_at: new Date().toISOString(),
      };
      persistProject(project);
      return id;
    },

    updateProject: (id, patch) => {
      mutateProject(id, (p) => ({ ...p, ...patch }));
    },

    deleteProject: (id) => {
      setProjects((prev) => prev.filter((p) => p.id !== id));
      api.deleteProject(id).catch((e) => console.error('プロジェクト削除に失敗', e));
    },

    clearAllProjects: () => {
      setProjects([]);
      api.clearAllProjects().catch((e) => console.error('全削除に失敗', e));
    },

    setPhase: (id, phase) => {
      mutateProject(id, (p) => ({ ...p, phase }));
    },

    updatePace: (id, pace) => {
      mutateProject(id, (p) => ({ ...p, pace }));
    },

    addPage: (projectId, title) => {
      mutateProject(projectId, (p) => {
        const page: Page = { id: genId(), title, steps: emptySteps() };
        return { ...p, pages: [...p.pages, page] };
      });
    },

    updatePageTitle: (projectId, pageId, title) => {
      mutateProject(projectId, (p) => ({
        ...p,
        pages: p.pages.map((pg) => (pg.id === pageId ? { ...pg, title } : pg)),
      }));
    },

    removePage: (projectId, pageId) => {
      mutateProject(projectId, (p) => ({
        ...p,
        pages: p.pages.filter((pg) => pg.id !== pageId),
      }));
    },

    setStepStatus: (projectId, pageId, step, status) => {
      mutateProject(projectId, (p) => ({
        ...p,
        pages: p.pages.map((pg) =>
          pg.id === pageId ? { ...pg, steps: { ...pg.steps, [step]: status } } : pg,
        ),
      }));
    },

    // ─── カレンダーの自由予定 ───
    events,

    addEvent: ({ title, start, end }) => {
      const [s, e] = start <= end ? [start, end] : [end, start];
      persistEvent({ id: genId(), title, start: s, end: e });
    },

    updateEvent: (id, patch) => {
      const target = events.find((ev) => ev.id === id);
      if (!target) return;
      let merged = { ...target, ...patch };
      if (merged.start > merged.end) {
        merged = { ...merged, start: merged.end, end: merged.start };
      }
      persistEvent(merged);
    },

    removeEvent: (id) => {
      setEvents((prev) => prev.filter((ev) => ev.id !== id));
      api.deleteEvent(id).catch((e) => console.error('予定削除に失敗', e));
    },
  }), [loading, projects, events, theme]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useApp = (): AppContextValue => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
};
