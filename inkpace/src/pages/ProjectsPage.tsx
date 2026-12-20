import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, ChevronRight, ChevronDown, Check } from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  type Project,
  type ProjectType,
  isProjectDone,
  typeLabel,
  unitLabel,
  isPageComplete,
} from '../types';
import { calcPace, fmtHours } from '../pace';
import { Btn, Input, Select, Modal } from '../components/ui';

// 締切までの残り日数(数値)。過去は負
const daysUntil = (deadline: string): number => {
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const d = new Date(deadline);
  const dl = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.round((dl.getTime() - t0.getTime()) / 86400000);
};

// 締切までの残り日数ラベル
const deadlineLabel = (deadline: string): { text: string; urgent: boolean } => {
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const d = new Date(deadline);
  const dl = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((dl.getTime() - t0.getTime()) / 86400000);
  if (diff < 0) return { text: `締切 ${deadline}（超過）`, urgent: true };
  if (diff === 0) return { text: '締切 今日', urgent: true };
  return { text: `あと${diff}日`, urgent: diff <= 7 };
};

const typeBadgeClass = (type: ProjectType): string =>
  type === 'doujinshi'
    ? 'bg-accent/15 text-accent'
    : 'bg-purple-500/15 text-purple-400';

// ─── プロジェクトカード ───────────────────────────
const ProjectCard: React.FC<{ project: Project; done?: boolean }> = ({ project, done }) => {
  const navigate = useNavigate();
  const pace = useMemo(() => calcPace(project), [project]);
  const dl = deadlineLabel(project.deadline);
  const unit = unitLabel(project.type);
  const completed = project.pages.filter(isPageComplete).length;
  const total = project.pages.length;
  const progress = total > 0 ? (completed / total) * 100 : 0;

  return (
    <button
      onClick={() => navigate(`/project/${project.id}`)}
      className={`w-full text-left rounded-lg border p-4 transition-colors
        ${done
          ? 'bg-surface/40 border-border/60 hover:border-border'
          : 'bg-surface border-border hover:border-muted'}`}
    >
      <div className="flex items-center gap-2 mb-2">
        {done && (
          <span className="flex items-center justify-center w-5 h-5 rounded-full bg-[var(--color-done)]/20">
            <Check size={12} className="text-[var(--color-done)]" />
          </span>
        )}
        <span className={`text-[10px] px-2 py-0.5 rounded-full ${typeBadgeClass(project.type)}`}>
          {typeLabel(project.type)}
        </span>
        <span className={`font-bold text-sm ${done ? 'text-muted' : 'text-primary'}`}>
          {project.title}
        </span>
        <span
          className={`ml-auto text-xs font-semibold ${
            done ? 'text-[var(--color-done)]' : dl.urgent ? 'text-[var(--color-doing)]' : 'text-muted'
          }`}
        >
          {done ? '完了 ✓' : dl.text}
        </span>
      </div>

      <div className="text-[11px] text-muted mb-2">
        工程: {project.phase}
        {total > 0 && ` ・ ${total}${unit}中 ${completed}${unit}完了`}
        {!done && pace.remainingUnits > 0 && ` ・ 1${unit} ${fmtHours(pace.hoursPerUnit)}h`}
      </div>

      <div className="h-1.5 rounded-full bg-border overflow-hidden">
        <div
          className="h-full bg-accent rounded-full"
          style={{ width: `${progress}%` }}
        />
      </div>
    </button>
  );
};

