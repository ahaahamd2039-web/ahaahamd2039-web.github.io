import React from 'react';
import { Tag } from 'lucide-react';
import type { Goods } from '../types';

interface Props {
  // 構成グッズ本体（グッズ一覧から引いたもの。見つからない場合は undefined）
  goods?: Goods;
  // グッズが見つからない場合に表示する名前
  fallbackName: string;
}

// セット構成グッズ1件分の表示（名前 + 種別ラベル + メモ）
const SetMemberInfo: React.FC<Props> = ({ goods, fallbackName }) => (
  <div className="min-w-0">
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-sm text-primary">{goods?.name ?? fallbackName}</span>
      {goods?.category_name && (
        <span className="text-xs px-2 py-0.5 rounded-full bg-bg text-accent border border-accent/30">
          <Tag size={9} className="inline mr-0.5" />{goods.category_name}
        </span>
      )}
    </div>
    {goods?.memo && (
      <p className="text-xs text-muted mt-0.5 whitespace-pre-line break-words">{goods.memo}</p>
    )}
  </div>
);

export default SetMemberInfo;
