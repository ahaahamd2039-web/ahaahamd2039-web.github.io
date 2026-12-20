use rusqlite::{Connection, Result};
use std::path::Path;
use uuid::Uuid;
use chrono::Local;

// 指定テーブルに列が無ければ追加する（既存DBのマイグレーション用）
fn add_column_if_missing(conn: &Connection, table: &str, column: &str, col_type: &str) -> Result<()> {
    let exists = conn
        .prepare(&format!("PRAGMA table_info({})", table))?
        .query_map([], |row| row.get::<_, String>(1))?
        .filter_map(|r| r.ok())
        .any(|name| name == column);
    if !exists {
        conn.execute_batch(&format!("ALTER TABLE {} ADD COLUMN {} {};", table, column, col_type))?;
    }
    Ok(())
}

pub fn initialize_db(db_path: &Path) -> Result<Connection> {
    let conn = Connection::open(db_path)?;
    conn.execute_batch("PRAGMA foreign_keys=ON;")?;
    conn.execute_batch("PRAGMA journal_mode=WAL;")?;

    conn.execute_batch("
        CREATE TABLE IF NOT EXISTS settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        -- お題カテゴリ（キャラ／背景／構図 など）
        CREATE TABLE IF NOT EXISTS prompt_categories (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            color      TEXT DEFAULT '#7c5cff',
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL
        );

        -- お題ワード（カテゴリに属する候補）
        CREATE TABLE IF NOT EXISTS prompt_items (
            id          TEXT PRIMARY KEY,
            category_id TEXT NOT NULL,
            text        TEXT NOT NULL,
            created_at  TEXT NOT NULL,
            FOREIGN KEY (category_id) REFERENCES prompt_categories(id) ON DELETE CASCADE
        );

        -- 参考資料ボード
        CREATE TABLE IF NOT EXISTS boards (
            id          TEXT PRIMARY KEY,
            title       TEXT NOT NULL,
            prompt_text TEXT,
            memo        TEXT,
            created_at  TEXT NOT NULL
        );

        -- ガチャ履歴（引いたお題の記録）
        CREATE TABLE IF NOT EXISTS draw_logs (
            id          TEXT PRIMARY KEY,
            prompt_text TEXT NOT NULL,
            memo        TEXT,
            board_id    TEXT,
            created_at  TEXT NOT NULL,
            FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE SET NULL
        );

        -- ボード上の画像
        CREATE TABLE IF NOT EXISTS board_images (
            id         TEXT PRIMARY KEY,
            board_id   TEXT NOT NULL,
            data       TEXT NOT NULL,
            note       TEXT,
            source_url TEXT,
            palette    TEXT,
            pos_x      REAL NOT NULL DEFAULT 0,
            pos_y      REAL NOT NULL DEFAULT 0,
            width      REAL NOT NULL DEFAULT 220,
            sort_order INTEGER NOT NULL DEFAULT 0,
            z_index    INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            FOREIGN KEY (board_id) REFERENCES boards(id) ON DELETE CASCADE
        );
    ")?;

    // マイグレーション：既存DBに z_index 列が無ければ追加
    add_column_if_missing(&conn, "board_images", "z_index", "INTEGER NOT NULL DEFAULT 0")?;

    conn.execute_batch("
        INSERT OR IGNORE INTO settings (key, value) VALUES ('theme', 'dark');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('seeded', 'false');
        INSERT OR IGNORE INTO settings (key, value) VALUES ('shortcut_sites', '[{\"title\":\"Pinterest\",\"url\":\"https://jp.pinterest.com/\"}]');
    ")?;

    seed_default_prompts(&conn)?;

    Ok(conn)
}

fn now() -> String {
    Local::now().format("%Y-%m-%dT%H:%M:%S").to_string()
}

// お題カテゴリと候補ワードのサンプルを投入する。
// 「同名カテゴリが未登録のものだけ」投入するため、既存DBには不足カテゴリを補充し、
// ユーザーが削除／編集した内容は上書きしない（勝手に復活させない）。
fn seed_default_prompts(conn: &Connection) -> Result<()> {
    // (カテゴリ名, 色, ワード群)
    let defaults: &[(&str, &str, &[&str])] = &[
        ("モチーフ", "#7c5cff", &[
            "女の子", "男の子", "猫耳キャラ", "天使", "悪魔", "魔法使い", "和風美人",
            "アイドル", "メイド", "獣人", "ロボット", "ドラゴン", "妖精", "吸血鬼",
            "巫女", "海賊", "騎士", "人魚", "魔女", "忍者", "王子様", "お姫様",
            "狐の化身", "竜人", "サイボーグ", "錬金術師", "剣士", "弓使い", "聖騎士",
            "死神", "幽霊", "ゴーレム", "スライム娘", "天狗", "鬼", "座敷童",
            "宇宙飛行士", "科学者", "占い師", "執事", "司書", "吟遊詩人", "花売り娘",
        ]),
        ("シチュエーション", "#ff7ac6", &[
            "お茶の時間", "雨宿り", "お祭り", "放課後", "星空を見上げる", "読書中",
            "料理をする", "お昼寝", "買い物", "旅先", "ライブ会場", "縁側でくつろぐ",
            "花火を見る", "海辺で遊ぶ", "電車に揺られる", "雪の中を歩く", "ピクニック",
            "傘をさす", "窓辺でぼんやり", "お散歩中", "カフェで一息", "贈り物を渡す",
            "図書館で調べもの", "屋上でお弁当", "キャンプの焚き火", "朝練の帰り道",
            "バスを待つ", "手紙を書く", "楽器を演奏する", "ゲームで遊ぶ", "写真を撮る",
            "お菓子作り", "ベランダで洗濯物", "病み上がりの休息", "忘れ物を取りに戻る",
            "夜更かしの作業", "プールサイド", "神社でお参り", "昼下がりの昼寝", "プレゼント選び",
            "絵を描く", "ベッドでごろごろ",
        ]),
        ("構図・アングル", "#4fc3f7", &[
            "ローアングル", "俯瞰", "クローズアップ", "全身", "バストアップ", "横顔",
            "振り返り", "日の丸構図", "三分割法", "見下ろし", "見上げ", "背中越し",
            "あおり", "フカン気味の寄り", "対角線構図", "額縁構図", "シンメトリー",
            "肩越し視点", "手前にモチーフ", "遠景と人物", "シルエット", "鏡越し",
            "魚眼レンズ風", "ダッチアングル", "望遠圧縮", "広角パース", "ピント手前",
            "ボケ背景", "寝そべり視点", "真上から", "真下から", "のぞき込み",
            "二人の間から", "ガラス越し", "手だけアップ", "足元フォーカス", "群像",
            "引きの一人", "画面端に寄せる", "顔の半分だけ", "逆さ構図", "水面越し",
        ]),
        ("ライティング", "#ffd166", &[
            "逆光", "朝の光", "夕焼け", "ネオン", "キャンドル", "木漏れ日",
            "月明かり", "スポットライト", "曇り空の柔らかい光", "窓からの光",
            "リムライト", "水面の反射光", "花火の光", "炎の明かり", "街灯",
            "朝靄の光", "強いコントラスト", "ランタン", "電飾のきらめき", "差し込む西日",
            "ホリゾントライト", "スクリーンの発光", "蛍の光", "雷の閃光", "虹色の光",
            "プロジェクターの投影", "水槽のゆらぎ", "影絵のような光", "トンネルの出口",
            "ステンドグラス越し", "ブラインドの縞", "焚き火の揺らめき", "雪原の反射",
            "夜景のボケ", "LEDの点滅", "松明の炎", "朝焼けの赤", "深海の薄明かり",
            "星明かりのみ", "スマホの画面光",
        ]),
        ("配色テーマ", "#06d6a0", &[
            "パステル", "モノトーン", "暖色系", "寒色系", "ビビッド", "くすみカラー",
            "補色コントラスト", "セピア", "ネオンカラー", "アースカラー",
            "淡いグラデーション", "白ベース+差し色", "青と金", "ピンクと水色", "紫と黄",
            "モノクロ+1色", "ダークトーン", "ハイキー", "レトロ配色", "トロピカルカラー",
            "黒と赤", "緑と白", "赤と白", "紺と橙", "ミントグリーン", "ラベンダー基調",
            "赤系グラデ", "青系グラデ", "金属的な銀", "シャンパンゴールド", "苔色と生成り",
            "夜明けのグラデ", "深海ブルー", "桜色トーン", "ビターチョコ色", "蛍光イエロー",
            "墨と朱", "藍染めトーン", "虹色", "枯れ葉カラー",
        ]),
        ("雰囲気・テーマ", "#ef476f", &[
            "ノスタルジック", "ファンタジー", "サイバーパンク", "ほのぼの", "幻想的",
            "レトロ", "ゴシック", "爽やか", "退廃的", "メルヘン",
            "幻想的な和風", "スチームパンク", "夢の中", "静謐", "青春",
            "神秘的", "ホラー", "ポップ", "大人っぽい", "きらびやか",
            "シュール", "ミステリアス", "エモい", "無機質", "温かみのある",
            "アンニュイ", "ドラマチック", "牧歌的", "近未来", "ダークファンタジー",
            "おとぎ話", "都会的", "田舎の風景", "宗教的荘厳さ", "廃墟美",
            "祝祭的", "無国籍風", "SF", "妖艶", "切なげ",
        ]),
        ("季節・時間", "#f78c6b", &[
            "春の桜", "初夏の新緑", "真夏の青空", "梅雨", "秋の紅葉", "真冬の雪景色",
            "早朝", "正午", "夕暮れ", "夜更け", "黄昏時", "夜明け前",
            "お正月", "七夕", "ハロウィン", "クリスマス", "花見", "夏祭り",
            "台風の日", "雪解けの頃",
            "朧月夜", "真夜中", "うだる暑さの午後", "霜の降りる朝", "新緑のゴールデンウィーク",
            "梅雨明け", "虫の鳴く夜", "落ち葉の季節", "こたつの季節", "こいのぼりの頃",
            "お月見", "紅葉狩り", "初雪の日", "節分", "バレンタイン", "ひな祭り",
            "入学式の春", "夏休み", "大晦日", "彼岸花の咲く頃",
        ]),
    ];

    for (order, (cat_name, color, words)) in defaults.iter().enumerate() {
        // 同名カテゴリが既にあればスキップ（補充のみ・上書きしない）
        let exists: bool = conn
            .query_row(
                "SELECT 1 FROM prompt_categories WHERE name=?1 LIMIT 1",
                rusqlite::params![cat_name],
                |_| Ok(true),
            )
            .unwrap_or(false);
        if exists {
            continue;
        }

        let cid = Uuid::new_v4().to_string();
        conn.execute(
            "INSERT INTO prompt_categories (id, name, color, sort_order, created_at) VALUES (?1,?2,?3,?4,?5)",
            rusqlite::params![cid, cat_name, color, order as i64, now()],
        )?;
        for w in words.iter() {
            conn.execute(
                "INSERT INTO prompt_items (id, category_id, text, created_at) VALUES (?1,?2,?3,?4)",
                rusqlite::params![Uuid::new_v4().to_string(), cid, w, now()],
            )?;
        }
    }

    conn.execute(
        "INSERT INTO settings (key, value) VALUES ('seeded','true') ON CONFLICT(key) DO UPDATE SET value='true'",
        [],
    )?;
    Ok(())
}
