import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ImagePlus, Trash2, X, Link as LinkIcon, ExternalLink,
  Plus, Undo2, Redo2, Pencil, Scaling, LayoutGrid,
} from 'lucide-react';
import {
  getBoard, getBoardImages, addBoardImage, moveBoardImage,
  deleteBoardImage, updateBoardImage, bringBoardImageToFront,
  fetchImageAsDataUrl, openUrl,
} from '../api';
import { useApp } from '../store/AppContext';
import { fileToDataUrl, shrinkDataUrl, extractPalette } from '../utils/image';
import type { Board, BoardImage, ShortcutSite } from '../types';

// ─── Undo/Redo で扱う操作の型 ─────────────────────
// add: 画像追加 / delete: 削除 / transform: 移動・リサイズ
type UndoAction =
  | { type: 'add'; image: BoardImage }
  | { type: 'delete'; image: BoardImage }
  | { type: 'transform'; id: string; before: { x: number; y: number; w: number }; after: { x: number; y: number; w: number } };

const BoardDetailPage: React.FC = () => {
  const [params] = useSearchParams();
  const boardId = params.get('id') || '';
  const navigate = useNavigate();
  const { reloadBoards, shortcutSites, updateShortcutSites } = useApp();

  const [board, setBoard] = useState<Board | null>(null);
  const [images, setImages] = useState<BoardImage[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);

  // undo/redo スタック
  const [undoStack, setUndoStack] = useState<UndoAction[]>([]);
  const [redoStack, setRedoStack] = useState<UndoAction[]>([]);

  const load = useCallback(async () => {
    if (!boardId) return;
    try {
      setBoard(await getBoard(boardId));
      setImages(await getBoardImages(boardId));
    } catch (e) {
      console.error(e);
    }
  }, [boardId]);

  useEffect(() => { load(); }, [load]);

  // ─── ヒント表示（操作フィードバック） ─────────────
  const [hint, setHint] = useState<string | null>(null);
  const hintTimer = useRef<number | undefined>(undefined);
  const showHint = useCallback((msg: string) => {
    setHint(msg);
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHint(null), 2600);
  }, []);

  // ─── 画像の挿入（追加履歴を積む）─────────────────
  // 1枚挿入してDBのレコード(確定id等)を返す
  const insertImage = useCallback(async (opts: {
    data: string; palette?: string; sourceUrl?: string; posX: number; posY: number; width: number;
  }): Promise<BoardImage | null> => {
    try {
      const id = await addBoardImage({
        boardId,
        data: opts.data,
        palette: opts.palette,
        sourceUrl: opts.sourceUrl,
        posX: opts.posX,
        posY: opts.posY,
        width: opts.width,
      });
      // DB側で採番された z_index 等を取り込むため再取得
      const fresh = await getBoardImages(boardId);
      setImages(fresh);
      await reloadBoards();
      return fresh.find(im => im.id === id) ?? null;
    } catch (e) {
      console.error('画像追加エラー', e);
      return null;
    }
  }, [boardId, reloadBoards]);

  // ファイル群を取り込む
  const addFiles = useCallback(async (files: FileList | File[]) => {
    const arr = Array.from(files).filter(f => f.type.startsWith('image/'));
    if (arr.length === 0) return;
    setBusy(true);
    let offset = images.length * 24;
    const added: BoardImage[] = [];
    for (const file of arr) {
      try {
        const raw = await fileToDataUrl(file);
        const data = await shrinkDataUrl(raw);
        const palette = await extractPalette(data);
        const rec = await insertImage({
          data, palette: palette.join(','),
          posX: 40 + offset, posY: 40 + offset, width: 320,
        });
        if (rec) added.push(rec);
        offset += 24;
      } catch (e) {
        console.error('画像追加エラー', e);
      }
    }
    if (added.length > 0) {
      setUndoStack(prev => [...prev, ...added.map(image => ({ type: 'add', image } as UndoAction))]);
      setRedoStack([]);
    }
    setBusy(false);
  }, [images.length, insertImage]);

  // URL から取り込む（ブラウザD&D / URL貼り付け）
  const addFromUrl = useCallback(async (url: string) => {
    setBusy(true);
    showHint('画像を取得中…');
    try {
      const raw = await fetchImageAsDataUrl(url);
      const data = await shrinkDataUrl(raw);
      const palette = await extractPalette(data);
      const offset = images.length * 24;
      const rec = await insertImage({
        data, palette: palette.join(','), sourceUrl: url,
        posX: 40 + offset, posY: 40 + offset, width: 320,
      });
      if (rec) {
        setUndoStack(prev => [...prev, { type: 'add', image: rec }]);
        setRedoStack([]);
        showHint('画像を取り込みました');
      } else {
        showHint('画像を追加できませんでした');
      }
    } catch (e) {
      console.error(e);
      showHint('画像の取得に失敗しました（URLを確認してください）');
    }
    setBusy(false);
  }, [images.length, insertImage, showHint]);

  // ─── ドロップ（OSファイル / ブラウザ画像）─────────
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    // 1) OSのファイル
    if (e.dataTransfer.files.length > 0) {
      addFiles(e.dataTransfer.files);
      return;
    }
    // 2) ブラウザからの画像ドラッグ（HTMLやURL文字列が渡る）
    const html = e.dataTransfer.getData('text/html');
    const uri = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
    let imgUrl = '';
    if (html) {
      const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
      if (m) imgUrl = m[1];
    }
    if (!imgUrl && uri && /^https?:\/\//i.test(uri.trim())) {
      imgUrl = uri.trim();
    }
    if (imgUrl) {
      addFromUrl(imgUrl);
    } else {
      showHint('画像を取り込めませんでした。画像そのものをドラッグしてください');
    }
  }, [addFiles, addFromUrl, showHint]);

  // ─── クリップボード貼り付け（Ctrl+V）───────────
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // 入力欄にフォーカスがある時は通常の貼り付けを優先
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;

      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        addFiles(files);
        showHint(`画像を${files.length}枚貼り付けました`);
        return;
      }
      const text = e.clipboardData?.getData('text')?.trim() ?? '';
      if (/^https?:\/\//i.test(text)) {
        e.preventDefault();
        addFromUrl(text);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addFiles, addFromUrl, showHint]);

  // ─── 削除（履歴を積む）───────────────────────────
  const deleteImage = useCallback(async (id: string, pushUndo = true) => {
    const target = images.find(im => im.id === id);
    await deleteBoardImage(id);
    if (selected === id) setSelected(null);
    setImages(prev => prev.filter(im => im.id !== id));
    await reloadBoards();
    if (pushUndo && target) {
      setUndoStack(prev => [...prev, { type: 'delete', image: target }]);
      setRedoStack([]);
    }
  }, [images, selected, reloadBoards]);

  // ─── 最前面化（触った画像を前へ・undo対象外）──────
  const bringToFront = useCallback(async (id: string) => {
    // 楽観更新：ローカルの z_index を最大+1 に
    setImages(prev => {
      const maxZ = prev.reduce((m, im) => Math.max(m, im.z_index), 0);
      return prev.map(im => im.id === id ? { ...im, z_index: maxZ + 1 } : im);
    });
    try { await bringBoardImageToFront(id, boardId); }
    catch (e) { console.error(e); }
  }, [boardId]);

  // ─── 一括変形（サイズ揃え / 整列）────────────────
  // 複数画像の transform をまとめて適用し、まとめて履歴に積む
  const applyBulkTransform = useCallback(async (
    targets: { id: string; x: number; y: number; w: number }[],
  ) => {
    if (targets.length === 0) return;
    const actions: UndoAction[] = [];
    setImages(prev => {
      const map = new Map(targets.map(t => [t.id, t]));
      return prev.map(im => {
        const t = map.get(im.id);
        if (!t) return im;
        actions.push({
          type: 'transform', id: im.id,
          before: { x: im.pos_x, y: im.pos_y, w: im.width },
          after: { x: t.x, y: t.y, w: t.w },
        });
        return { ...im, pos_x: t.x, pos_y: t.y, width: t.w };
      });
    });
    // DB保存
    await Promise.all(targets.map(t => moveBoardImage(t.id, t.x, t.y, t.w).catch(console.error)));
    if (actions.length > 0) {
      setUndoStack(prev => [...prev, ...actions]);
      setRedoStack([]);
    }
  }, []);

  // 全画像のサイズを、選択画像（なければ先頭）の幅に揃える
  const equalizeSizes = useCallback(() => {
    if (images.length === 0) return;
    const base = images.find(im => im.id === selected) ?? images[0];
    const w = base.width;
    applyBulkTransform(images.map(im => ({ id: im.id, x: im.pos_x, y: im.pos_y, w })));
    showHint(`サイズを ${Math.round(w)}px に揃えました`);
  }, [images, selected, applyBulkTransform, showHint]);

  // 全画像をグリッド状に整列（サイズは各自の幅のまま、行の高さは最大に合わせる）
  const arrangeGrid = useCallback(() => {
    if (images.length === 0) return;
    const gap = 16;
    const startX = 24;
    const startY = 24;
    // キャンバス幅から列数を決める
    const canvasW = canvasRef.current?.clientWidth ?? 1000;
    // 代表幅（最大幅）で列数算出
    const colW = Math.max(...images.map(im => im.width));
    const cols = Math.max(1, Math.floor((canvasW - startX) / (colW + gap)));

    // 画像の表示高さを推定するため、width と実アスペクト比が必要。
    // ここでは data URL から比率を測るのは重いので、行ごとに「その行の最大高さ」を
    // 画像要素の実際の描画高さから取得する。まず各要素の高さを集める。
    const heights = new Map<string, number>();
    images.forEach(im => {
      const el = document.getElementById(`bimg-${im.id}`);
      heights.set(im.id, el?.clientHeight ?? im.width);
    });

    const targets: { id: string; x: number; y: number; w: number }[] = [];
    let col = 0;
    let rowTop = startY;
    let rowMaxH = 0;
    images.forEach(im => {
      if (col >= cols) {
        col = 0;
        rowTop += rowMaxH + gap;
        rowMaxH = 0;
      }
      const x = startX + col * (colW + gap);
      targets.push({ id: im.id, x, y: rowTop, w: im.width });
      rowMaxH = Math.max(rowMaxH, heights.get(im.id) ?? im.width);
      col++;
    });
    applyBulkTransform(targets);
    showHint('グリッド状に整列しました');
  }, [images, applyBulkTransform, showHint]);

  // ─── ドラッグ移動 ─────────────────────────────
  const dragState = useRef<
    { id: string; startX: number; startY: number; origX: number; origY: number; lastX: number; lastY: number; width: number; moved: boolean } | null
  >(null);
  const moveHandler = useRef<(e: MouseEvent) => void>(() => {});
  const upHandler = useRef<() => void>(() => {});
  const onMouseMove = useCallback((e: MouseEvent) => moveHandler.current(e), []);
  const onMouseUp = useCallback(() => upHandler.current(), []);

  useEffect(() => {
    moveHandler.current = (e: MouseEvent) => {
      const st = dragState.current;
      if (!st) return;
      const dx = e.clientX - st.startX;
      const dy = e.clientY - st.startY;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) st.moved = true;
      st.lastX = st.origX + dx;
      st.lastY = st.origY + dy;
      setImages(prev => prev.map(im =>
        im.id === st.id ? { ...im, pos_x: st.lastX, pos_y: st.lastY } : im
      ));
    };
    upHandler.current = () => {
      const st = dragState.current;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      dragState.current = null;
      if (!st || !st.moved) return;
      moveBoardImage(st.id, st.lastX, st.lastY, st.width).catch(console.error);
      // 移動を履歴に記録
      setUndoStack(prev => [...prev, {
        type: 'transform', id: st.id,
        before: { x: st.origX, y: st.origY, w: st.width },
        after: { x: st.lastX, y: st.lastY, w: st.width },
      }]);
      setRedoStack([]);
    };
  });

  const onImageMouseDown = (e: React.MouseEvent, img: BoardImage) => {
    e.preventDefault();
    setSelected(img.id);
    bringToFront(img.id);
    dragState.current = {
      id: img.id,
      startX: e.clientX, startY: e.clientY,
      origX: img.pos_x, origY: img.pos_y,
      lastX: img.pos_x, lastY: img.pos_y,
      width: img.width, moved: false,
    };
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  };

  // ─── リサイズ ───────────────────────────────────
  const MIN_W = 100;
  const MAX_W = 2000;

  // プレビュー：操作中はローカルstateのみ更新（DB保存・履歴なし）
  const previewWidth = useCallback((id: string, width: number) => {
    const w = Math.max(MIN_W, Math.min(MAX_W, Math.round(width)));
    setImages(prev => prev.map(im => im.id === id ? { ...im, width: w } : im));
  }, []);

  // 確定：DB保存し、変更があれば履歴に積む（before は呼び出し側が保持）
  const commitWidth = useCallback(async (id: string, beforeW: number) => {
    const img = images.find(im => im.id === id);
    if (!img) return;
    const after = img.width;
    await moveBoardImage(id, img.pos_x, img.pos_y, after);
    if (beforeW !== after) {
      setUndoStack(prev => [...prev, {
        type: 'transform', id,
        before: { x: img.pos_x, y: img.pos_y, w: beforeW },
        after: { x: img.pos_x, y: img.pos_y, w: after },
      }]);
      setRedoStack([]);
    }
  }, [images]);

  // ─── Undo / Redo ─────────────────────────────────
  const undo = useCallback(async () => {
    setUndoStack(prev => {
      if (prev.length === 0) return prev;
      const action = prev[prev.length - 1];
      (async () => {
        if (action.type === 'add') {
          // 追加の取り消し = 削除
          await deleteBoardImage(action.image.id);
          setImages(cur => cur.filter(im => im.id !== action.image.id));
        } else if (action.type === 'delete') {
          // 削除の取り消し = 同じidで復元
          const im = action.image;
          await addBoardImage({
            id: im.id, boardId: im.board_id, data: im.data,
            note: im.note, sourceUrl: im.source_url, palette: im.palette ?? undefined,
            posX: im.pos_x, posY: im.pos_y, width: im.width,
          });
          setImages(await getBoardImages(boardId));
        } else {
          // 変形の取り消し = before に戻す
          await moveBoardImage(action.id, action.before.x, action.before.y, action.before.w);
          setImages(cur => cur.map(im => im.id === action.id
            ? { ...im, pos_x: action.before.x, pos_y: action.before.y, width: action.before.w } : im));
        }
        await reloadBoards();
      })();
      setRedoStack(r => [...r, action]);
      return prev.slice(0, -1);
    });
  }, [boardId, reloadBoards]);

  const redo = useCallback(async () => {
    setRedoStack(prev => {
      if (prev.length === 0) return prev;
      const action = prev[prev.length - 1];
      (async () => {
        if (action.type === 'add') {
          const im = action.image;
          await addBoardImage({
            id: im.id, boardId: im.board_id, data: im.data,
            note: im.note, sourceUrl: im.source_url, palette: im.palette ?? undefined,
            posX: im.pos_x, posY: im.pos_y, width: im.width,
          });
          setImages(await getBoardImages(boardId));
        } else if (action.type === 'delete') {
          await deleteBoardImage(action.image.id);
          setImages(cur => cur.filter(im => im.id !== action.image.id));
        } else {
          await moveBoardImage(action.id, action.after.x, action.after.y, action.after.w);
          setImages(cur => cur.map(im => im.id === action.id
            ? { ...im, pos_x: action.after.x, pos_y: action.after.y, width: action.after.w } : im));
        }
        await reloadBoards();
      })();
      setUndoStack(u => [...u, action]);
      return prev.slice(0, -1);
    });
  }, [boardId, reloadBoards]);

  // ─── キーボード操作（Del / Ctrl+Z / Ctrl+Y） ───────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;

      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) {
        e.preventDefault();
        deleteImage(selected);
      } else if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, deleteImage, undo, redo]);

  const selectedImage = images.find(im => im.id === selected) || null;

  if (!boardId) {
    return <div className="p-6 text-muted text-sm">ボードが指定されていません。</div>;
  }

  return (
    <div className="flex flex-col h-full">
      <header className="px-6 py-3 border-b border-border flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={() => navigate('/boards')} className="text-muted hover:text-primary shrink-0">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-base font-bold truncate">{board?.title ?? 'ボード'}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Undo / Redo */}
          <div className="flex items-center gap-1">
            <button
              onClick={undo}
              disabled={undoStack.length === 0}
              className="p-2 rounded-full text-muted hover:text-primary hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
              title="元に戻す（Ctrl+Z）"
            ><Undo2 size={16} /></button>
            <button
              onClick={redo}
              disabled={redoStack.length === 0}
              className="p-2 rounded-full text-muted hover:text-primary hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
              title="やり直す（Ctrl+Y）"
            ><Redo2 size={16} /></button>
          </div>

          {/* サイズ揃え / 整列 */}
          <div className="flex items-center gap-1 mr-1">
            <button
              onClick={equalizeSizes}
              disabled={images.length === 0}
              className="p-2 rounded-full text-muted hover:text-primary hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
              title="サイズを揃える（選択画像の幅に統一）"
            ><Scaling size={16} /></button>
            <button
              onClick={arrangeGrid}
              disabled={images.length === 0}
              className="p-2 rounded-full text-muted hover:text-primary hover:bg-surface disabled:opacity-30 disabled:hover:bg-transparent transition-colors"
              title="グリッド整列"
            ><LayoutGrid size={16} /></button>
          </div>

          {/* サイトショートカット群 */}
          <SiteShortcuts sites={shortcutSites} onSave={updateShortcutSites} />

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={e => { if (e.target.files) addFiles(e.target.files); e.target.value = ''; }}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-accent text-white text-sm hover:bg-accent-hover transition-colors"
          >
            <ImagePlus size={16} />
            画像を追加
          </button>
        </div>
      </header>

      <div className="flex-1 flex overflow-hidden">
        {/* キャンバス */}
        <div
          ref={canvasRef}
          onDrop={handleDrop}
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onMouseDown={() => setSelected(null)}
          className={`relative flex-1 overflow-auto bg-bg ${dragOver ? 'ring-2 ring-accent ring-inset' : ''}`}
          style={{ backgroundImage: 'radial-gradient(var(--color-border) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
        >
          {images.length === 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-muted text-sm pointer-events-none px-6 text-center">
              <ImagePlus size={32} className="mb-2 opacity-60" />
              画像をドラッグ＆ドロップ、「画像を追加」、または Ctrl+V で貼り付け
              <span className="text-xs mt-1 opacity-70">
                ブラウザの画像を直接ドラッグ＆ドロップでも取り込めます
              </span>
            </div>
          )}

          {/* ヒント表示 */}
          {(hint || busy) && (
            <div className="sticky top-3 z-20 mx-auto w-fit max-w-[90%] px-4 py-2 rounded-full bg-black/80 text-white text-xs shadow-lg pointer-events-none">
              {hint ?? '処理中…'}
            </div>
          )}

          {images.map(img => (
            <div
              key={img.id}
              id={`bimg-${img.id}`}
              onMouseDown={e => { e.stopPropagation(); onImageMouseDown(e, img); }}
              className={`absolute rounded-md overflow-hidden shadow-md cursor-move bg-surface
                ${selected === img.id ? 'ring-2 ring-accent' : 'ring-1 ring-black/10'}`}
              style={{ left: img.pos_x, top: img.pos_y, width: img.width, zIndex: img.z_index }}
            >
              <img src={img.data} alt="" draggable={false} className="w-full block select-none" />
              {/* パレット帯 */}
              {img.palette && (
                <div className="flex h-2">
                  {img.palette.split(',').filter(Boolean).map((c, i) => (
                    <div key={i} className="flex-1" style={{ backgroundColor: c }} />
                  ))}
                </div>
              )}

              {selected === img.id && (
                <div className="absolute top-1 right-1">
                  <button
                    onMouseDown={e => { e.stopPropagation(); deleteImage(img.id); }}
                    className="w-6 h-6 rounded bg-black/60 text-white flex items-center justify-center hover:bg-red-500"
                    title="削除（Del）"
                  ><Trash2 size={13} /></button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 右サイドパネル */}
        {selectedImage && (
          <ImageInfoPanel
            key={selectedImage.id}
            image={selectedImage}
            minW={MIN_W}
            maxW={MAX_W}
            onClose={() => setSelected(null)}
            onSaved={load}
            onPreview={(w) => previewWidth(selectedImage.id, w)}
            onCommit={(beforeW) => commitWidth(selectedImage.id, beforeW)}
          />
        )}
      </div>
    </div>
  );
};

// ─── サイトショートカット ─────────────────────────
const SiteShortcuts: React.FC<{
  sites: ShortcutSite[];
  onSave: (sites: ShortcutSite[]) => Promise<void>;
}> = ({ sites, onSave }) => {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');

  const add = async () => {
    const t = title.trim();
    let u = url.trim();
    if (!t || !u) return;
    if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
    await onSave([...sites, { title: t, url: u }]);
    setTitle(''); setUrl(''); setAdding(false);
  };

  const remove = async (i: number) => {
    await onSave(sites.filter((_, idx) => idx !== i));
  };

  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1.5 flex-wrap justify-end max-w-[420px]">
        {sites.map((s, i) => (
          <span key={i} className="group relative inline-flex items-center">
            <button
              onClick={() => openUrl(s.url).catch(console.error)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-surface border border-border text-sm text-muted hover:text-primary transition-colors"
              title={s.url}
            >
              <ExternalLink size={15} />
              {s.title}
            </button>
            {editing && (
              <button
                onClick={() => remove(i)}
                className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-red-500 text-white flex items-center justify-center"
                title="このボタンを削除"
              ><X size={10} /></button>
            )}
          </span>
        ))}
      </div>

      {/* 編集トグル（サイトが1つ以上あるとき） */}
      {sites.length > 0 && (
        <button
          onClick={() => setEditing(v => !v)}
          className={`p-2 rounded-full transition-colors ${editing ? 'text-accent' : 'text-muted hover:text-primary hover:bg-surface'}`}
          title="ショートカットを編集"
        ><Pencil size={14} /></button>
      )}

      {/* ＋ボタン */}
      <div className="relative">
        <button
          onClick={() => { setAdding(v => !v); setEditing(false); }}
          className="p-2 rounded-full bg-surface border border-border text-muted hover:text-primary transition-colors"
          title="サイトジャンプボタンを追加"
        ><Plus size={16} /></button>

        {adding && (
          <div className="absolute right-0 top-11 z-30 w-64 p-3 rounded-lg bg-surface border border-border shadow-xl space-y-2">
            <p className="text-xs font-bold">サイトを追加</p>
            <div>
              <label className="block text-[11px] text-muted mb-0.5">ボタン名</label>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                autoFocus
                placeholder="例：ArtStation"
                className="w-full px-2.5 py-1.5 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent"
              />
            </div>
            <div>
              <label className="block text-[11px] text-muted mb-0.5">URL</label>
              <input
                value={url}
                onChange={e => setUrl(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && add()}
                placeholder="https://..."
                className="w-full px-2.5 py-1.5 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button onClick={() => setAdding(false)} className="px-3 py-1.5 rounded-md text-xs text-muted hover:text-primary">
                キャンセル
              </button>
              <button
                onClick={add}
                disabled={!title.trim() || !url.trim()}
                className="px-3 py-1.5 rounded-md bg-accent text-white text-xs hover:bg-accent-hover disabled:opacity-50"
              >
                追加
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

// ─── 選択画像の詳細パネル ─────────────────────────
const ImageInfoPanel: React.FC<{
  image: BoardImage;
  minW: number;
  maxW: number;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onPreview: (width: number) => void;
  onCommit: (beforeW: number) => void;
}> = ({ image, minW, maxW, onClose, onSaved, onPreview, onCommit }) => {
  const [note, setNote] = useState(image.note ?? '');
  const [sourceUrl, setSourceUrl] = useState(image.source_url ?? '');
  const palette = (image.palette ?? '').split(',').filter(Boolean);

  // 操作開始時の幅（確定時に before として親へ渡す）
  const beforeWRef = useRef<number>(image.width);
  // 数値入力の表示値（操作中の端数対策に自前stateで保持）
  const [widthInput, setWidthInput] = useState<string>(String(Math.round(image.width)));

  // image.width が外部要因（undo/整列など）で変わったら入力欄へ反映
  useEffect(() => {
    setWidthInput(String(Math.round(image.width)));
  }, [image.width]);

  const clampW = (v: number) => Math.max(minW, Math.min(maxW, Math.round(v)));

  const save = async () => {
    await updateBoardImage(image.id, note.trim() || undefined, sourceUrl.trim() || undefined);
    await onSaved();
  };

  const copyColor = (c: string) => {
    navigator.clipboard?.writeText(c).catch(() => {});
  };

  return (
    <aside className="w-72 shrink-0 border-l border-border bg-surface flex flex-col overflow-y-auto">
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <span className="text-xs font-bold">画像の情報</span>
        <button onClick={onClose} className="text-muted hover:text-primary"><X size={16} /></button>
      </div>
      <div className="p-4 space-y-4">
        <img src={image.data} alt="" className="w-full rounded-md border border-border" />

        {palette.length > 0 && (
          <div>
            <p className="text-xs text-muted mb-1.5">配色パレット（クリックでコピー）</p>
            <div className="flex gap-1.5 flex-wrap">
              {palette.map((c, i) => (
                <button
                  key={i}
                  onClick={() => copyColor(c)}
                  className="w-8 h-8 rounded border border-border"
                  style={{ backgroundColor: c }}
                  title={c}
                />
              ))}
            </div>
          </div>
        )}

        {/* サイズ調整（スライダー＋数値入力） */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs text-muted">サイズ（幅）</label>
            <span className="text-xs text-muted">{Math.round(image.width)}px</span>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={minW}
              max={maxW}
              value={Math.round(image.width)}
              onPointerDown={() => { beforeWRef.current = image.width; }}
              onChange={e => onPreview(Number(e.target.value))}
              onPointerUp={() => onCommit(beforeWRef.current)}
              className="flex-1 accent-accent"
            />
            <input
              type="number"
              min={minW}
              max={maxW}
              value={widthInput}
              onFocus={() => { beforeWRef.current = image.width; }}
              onChange={e => {
                setWidthInput(e.target.value);
                const n = Number(e.target.value);
                if (!Number.isNaN(n) && e.target.value !== '') onPreview(clampW(n));
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  const n = clampW(Number(widthInput) || image.width);
                  onPreview(n);
                  setWidthInput(String(n));
                  onCommit(beforeWRef.current);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              onBlur={() => {
                const n = clampW(Number(widthInput) || image.width);
                onPreview(n);
                setWidthInput(String(n));
                onCommit(beforeWRef.current);
              }}
              className="w-16 px-2 py-1 rounded-md bg-bg border border-border text-sm text-right outline-none focus:border-accent"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-muted mb-1">メモ</label>
          <textarea
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={3}
            placeholder="ポーズ、光の向き、気になった点など"
            className="w-full px-3 py-2 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent resize-none"
          />
        </div>

        <div>
          <label className="block text-xs text-muted mb-1">参照元URL</label>
          <input
            value={sourceUrl}
            onChange={e => setSourceUrl(e.target.value)}
            placeholder="https://..."
            className="w-full px-3 py-2 rounded-md bg-bg border border-border text-sm outline-none focus:border-accent"
          />
          {image.source_url && (
            <button
              onClick={() => openUrl(image.source_url!)}
              className="flex items-center gap-1 text-xs text-accent mt-1.5 hover:underline"
            >
              <LinkIcon size={12} /> 開く
            </button>
          )}
        </div>

        <button
          onClick={save}
          className="w-full py-2 rounded-md bg-accent text-white text-sm hover:bg-accent-hover transition-colors"
        >
          保存
        </button>
      </div>
    </aside>
  );
};

export default BoardDetailPage;
