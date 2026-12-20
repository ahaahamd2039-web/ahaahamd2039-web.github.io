import { invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-shell';
import type {
  Setting, PromptCategory, PromptItem, DrawLog, Board, BoardImage,
} from './types';

// ─── 設定 ─────────────────────────────────────────
export const getSettings = () => invoke<Setting[]>('get_settings');
export const saveSetting = (key: string, value: string) =>
  invoke<void>('save_setting', { key, value });

// ─── お題カテゴリ ─────────────────────────────────
export const getCategories = () => invoke<PromptCategory[]>('get_categories');
export const saveCategory = (params: {
  id?: string; name: string; color?: string; sortOrder?: number;
}) =>
  invoke<string>('save_category', {
    id: params.id ?? null,
    name: params.name,
    color: params.color ?? null,
    sortOrder: params.sortOrder ?? null,
  });
export const deleteCategory = (id: string) => invoke<void>('delete_category', { id });

// ─── お題ワード ───────────────────────────────────
export const getItems = (categoryId: string) =>
  invoke<PromptItem[]>('get_items', { categoryId });
export const getAllItems = () => invoke<PromptItem[]>('get_all_items');
export const saveItem = (categoryId: string, text: string, id?: string) =>
  invoke<string>('save_item', { id: id ?? null, categoryId, text });
export const addItemsBulk = (categoryId: string, texts: string[]) =>
  invoke<void>('add_items_bulk', { categoryId, texts });
export const deleteItem = (id: string) => invoke<void>('delete_item', { id });

// ─── ガチャ履歴 ───────────────────────────────────
export const getDrawLogs = () => invoke<DrawLog[]>('get_draw_logs');
export const saveDrawLog = (promptText: string, memo?: string, boardId?: string) =>
  invoke<string>('save_draw_log', {
    promptText, memo: memo ?? null, boardId: boardId ?? null,
  });
export const deleteDrawLog = (id: string) => invoke<void>('delete_draw_log', { id });

// ─── ボード ───────────────────────────────────────
export const getBoards = () => invoke<Board[]>('get_boards');
export const getBoard = (id: string) => invoke<Board>('get_board', { id });
export const saveBoard = (params: {
  id?: string; title: string; promptText?: string; memo?: string;
}) =>
  invoke<string>('save_board', {
    id: params.id ?? null,
    title: params.title,
    promptText: params.promptText ?? null,
    memo: params.memo ?? null,
  });
export const deleteBoard = (id: string) => invoke<void>('delete_board', { id });

// ─── ボード画像 ───────────────────────────────────
export const getBoardImages = (boardId: string) =>
  invoke<BoardImage[]>('get_board_images', { boardId });
export const addBoardImage = (params: {
  id?: string; boardId: string; data: string; note?: string; sourceUrl?: string;
  palette?: string; posX: number; posY: number; width: number;
}) =>
  invoke<string>('add_board_image', {
    id: params.id ?? null,
    boardId: params.boardId,
    data: params.data,
    note: params.note ?? null,
    sourceUrl: params.sourceUrl ?? null,
    palette: params.palette ?? null,
    posX: params.posX,
    posY: params.posY,
    width: params.width,
  });
export const bringBoardImageToFront = (id: string, boardId: string) =>
  invoke<number>('bring_board_image_to_front', { id, boardId });
export const updateBoardImage = (id: string, note?: string, sourceUrl?: string) =>
  invoke<void>('update_board_image', { id, note: note ?? null, sourceUrl: sourceUrl ?? null });
export const moveBoardImage = (id: string, posX: number, posY: number, width: number) =>
  invoke<void>('move_board_image', { id, posX, posY, width });
export const deleteBoardImage = (id: string) =>
  invoke<void>('delete_board_image', { id });

// URLから画像を取得して data URL を得る（Rust側でダウンロード）
export const fetchImageAsDataUrl = (url: string) =>
  invoke<string>('fetch_image_as_data_url', { url });

// ─── 外部URL ──────────────────────────────────────
export const openUrl = (url: string) => open(url);
