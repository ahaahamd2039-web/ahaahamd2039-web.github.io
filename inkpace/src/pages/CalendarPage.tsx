import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { isProjectDone, eventCoversDate, type CalendarEvent } from '../types';
import { Btn, Input, Modal } from '../components/ui';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

const ymd = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// ─── 予定モーダル(追加/編集 兼用) ─────────────────
interface EventModalState {
  mode: 'add' | 'edit';
  id?: string;
  title: string;
  start: string;
  end: string;
}

const EventModal: React.FC<{
  state: EventModalState | null;
  onClose: () => void;
  onSave: (s: EventModalState) => void;
  onDelete: (id: string) => void;
}> = ({ state, onClose, onSave, onDelete }) => {
  const [draft, setDraft] = useState<EventModalState | null>(state);

  React.useEffect(() => setDraft(state), [state]);

  if (!draft) return null;
  const canSave = draft.title.trim() !== '' && draft.start !== '' && draft.end !== '';

  return (
    <Modal
      open={!!draft}
      title={draft.mode === 'add' ? '予定を追加' : '予定を編集'}
      onClose={onClose}
    >
      <div className="space-y-4">
        <Input
          label="タイトル"
          value={draft.title}
          onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          placeholder="例: 友人と忘年会 / バイト"
          autoFocus
        />
        <div className="grid grid-cols-2 gap-3">
          <Input
            label="開始日"
            type="date"
            value={draft.start}
            onChange={(e) => setDraft({ ...draft, start: e.target.value })}
          />
          <Input
            label="終了日"
            type="date"
            value={draft.end}
            onChange={(e) => setDraft({ ...draft, end: e.target.value })}
          />
        </div>
        <p className="text-[11px] text-muted">
          開始日と終了日を別にすると、複数日にわたる予定になります。
        </p>
        <div className="flex items-center gap-2 pt-1">
          {draft.mode === 'edit' && draft.id && (
            <Btn variant="danger" size="sm" onClick={() => onDelete(draft.id!)}>
              削除
            </Btn>
          )}
          <div className="ml-auto flex gap-2">
            <Btn variant="secondary" onClick={onClose}>キャンセル</Btn>
            <Btn onClick={() => onSave(draft)} disabled={!canSave}>
              {draft.mode === 'add' ? '追加' : '保存'}
            </Btn>
          </div>
        </div>
      </div>
    </Modal>
  );
};

// ─── 本体 ─────────────────────────────────────────
const CalendarPage: React.FC = () => {
  const { projects, events, addEvent, updateEvent, removeEvent } = useApp();
  const navigate = useNavigate();
  const today = new Date();
  const [cursor, setCursor] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [modal, setModal] = useState<EventModalState | null>(null);

  // 締切マップ(完了済みは除く)
  const deadlines = useMemo(() => {
    const map = new Map<string, { id: string; title: string }[]>();
    projects.filter((p) => !isProjectDone(p)).forEach((p) => {
      if (!map.has(p.deadline)) map.set(p.deadline, []);
      map.get(p.deadline)!.push({ id: p.id, title: p.title });
    });
    return map;
  }, [projects]);

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  const todayStr = ymd(today);

  // 指定日にかかる自由予定を返す
  const eventsOn = (dateStr: string): CalendarEvent[] =>
    events.filter((ev) => eventCoversDate(ev, dateStr));

  // ─── モーダル操作 ───
  const openAdd = (dateStr: string) =>
    setModal({ mode: 'add', title: '', start: dateStr, end: dateStr });

  const openEdit = (ev: CalendarEvent) =>
    setModal({ mode: 'edit', id: ev.id, title: ev.title, start: ev.start, end: ev.end });

  const save = (s: EventModalState) => {
    if (s.mode === 'add') {
      addEvent({ title: s.title.trim(), start: s.start, end: s.end });
    } else if (s.id) {
      updateEvent(s.id, { title: s.title.trim(), start: s.start, end: s.end });
    }
    setModal(null);
  };

  const del = (id: string) => {
    removeEvent(id);
    setModal(null);
  };

  return (
    <div className="p-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-5">
        <h1 className="text-xl font-bold text-primary">{year}年 {month + 1}月</h1>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface"
            aria-label="前の月"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}
            className="text-xs text-muted hover:text-primary px-2 py-1 rounded-md hover:bg-surface"
          >
            今日
          </button>
          <button
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="p-1.5 rounded-md text-muted hover:text-primary hover:bg-surface"
            aria-label="次の月"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      {/* 曜日ヘッダ */}
      <div className="grid grid-cols-7 mb-1">
        {WEEKDAYS.map((w, i) => (
          <div
            key={w}
            className={`text-center text-[11px] py-1 ${
              i === 0 ? 'text-red-400' : i === 6 ? 'text-accent' : 'text-muted'
            }`}
          >
            {w}
          </div>
        ))}
      </div>

      {/* 日付グリッド */}
      <div className="grid grid-cols-7 gap-1">
        {cells.map((day, idx) => {
          if (day === null) return <div key={`empty-${idx}`} />;
          const dateStr = ymd(new Date(year, month, day));
          const isToday = dateStr === todayStr;
          const dls = deadlines.get(dateStr) ?? [];
          const evs = eventsOn(dateStr);
          return (
            <div
              key={dateStr}
              onDoubleClick={() => openAdd(dateStr)}
              className={`min-h-[120px] rounded-md border p-2 bg-surface cursor-pointer
                ${isToday ? 'border-accent' : 'border-border'}`}
              title="ダブルクリックで予定を追加"
            >
              <div className={`text-sm mb-1.5 ${isToday ? 'text-accent font-bold' : 'text-muted'}`}>
                {day}
              </div>
              <div className="space-y-1">
                {/* 締切(赤) */}
                {dls.map((ev) => (
                  <button
                    key={`dl-${ev.id}`}
                    onClick={(e) => { e.stopPropagation(); navigate(`/project/${ev.id}`); }}
                    className="w-full flex items-center gap-1.5 text-[11px] leading-tight px-1.5 py-1 rounded
                      bg-red-500/15 text-red-400 hover:bg-red-500/25 transition-colors"
                    title={`${ev.title} 締切`}
                  >
                    <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" aria-hidden />
                    <span className="truncate">{ev.title}</span>
                    <span className="sr-only">締切</span>
                  </button>
                ))}
                {/* 自由予定(青) */}
                {evs.map((ev) => (
                  <button
                    key={`ev-${ev.id}`}
                    onClick={(e) => { e.stopPropagation(); openEdit(ev); }}
                    className="w-full flex items-center gap-1.5 text-[11px] leading-tight px-1.5 py-1 rounded
                      bg-accent/15 text-accent hover:bg-accent/25 transition-colors"
                    title={`${ev.title}${ev.start !== ev.end ? `（${ev.start}〜${ev.end}）` : ''}`}
                  >
                    <span className="w-2 h-2 rounded-full bg-accent shrink-0" aria-hidden />
                    <span className="truncate">{ev.title}</span>
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-[11px] text-muted mt-4">
        <span className="text-red-400">赤</span>=締切（クリックで詳細） ／{' '}
        <span className="text-accent">青</span>=自由な予定（クリックで編集）。日付をダブルクリックで予定を追加。
      </p>

      <EventModal state={modal} onClose={() => setModal(null)} onSave={save} onDelete={del} />
    </div>
  );
};

export default CalendarPage;
