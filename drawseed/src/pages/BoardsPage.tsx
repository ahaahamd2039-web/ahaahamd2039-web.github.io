import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, Plus, Trash2, ImageOff } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { saveBoard, deleteBoard } from '../api';
import Modal from '../components/Modal';

const BoardsPage: React.FC = () => {
  const { boards, reloadBoards } = useApp();
  const navigate = useNavigate();

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [memo, setMemo] = useState('');

  const handleCreate = async () => {
    const t = title.trim();
    if (!t) return;
    const id = await saveBoard({ title: t, memo: memo.trim() || undefined });
    await reloadBoards();
    setModalOpen(false);
    setTitle('');
    setMemo('');
    navigate(`/board?id=${id}`);
  };

  const handleDelete = async (e: React.MouseEvent, id: string, name: string) => {
    e.stopPropagation();
    if (!confirm(`ボード「${name}」を削除しますか？（中の画像もすべて削除されます）`)) return;
    await deleteBoard(id);
    await reloadBoards();
  };

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2">
          <LayoutGrid size={18} className="text-accent" />
          <h1 className="text-base font-bold">資料ボード</h1>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-sm hover:bg-accent-hover transition-colors"
        >
          <Plus size={16} />
          新規ボード
        </button>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        {boards.length === 0 ? (
          <div className="text-center text-muted text-sm py-16">
            ボードがありません。「新規ボード」か、お題ガチャから作成できます。
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
            {boards.map(b => (
              <div
                key={b.id}
                onClick={() => navigate(`/board?id=${b.id}`)}
                className="group cursor-pointer rounded-lg border border-border bg-surface overflow-hidden hover:border-accent transition-colors"
              >
                <div className="aspect-[4/3] bg-bg flex items-center justify-center overflow-hidden">
                  {b.cover ? (
                    <img src={b.cover} alt={b.title} className="w-full h-full object-cover" />
                  ) : (
                    <ImageOff size={28} className="text-muted" />
                  )}
                </div>
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-bold line-clamp-2 flex-1">{b.title}</p>
                    <button
                      onClick={e => handleDelete(e, b.id, b.title)}
                      className="text-muted hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      title="削除"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                  <p className="text-xs text-muted mt-1">画像 {b.image_count} 枚</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={modalOpen} title="新規ボード" onClose={() => setModalOpen(false)}>
        <div className="space-y-4">
          <div>
            <label className="block text-xs text-muted mb-1">タイトル</label>
            <input
              value={title}
              onChange={e => setTitle(e.target.value)}
              autoFocus
              placeholder="例：和風美人 × 夕焼け"
              className="w-full px-3 py-2 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent"
            />
          </div>
          <div>
            <label className="block text-xs text-muted mb-1">メモ（任意）</label>
            <textarea
              value={memo}
              onChange={e => setMemo(e.target.value)}
              rows={3}
              className="w-full px-3 py-2 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent resize-none"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-md text-sm text-muted hover:text-primary"
            >
              キャンセル
            </button>
            <button
              onClick={handleCreate}
              disabled={!title.trim()}
              className="px-4 py-2 rounded-md bg-accent text-white text-sm hover:bg-accent-hover disabled:opacity-50"
            >
              作成
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default BoardsPage;
