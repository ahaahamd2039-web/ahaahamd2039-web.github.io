import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Dices, RefreshCw, Save, LayoutGrid, Check } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { getAllItems, saveDrawLog, saveBoard } from '../api';
import type { PromptItem } from '../types';

// 1カテゴリ分の抽選結果
interface DrawnPart {
  categoryId: string;
  categoryName: string;
  color: string;
  text: string;
}

const GachaPage: React.FC = () => {
  const { categories, reloadLogs, reloadBoards } = useApp();
  const navigate = useNavigate();

  const [items, setItems] = useState<PromptItem[]>([]);
  // 抽選に含めるカテゴリ（初期は全オン）
  const [enabled, setEnabled] = useState<Record<string, boolean>>({});
  const [drawn, setDrawn] = useState<DrawnPart[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getAllItems().then(setItems).catch(e => console.error(e));
  }, []);

  // カテゴリ一覧が読み込まれたら、まだ設定のないものを既定onにする
  useEffect(() => {
    setEnabled(prev => {
      const next = { ...prev };
      categories.forEach(c => {
        if (next[c.id] === undefined) next[c.id] = true;
      });
      return next;
    });
  }, [categories]);

  const itemsByCat = useMemo(() => {
    const map: Record<string, PromptItem[]> = {};
    items.forEach(i => {
      (map[i.category_id] ||= []).push(i);
    });
    return map;
  }, [items]);

  const activeCats = categories.filter(c => enabled[c.id] && (itemsByCat[c.id]?.length ?? 0) > 0);

  const roll = () => {
    if (activeCats.length === 0) return;
    setSaved(false);
    setSpinning(true);
    // 軽い演出：数回切り替えてから確定
    let ticks = 0;
    const pickOne = (): DrawnPart[] =>
      activeCats.map(c => {
        const pool = itemsByCat[c.id];
        const pick = pool[Math.floor(Math.random() * pool.length)];
        return { categoryId: c.id, categoryName: c.name, color: c.color || '#7c5cff', text: pick.text };
      });

    const timer = setInterval(() => {
      setDrawn(pickOne());
      ticks++;
      if (ticks >= 8) {
        clearInterval(timer);
        setSpinning(false);
      }
    }, 60);
  };

  const promptText = drawn.map(d => d.text).join(' × ');

  const handleSaveLog = async () => {
    if (!promptText) return;
    await saveDrawLog(promptText);
    await reloadLogs();
    setSaved(true);
  };

  const handleCreateBoard = async () => {
    if (!promptText) return;
    const boardId = await saveBoard({ title: promptText, promptText });
    await saveDrawLog(promptText, undefined, boardId);
    await reloadBoards();
    await reloadLogs();
    navigate(`/board?id=${boardId}`);
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-4 border-b border-border flex items-center gap-2">
        <Dices size={18} className="text-accent" />
        <h1 className="text-base font-bold">お題ガチャ</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {/* カテゴリ選択 */}
        <div className="mb-6">
          <p className="text-xs text-muted mb-2">抽選に使うカテゴリ</p>
          <div className="flex flex-wrap gap-2">
            {categories.map(c => {
              const n = itemsByCat[c.id]?.length ?? 0;
              const on = !!enabled[c.id] && n > 0;
              return (
                <button
                  key={c.id}
                  onClick={() => setEnabled(p => ({ ...p, [c.id]: !p[c.id] }))}
                  disabled={n === 0}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs border transition-colors
                    ${on ? 'text-white border-transparent' : 'text-muted border-border bg-surface'}
                    ${n === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}
                  style={on ? { backgroundColor: c.color || '#7c5cff' } : undefined}
                >
                  {on && <Check size={12} />}
                  {c.name}
                  <span className="opacity-70">({n})</span>
                </button>
              );
            })}
          </div>
          {categories.length === 0 && (
            <p className="text-xs text-muted mt-2">
              カテゴリがありません。設定ページでお題を登録してください。
            </p>
          )}
        </div>

        {/* 結果表示 */}
        <div className="rounded-xl border border-border bg-surface p-8 min-h-[220px] flex flex-col items-center justify-center">
          {drawn.length === 0 ? (
            <p className="text-muted text-sm">
              「ガチャを回す」で今日のお題を決めよう
            </p>
          ) : (
            <div className="w-full">
              <div className="flex flex-wrap items-center justify-center gap-2 mb-4">
                {drawn.map((d, i) => (
                  <React.Fragment key={d.categoryId}>
                    {i > 0 && <span className="text-muted">×</span>}
                    <div className="flex flex-col items-center">
                      <span className="text-[10px] text-muted mb-1">{d.categoryName}</span>
                      <span
                        className="px-4 py-2 rounded-lg text-sm font-bold text-white"
                        style={{ backgroundColor: d.color }}
                      >
                        {d.text}
                      </span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
              <p className="text-center text-lg font-bold mt-4">{promptText}</p>
            </div>
          )}
        </div>

        {/* 操作ボタン */}
        <div className="flex flex-wrap gap-3 mt-6 justify-center">
          <button
            onClick={roll}
            disabled={spinning || activeCats.length === 0}
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-accent text-white text-sm font-bold hover:bg-accent-hover transition-colors disabled:opacity-50"
          >
            {spinning ? <RefreshCw size={16} className="animate-spin" /> : <Dices size={16} />}
            {drawn.length === 0 ? 'ガチャを回す' : 'もう一度回す'}
          </button>

          {drawn.length > 0 && !spinning && (
            <>
              <button
                onClick={handleSaveLog}
                disabled={saved}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-surface border border-border text-sm hover:text-primary text-muted transition-colors disabled:opacity-60"
              >
                {saved ? <Check size={16} className="text-accent" /> : <Save size={16} />}
                {saved ? 'ログに保存済み' : 'ログに保存'}
              </button>
              <button
                onClick={handleCreateBoard}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full bg-surface border border-border text-sm hover:text-primary text-muted transition-colors"
              >
                <LayoutGrid size={16} />
                このお題で資料ボードを作る
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default GachaPage;