// ─── 新規作成モーダル ─────────────────────────────
const NewProjectModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { createProject } = useApp();
  const navigate = useNavigate();
  const [type, setType] = useState<ProjectType>('doujinshi');
  const [title, setTitle] = useState('');
  const [deadline, setDeadline] = useState('');

  const reset = () => {
    setType('doujinshi');
    setTitle('');
    setDeadline('');
  };

  const canSubmit = title.trim() !== '' && deadline !== '';

  const submit = () => {
    if (!canSubmit) return;
    const id = createProject({ type, title: title.trim(), deadline });
    reset();
    onClose();
    navigate(`/project/${id}`);
  };

  return (
    <Modal open={open} title="新規プロジェクト" onClose={() => { reset(); onClose(); }}>
      <div className="space-y-4">
        <Select label="種別" value={type} onChange={(e) => setType(e.target.value as ProjectType)}>
          <option value="doujinshi">同人誌</option>
          <option value="illustration">イラスト</option>
        </Select>
        <Input
          label="タイトル"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="例: 冬コミ新刊「幻想短編集」"
        />
        <Input
          label="締切日"
          type="date"
          value={deadline}
          onChange={(e) => setDeadline(e.target.value)}
        />
        <div className="flex justify-end gap-2 pt-1">
          <Btn variant="secondary" onClick={() => { reset(); onClose(); }}>キャンセル</Btn>
          <Btn onClick={submit} disabled={!canSubmit}>作成</Btn>
        </div>
      </div>
    </Modal>
  );
};

// ─── ページ本体 ───────────────────────────────────
const ProjectsPage: React.FC = () => {
  const { projects } = useApp();
  const [modalOpen, setModalOpen] = useState(false);
  // 完了済みセクションはデフォルトで畳む
  const [doneOpen, setDoneOpen] = useState(false);

  const active = projects.filter((p) => !isProjectDone(p));
  const done = projects.filter(isProjectDone);

  // 締切が近い順にソートした進行中プロジェクト(サマリー用)
  const byDeadline = [...active].sort((a, b) => daysUntil(a.deadline) - daysUntil(b.deadline));
  const nearest = byDeadline[0];

  return (
    <div className="p-6 max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-lg font-bold text-primary">プロジェクト</h1>
        <Btn onClick={() => setModalOpen(true)}>
          <Plus size={16} /> 新規作成
        </Btn>
      </div>

      {/* 締切サマリー(進行中が2件以上のとき) */}
      {active.length >= 2 && nearest && (
        <div className="mb-5 rounded-lg border border-border bg-surface p-4">
          <p className="text-xs font-bold text-muted mb-2">締切が近い順</p>
          <div className="space-y-1.5">
            {byDeadline.slice(0, 3).map((p) => {
              const d = daysUntil(p.deadline);
              const urgent = d <= 7;
              return (
                <div key={p.id} className="flex items-center gap-2 text-sm">
                  <span className="truncate text-primary">{p.title}</span>
                  <span
                    className="ml-auto shrink-0 text-xs font-semibold tabular-nums"
                    style={{ color: urgent ? 'var(--color-doing)' : 'var(--color-muted)' }}
                  >
                    {d < 0 ? `${-d}日超過` : d === 0 ? '今日' : `あと${d}日`}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {projects.length === 0 && (
        <div className="text-center text-muted text-sm py-16 border border-dashed border-border rounded-lg">
          まだプロジェクトがありません。「新規作成」から追加しましょう。
        </div>
      )}

      {/* 進行中 */}
      {active.length > 0 && (
        <>
          <p className="text-xs font-bold text-muted mb-2">進行中 {active.length}</p>
          <div className="space-y-3 mb-6">
            {active.map((p) => (
              <ProjectCard key={p.id} project={p} />
            ))}
          </div>
        </>
      )}

      {/* 完了済み（折りたたみ） */}
      {done.length > 0 && (
        <div>
          <button
            onClick={() => setDoneOpen((v) => !v)}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-surface/60
              text-xs font-bold text-muted hover:text-primary transition-colors"
          >
            {doneOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            完了済み {done.length}
            <span className="ml-auto font-normal text-muted/70">
              {doneOpen ? '' : 'クリックで展開'}
            </span>
          </button>
          {doneOpen && (
            <div className="space-y-3 mt-3">
              {done.map((p) => (
                <ProjectCard key={p.id} project={p} done />
              ))}
            </div>
          )}
        </div>
      )}

      <NewProjectModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </div>
  );
};

export default ProjectsPage;
