import React, { useMemo, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2, Settings2, Check } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  type StepStatus,
  type PaceSettings,
  PAGE_STEPS,
  PAGE_STEP_LABELS,
  phasesForType,
  typeLabel,
  unitLabel,
  isPageComplete,
  nextStepStatus,
} from '../types';
import { calcPace, fmtHours, fmtDays, type PaceVerdict } from '../pace';
import { Btn, Input, Modal } from '../components/ui';

// ─── 間に合うサイン ───────────────────────────────
const VERDICT_META: Record<Exclude<PaceVerdict, 'unknown'>, { label: string; cls: string }> = {
  safe: { label: '間に合う見込み', cls: 'bg-[var(--color-done)]/15 text-[var(--color-done)]' },
  tight: { label: 'ギリギリ', cls: 'bg-[var(--color-doing)]/15 text-[var(--color-doing)]' },
  over: { label: '時間が不足', cls: 'bg-red-500/15 text-red-400' },
};

const VerdictBadge: React.FC<{ verdict: PaceVerdict; slackHours: number }> = ({
  verdict,
  slackHours,
}) => {
  if (verdict === 'unknown') return null;
  const meta = VERDICT_META[verdict];
  const slack = Math.round(slackHours);
  const detail = slack >= 0 ? `余裕 +${slack}h` : `不足 ${slack}h`;
  return (
    <div className={`mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-bold ${meta.cls}`}>
      <span>{meta.label}</span>
      <span className="font-normal opacity-80">{detail}</span>
    </div>
  );
};

// ─── 工程セル(3状態) ──────────────────────────────
const StepCell: React.FC<{ status: StepStatus; onClick: () => void; label: string }> = ({
  status,
  onClick,
  label,
}) => {
  // todo=空丸 / doing=半分オレンジ / done=塗りつぶし緑
  const title =
    status === 'todo' ? `${label}: 未着手` : status === 'doing' ? `${label}: 作業中` : `${label}: 完了`;
  return (
    <button onClick={onClick} title={title} aria-label={title} className="inline-flex">
      <svg width="20" height="20" viewBox="0 0 20 20">
        {status === 'done' ? (
          <circle cx="10" cy="10" r="7" fill="var(--color-done)" />
        ) : status === 'doing' ? (
          <>
            <circle cx="10" cy="10" r="7" fill="none" stroke="var(--color-border)" strokeWidth="2" />
            <path d="M10 3 A7 7 0 0 1 10 17 Z" fill="var(--color-doing)" />
          </>
        ) : (
          <circle cx="10" cy="10" r="7" fill="none" stroke="var(--color-border)" strokeWidth="2" />
        )}
      </svg>
    </button>
  );
};

