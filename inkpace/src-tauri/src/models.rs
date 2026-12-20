use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Setting {
    pub key: String,
    pub value: String,
}

// ページ(枚)。steps はフロントの Record<PageStep, StepStatus> を
// そのままJSONとして保持する(Rust側では中身を解釈しない)。
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Page {
    pub id: String,
    pub title: String,
    pub steps: Value,
}

// プロジェクト。pace はフロントの PaceSettings を JSON として保持する。
#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct Project {
    pub id: String,
    #[serde(rename = "type")]
    pub project_type: String,
    pub title: String,
    pub deadline: String,
    pub phase: String,
    pub pace: Value,
    pub pages: Vec<Page>,
    #[serde(default)]
    pub memo: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct CalendarEvent {
    pub id: String,
    pub title: String,
    pub start: String,
    pub end: String,
}
