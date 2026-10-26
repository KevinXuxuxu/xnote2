use chrono::NaiveDate;
use serde::{Deserialize, Serialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow)]
pub struct DayNote {
    pub date: NaiveDate,
    pub note: String,
}

#[derive(Debug, Deserialize)]
pub struct UpsertDayNote {
    pub note: String,
}