// ─── 工程ステッパー ───────────────────────────────
const PhaseStepper: React.FC<{
  phases: readonly string[];
  current: string;
  onSelect: (phase: string) => void;
}> = ({ phases, current, onSelect }) => {
  const currentIdx = phases.indexOf(current);
  return (
    <div className="flex items-center flex-wrap gap-1">
      {phases.map((phase, i) => {
        const reached = i <= currentIdx;
        return (
          <React.Fragment key={phase}>
            {i > 0 && <span className="w-4 h-px bg-border" />}
            <button
              onClick={() => onSelect(phase)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-full text-[11px] transition-colors
                ${reached ? 'text-primary' : 'text-muted hover:text-primary'}`}
            >
              <span
                className={`w-3 h-3 rounded-full ${reached ? 'bg-accent' : 'bg-border'}`}
              />
              {phase}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
};

// ─── ペース設定モーダル ───────────────────────────
const PaceModal: React.FC<{
  open: boolean;
  pace: PaceSettings;
  onClose: () => void;
  onSave: (p: PaceSettings) => void;
}> = ({ open, pace, onClose, onSave }) => {
  const [draft, setDraft] = useState<PaceSettings>(pace);

  // モーダルを開くたびに現在値へ同期
  React.useEffect(() => {
    if (open) setDraft(pace);
  }, [open, pace]);

  const allocTotal = PAGE_STEPS.reduce((s, k) => s + (draft.allocation[k] || 0), 0);

  return (
    <Modal open={open} title="ペース設定" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="平日の作業時間 (h/日)"
            type="number"
            min={0}
            step={0.5}
            value={draft.weekdayHours}
            onChange={(e) => setDraft({ ...draft, weekdayHours: Number(e.target.value) })}
          />
          <Input
            label="休日の作業時間 (h/日)"
            type="number"
            min={0}
            step={0.5}
            value={draft.holidayHours}
            onChange={(e) => setDraft({ ...draft, holidayHours: Number(e.target.value) })}
          />
        </div>

        <Input
          label="1ページ/枚の想定所要時間 (h) ※間に合うか判定に使用。0で判定しない"
          type="number"
          min={0}
          step={0.5}
          value={draft.estimatedHoursPerUnit}
          onChange={(e) => setDraft({ ...draft, estimatedHoursPerUnit: Number(e.target.value) })}
        />

        <div>
          <p className="text-xs text-muted mb-2">
            工程の配分（%）<span className={allocTotal !== 100 ? 'text-[var(--color-doing)]' : ''}>合計 {allocTotal}%</span>
          </p>
          <div className="grid grid-cols-2 gap-3">
            {PAGE_STEPS.map((step) => (
              <Input
                key={step}
                label={PAGE_STEP_LABELS[step]}
                type="number"
                min={0}
                value={draft.allocation[step]}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    allocation: { ...draft.allocation, [step]: Number(e.target.value) },
                  })
                }
              />
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="secondary" onClick={onClose}>キャンセル</Btn>
          <Btn onClick={() => { onSave(draft); onClose(); }}>保存</Btn>
        </div>
      </div>
    </Modal>
  );
};

// ─── 本体 ─────────────────────────────────────────
const ProjectDetailPage: React.FC = () => {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const {
    getProject, setPhase, updatePace, addPage, removePage, updatePageTitle, setStepStatus, deleteProject,
  } = useApp();

  const project = getProject(id);
  const [paceOpen, setPaceOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');

  const pace = useMemo(() => (project ? calcPace(project) : null), [project]);

  if (!project || !pace) {
    return (
      <div className="p-6">
        <p className="text-muted text-sm">プロジェクトが見つかりません。</p>
        <Btn variant="secondary" className="mt-3" onClick={() => navigate('/')}>
          <ArrowLeft size={16} /> 一覧へ
        </Btn>
      </div>
    );
  }

  const phases = phasesForType(project.type);
  const unit = unitLabel(project.type);
  const completed = project.pages.filter(isPageComplete).length;

  const addPageSubmit = () => {
    const title = newTitle.trim() || `${project.pages.length + 1}${unit}目`;
    addPage(project.id, title);
    setNewTitle('');
  };

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* 戻る + タイトル */}
      <button
        onClick={() => navigate('/')}
        className="text-xs text-muted hover:text-primary flex items-center gap-1 mb-3"
      >
        <ArrowLeft size={14} /> プロジェクト一覧
      </button>
      <div className="flex items-center gap-2 mb-5">
        <span className={`text-[10px] px-2 py-0.5 rounded-full ${
          project.type === 'doujinshi' ? 'bg-accent/15 text-accent' : 'bg-purple-500/15 text-purple-400'
        }`}>
          {typeLabel(project.type)}
        </span>
        <h1 className="text-lg font-bold text-primary">{project.title}</h1>
        <button
          onClick={() => {
            if (confirm('このプロジェクトを削除しますか？この操作は取り消せません。')) {
              deleteProject(project.id);
              navigate('/');
            }
          }}
          className="ml-auto text-muted hover:text-red-400 transition-colors"
          title="プロジェクトを削除"
        >
          <Trash2 size={16} />
        </button>
      </div>

      {/* 工程ステッパー */}
      <div className="mb-4">
        <p className="text-xs font-bold text-muted mb-2">プロジェクト工程</p>
        <PhaseStepper
          phases={phases}
          current={project.phase}
          onSelect={(ph) => setPhase(project.id, ph as typeof project.phase)}
        />
      </div>

      {/* ペースサマリー */}
      <div className="rounded-lg border border-accent/30 bg-accent/5 p-4 mb-5">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-bold text-accent">
            ペース（締切 {project.deadline} ・ あと{pace.daysLeft}日）
          </p>
          <Btn size="sm" variant="secondary" onClick={() => setPaceOpen(true)}>
            <Settings2 size={13} /> 設定
          </Btn>
        </div>
        {pace.remainingUnits > 0 ? (
          <>
            <p className="text-sm text-muted mb-1">
              残り{pace.remainingUnits}{unit} ・ 1{unit}あたり{' '}
              <span className="text-[var(--color-done)] font-bold">{fmtDays(pace.daysPerUnit)}日</span> /{' '}
              <span className="text-[var(--color-done)] font-bold">{fmtHours(pace.hoursPerUnit)}h</span>
            </p>
            <p className="text-[11px] text-muted">
              {PAGE_STEPS.map((s) => `${PAGE_STEP_LABELS[s]} ${fmtHours(pace.perStepHours[s])}`).join(' / ')} (h)
            </p>
            <VerdictBadge verdict={pace.verdict} slackHours={pace.slackHours} />
          </>
        ) : (
          <p className="text-sm text-muted">
            {project.pages.length === 0
              ? `${unit}を追加するとペースを計算します。`
              : `全${unit}が完了しています。お疲れさまでした。`}
          </p>
        )}
      </div>

      {/* 工程別完了率 */}
      {project.pages.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          {PAGE_STEPS.map((step) => {
            const doneCount = project.pages.filter((pg) => pg.steps[step] === 'done').length;
            const pct = Math.round((doneCount / project.pages.length) * 100);
            return (
              <div key={step} className="bg-surface border border-border rounded-md p-2">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-muted">{PAGE_STEP_LABELS[step]}</span>
                  <span className="text-primary font-medium">{pct}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-border overflow-hidden">
                  <div className="h-full bg-accent rounded-full" style={{ width: `${pct}%` }} />
                </div>
                <p className="text-[10px] text-muted mt-1">
                  {doneCount}/{project.pages.length}{unit}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* ページ一覧 */}
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-bold text-muted">
          {unit}進捗（{project.pages.length}{unit} ・ 全完了 {completed}）
        </p>
      </div>

      {/* 追加フォーム */}
      <div className="flex gap-2 mb-3">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addPageSubmit()}
          placeholder={`${unit}のタイトル（例: 導入シーン）`}
          className="flex-1 bg-bg border border-border rounded-md px-3 py-2 text-sm text-primary
            outline-none focus:border-accent transition-colors"
        />
        <Btn onClick={addPageSubmit}>
          <Plus size={16} /> 追加
        </Btn>
      </div>

      {/* テーブルヘッダ */}
      {project.pages.length > 0 && (
        <div className="grid grid-cols-[1fr_repeat(4,44px)_28px] items-center gap-1 px-3 py-1.5 text-[10px] text-muted">
          <span>{unit}</span>
          {PAGE_STEPS.map((s) => (
            <span key={s} className="text-center">{PAGE_STEP_LABELS[s]}</span>
          ))}
          <span />
        </div>
      )}

      {/* 行 */}
      <div className="space-y-1">
        {project.pages.map((page) => {
          const complete = isPageComplete(page);
          return (
            <div
              key={page.id}
              className={`grid grid-cols-[1fr_repeat(4,44px)_28px] items-center gap-1 px-3 py-1.5 rounded-md
                ${complete ? 'bg-[var(--color-done)]/12' : 'hover:bg-surface/60'}`}
            >
              <div className="flex items-center gap-1.5 min-w-0">
                {complete && <Check size={13} className="text-[var(--color-done)] shrink-0" />}
                <input
                  value={page.title}
                  onChange={(e) => updatePageTitle(project.id, page.id, e.target.value)}
                  className={`bg-transparent text-sm outline-none w-full truncate
                    ${complete ? 'text-[var(--color-done)] font-medium' : 'text-primary'}`}
                />
              </div>
              {PAGE_STEPS.map((step) => (
                <div key={step} className="flex justify-center">
                  <StepCell
                    status={page.steps[step]}
                    label={PAGE_STEP_LABELS[step]}
                    onClick={() =>
                      setStepStatus(project.id, page.id, step, nextStepStatus(page.steps[step]))
                    }
                  />
                </div>
              ))}
              <button
                onClick={() => removePage(project.id, page.id)}
                className="text-muted hover:text-red-400 transition-colors flex justify-center"
                title={`この${unit}を削除`}
              >
                <Trash2 size={14} />
              </button>
            </div>
          );
        })}
      </div>

      <PaceModal
        open={paceOpen}
        pace={project.pace}
        onClose={() => setPaceOpen(false)}
        onSave={(p) => updatePace(project.id, p)}
      />
    </div>
  );
};

export default ProjectDetailPage;
