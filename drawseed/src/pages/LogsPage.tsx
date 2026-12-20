import React from 'react';
import { useNavigate } from 'react-router-dom';
import { History, Trash2, LayoutGrid } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { deleteDrawLog } from '../api';

// 日付ごとにログをまとめる
function groupByDate<T extends { created_at: string }>(rows: T[]): [string, T[]][] {
  const map = new Map<string, T[]>();
  rows.forEach(r => {
    const day = r.created_at.slice(0, 10);
    const bucket = map.get(day);
    if (bucket) bucket.push(r);
    else map.set(day, [r]);
  });
  return [...map.entries()];
}

const LogsPage: React.FC = () => {
  const { logs, reloadLogs, boards } = useApp();
  const navigate = useNavigate();

  const handleDelete = async (id: string) => {
    if (!confirm('この記録を削除しますか？')) return;
    await deleteDrawLog(id);
    await reloadLogs();
  };

  const boardExists = (id?: string) => !!id && boards.some(b => b.id === id);
  const grouped = groupByDate(logs);

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-4 border-b border-border flex items-center gap-2">
        <History size={18} className="text-accent" />
        <h1 className="text-base font-bold">制作ログ</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {logs.length === 0 ? (
          <div className="text-center text-muted text-sm py-16">
            まだ記録がありません。お題ガチャで引いたお題を保存すると、ここに残ります。
          </div>
        ) : (
          <div className="space-y-6 max-w-2xl">
            {grouped.map(([day, rows]) => (
              <div key={day}>
                <p className="text-xs text-muted mb-2">{day}</p>
                <div className="space-y-2">
                  {rows.map(log => (
                    <div
                      key={log.id}
                      className="group flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate">{log.prompt_text}</p>
                        <p className="text-[11px] text-muted mt-0.5">{log.created_at.slice(11, 16)}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {boardExists(log.board_id) && (
                          <button
                            onClick={() => navigate(`/board?id=${log.board_id}`)}
                            className="flex items-center gap-1 text-xs text-accent hover:underline"
                          >
                            <LayoutGrid size={13} /> ボード
                          </button>
                        )}
                        <button
                          onClick={() => handleDelete(log.id)}
                          className="text-muted hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                          title="削除"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default LogsPage;
