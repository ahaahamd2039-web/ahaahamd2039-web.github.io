// ─── プロジェクト種別 ─────────────────────────────
export type ProjectType = 'doujinshi' | 'illustration';

// ─── プロジェクト工程 ─────────────────────────────
// 同人誌: 本文作成 → 表紙作成 → 入稿データ作成 → 入稿済み → 完了
// イラスト: ラフ → ラフ確認 → 完成 → 完成確認 → 完了
export const DOUJINSHI_PHASES = [
  '本文作成',
  '表紙作成',
  '入稿データ作成',
  '入稿済み',
  '完了',
] as const;

export const ILLUSTRATION_PHASES = [
  'ラフ',
  'ラフ確認',
  '完成',
  '完成確認',
  '完了',
] as const;

export type DoujinshiPhase = (typeof DOUJINSHI_PHASES)[number];
export type IllustrationPhase = (typeof ILLUSTRATION_PHASES)[number];
export type ProjectPhase = DoujinshiPhase | IllustrationPhase;

/** プロジェクト種別に応じた工程一覧を返す */
export const phasesForType = (type: ProjectType): readonly ProjectPhase[] =>
  type === 'doujinshi' ? DOUJINSHI_PHASES : ILLUSTRATION_PHASES;

/** そのプロジェクトが「完了」工程かどうか */
export const isProjectDone = (p: Project): boolean => p.phase === '完了';

// ─── ページ(枚)の工程 ─────────────────────────────
export const PAGE_STEPS = ['rough', 'lineart', 'flat', 'finish'] as const;
export type PageStep = (typeof PAGE_STEPS)[number];

export const PAGE_STEP_LABELS: Record<PageStep, string> = {
  rough: 'ラフ',
  lineart: '線画',
  flat: '下塗り',
  finish: '仕上げ',
};

// ─── ページ(枚)の各工程の状態 ─────────────────────
// 未着手 / 作業中 / 完了
export type StepStatus = 'todo' | 'doing' | 'done';

/** クリックで todo → doing → done → todo と循環 */
export const nextStepStatus = (s: StepStatus): StepStatus =>
  s === 'todo' ? 'doing' : s === 'doing' ? 'done' : 'todo';

// ─── ページ(同人誌) / 枚(イラスト) ───────────────
export interface Page {
  id: string;
  title: string;
  steps: Record<PageStep, StepStatus>;
}

/** 全工程が完了しているか */
export const isPageComplete = (page: Page): boolean =>
  PAGE_STEPS.every((step) => page.steps[step] === 'done');

/** 空のステップ状態を生成 */
export const emptySteps = (): Record<PageStep, StepStatus> => ({
  rough: 'todo',
  lineart: 'todo',
  flat: 'todo',
  finish: 'todo',
});

// ─── ペース設定(プロジェクトごと) ────────────────
export interface PaceSettings {
  weekdayHours: number; // 平日の1日あたり作業時間
  holidayHours: number; // 休日の1日あたり作業時間
  // 4工程への配分比率(%) 合計100想定
  allocation: Record<PageStep, number>;
  // 1単位(ページ/枚)を仕上げるのに必要な想定時間(h)。
  // 「間に合うか判定」に使う。0なら判定しない。
  estimatedHoursPerUnit: number;
}

export const defaultPaceSettings = (): PaceSettings => ({
  weekdayHours: 2,
  holidayHours: 6,
  allocation: { rough: 20, lineart: 45, flat: 10, finish: 25 },
  estimatedHoursPerUnit: 7,
});

// ─── プロジェクト ─────────────────────────────────
export interface Project {
  id: string;
  type: ProjectType;
  title: string;
  deadline: string; // ISO日付 (YYYY-MM-DD)
  phase: ProjectPhase;
  pages: Page[];
  pace: PaceSettings;
  memo?: string;
  created_at: string;
}

/** 種別に応じた単位ラベル(ページ / 枚) */
export const unitLabel = (type: ProjectType): string =>
  type === 'doujinshi' ? 'ページ' : '枚';

export const typeLabel = (type: ProjectType): string =>
  type === 'doujinshi' ? '同人誌' : 'イラスト';

// ─── カレンダーの自由予定(制作と無関係な予定) ────
// 複数日にわたる予定に対応するため start/end を持つ。
// 単日なら start === end。日付は ISO (YYYY-MM-DD)。
export interface CalendarEvent {
  id: string;
  title: string;
  start: string;
  end: string;
}

/** 指定日(YYYY-MM-DD)がイベント期間内かどうか */
export const eventCoversDate = (ev: CalendarEvent, date: string): boolean =>
  date >= ev.start && date <= ev.end;

// ─── テーマ ───────────────────────────────────────
export type Theme = 'dark' | 'light';
