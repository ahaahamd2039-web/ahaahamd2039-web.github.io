import {
  PAGE_STEPS,
  type PageStep,
  type Project,
  isPageComplete,
} from './types';

// ─── ペース計算(方式B: 逆算のみ) ─────────────────
// 締切までの残り日数と、期間内の平日/休日ごとの作業時間から
// 「1単位(ページ/枚)あたりに割ける日数・時間」を逆算する。
// 間に合うか否かの判定は行わない。

/** 締切に対する余裕度のサイン */
export type PaceVerdict = 'safe' | 'tight' | 'over' | 'unknown';

export interface PaceResult {
  /** 締切までの残り日数(今日含む。過去なら0) */
  daysLeft: number;
  /** 期間内の平日数 */
  weekdayCount: number;
  /** 期間内の休日数(土日) */
  holidayCount: number;
  /** 総作業可能時間(h) */
  totalHours: number;
  /** 残り単位数(未完了のページ/枚) */
  remainingUnits: number;
  /** 1単位あたりの日数 */
  daysPerUnit: number;
  /** 1単位あたりの時間(h) */
  hoursPerUnit: number;
  /** 4工程への時間配分(1単位あたり, h) */
  perStepHours: Record<PageStep, number>;

  // ─── 間に合うサイン(想定所要時間ベース) ───
  /** 残り作業に必要な想定時間(h) = 残り単位 × 1単位の想定時間 */
  requiredHours: number;
  /** 余り時間(h) = 総作業可能 - 必要。負なら不足 */
  slackHours: number;
  /** 判定: safe=余裕 / tight=ギリギリ / over=不足 / unknown=判定不可 */
  verdict: PaceVerdict;
}

/** 日付の時刻を切り捨てて 0:00 に揃える */
const atMidnight = (d: Date): Date =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** 土日かどうか(0=日, 6=土) */
const isWeekend = (d: Date): boolean => {
  const day = d.getDay();
  return day === 0 || day === 6;
};

/**
 * 締切までのペースを計算する。
 * @param project 対象プロジェクト
 * @param today   基準日(省略時は現在)。テスト容易性のため引数化
 */
export const calcPace = (project: Project, today: Date = new Date()): PaceResult => {
  const start = atMidnight(today);
  const deadline = atMidnight(new Date(project.deadline));

  // ─── 残り日数と平日/休日のカウント ───
  // 今日から締切当日までを対象(両端含む)
  let weekdayCount = 0;
  let holidayCount = 0;
  let daysLeft = 0;

  if (deadline >= start) {
    const cursor = new Date(start);
    while (cursor <= deadline) {
      daysLeft += 1;
      if (isWeekend(cursor)) holidayCount += 1;
      else weekdayCount += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
  }

  const { weekdayHours, holidayHours, allocation } = project.pace;
  const totalHours = weekdayCount * weekdayHours + holidayCount * holidayHours;

  // ─── 残り単位数(未完了のページ/枚) ───
  const remainingUnits = project.pages.filter((p) => !isPageComplete(p)).length;

  // ─── 1単位あたりの日数・時間 ───
  const safeUnits = remainingUnits > 0 ? remainingUnits : 0;
  const daysPerUnit = safeUnits > 0 ? daysLeft / safeUnits : 0;
  const hoursPerUnit = safeUnits > 0 ? totalHours / safeUnits : 0;

  // ─── 4工程への時間配分 ───
  const allocTotal = PAGE_STEPS.reduce((sum, step) => sum + (allocation[step] || 0), 0);
  const perStepHours = PAGE_STEPS.reduce((acc, step) => {
    // 比率合計が0だと0除算になるため、その場合は均等割り
    const ratio = allocTotal > 0 ? (allocation[step] || 0) / allocTotal : 1 / PAGE_STEPS.length;
    acc[step] = hoursPerUnit * ratio;
    return acc;
  }, {} as Record<PageStep, number>);

  // ─── 間に合うサイン ───
  // 必要時間 = 残り単位 × 1単位の想定所要時間
  const est = project.pace.estimatedHoursPerUnit || 0;
  const requiredHours = remainingUnits * est;
  const slackHours = totalHours - requiredHours;

  let verdict: PaceVerdict;
  if (est <= 0 || remainingUnits === 0 || daysLeft === 0) {
    // 想定時間未設定 / 残作業なし / 締切超過 は判定しない
    verdict = 'unknown';
  } else if (slackHours < 0) {
    verdict = 'over'; // 時間が足りない
  } else if (slackHours < requiredHours * 0.15) {
    verdict = 'tight'; // 余裕が必要時間の15%未満ならギリギリ
  } else {
    verdict = 'safe';
  }

  return {
    daysLeft,
    weekdayCount,
    holidayCount,
    totalHours,
    remainingUnits,
    daysPerUnit,
    hoursPerUnit,
    perStepHours,
    requiredHours,
    slackHours,
    verdict,
  };
};

/** 小数を指定桁で丸めて表示用文字列に(末尾0は落とす) */
export const fmtHours = (h: number): string => {
  if (!isFinite(h) || h <= 0) return '0';
  return Number(h.toFixed(1)).toString();
};

export const fmtDays = (d: number): string => {
  if (!isFinite(d) || d <= 0) return '0';
  return Number(d.toFixed(2)).toString();
};
