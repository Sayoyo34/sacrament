export interface Wallet {
  id: string;
  name: string;       // "現金", "PayPay", "クレカ" など
  balance: number;    // 現在残高。isCredit が true の間はマイナス＝未精算の請求額として扱う
  isCredit: boolean;      // true = クレカなどの後払い口座
  billingDay: number;     // 引き落とし日 1-31, 0 = 未設定。isCredit のみ使う
  payFromWalletId: string; // 引き落とし元の口座。isCredit のみ使う。'' = 未設定
  closingDay: number;     // 締め日 1-31（31 = 月末）, 0 = 未設定。isCredit のみ使う
  payMonthOffset: number; // 締めた月から何か月後に引き落とされるか（1 = 翌月, 2 = 翌々月）。isCredit のみ使う
  icon: string;           // 絵文字。'' = 既定のアイコン（ウィッシュと同じく自分で選ぶ）
  color: string;          // #rrggbb。'' = テーマの薄茶
}

/** ジャンルの種類。支出と収入では分類の軸が違うので、別々の一覧として扱う */
export type GenreKind = 'expense' | 'income';

/** 家計簿の項目の分類。1項目に1つだけ付き、色を持つ。分析の円グラフはこの軸で集計する */
export interface Genre {
  id: string;
  name: string;
  color: string;      // #rrggbb
  icon: string;       // 絵文字
  kind: GenreKind;    // 支出の項目には expense、収入の項目には income のジャンルだけを付ける
}

/** 横断フィルタ用のラベル。1項目に複数付く（#推し活 #推しの名前 など） */
export interface Tag {
  id: string;
  name: string;
  color: string;
  /** 推しの名前のタグ。分析の「推し・イベント分析」で推しごとに集計する */
  oshi?: boolean;
  /** 絵文字。付けたときだけ持つ。推し・イベント分析やタグ管理の一覧で使う */
  icon?: string;
}

/**
 * ライブやゲーム内イベントなど、推し活の1回分のまとまり。
 * 1日で終わらないもの（ゲームのイベント期間など）もあるので期間で持つ。
 * 記録は日付ではなく LedgerEntry.eventId で紐付ける（チケット代は前の月に払うことがあるため）
 */
export interface OshiEvent {
  id: string;
  name: string;
  startDate: string;  // YYYY-MM-DD
  endDate: string;    // YYYY-MM-DD。1日だけなら startDate と同じ
  place: string;      // 会場。ゲーム内イベントなどは ''
  tagIds: string[];   // 推しのタグ
  memo: string;
}

export interface LedgerEntry {
  id: string;
  walletId: string;
  label: string;
  amount: number;     // 正=収入, 負=支出
  date: string;       // YYYY-MM-DD
  genreId: string;    // '' = 未設定
  tagIds: string[];
  memo: string;
  transfer: boolean;  // true = 口座間の振替（クレカの引き落としなど）。収支・ジャンル分析からは除く
  planId?: string;    // 定期支出から記録したときの元の PlanItem。その回が記録済みかの判定に使う
  eventId?: string;   // 入れたイベント（OshiEvent）。支出だけに付ける
}

/** 固定額の定期支出。クレジットカードは口座（Wallet）側の isCredit で扱う */
export type PlanCategory = 'subscription';

/** 'monthly' = 毎月払い, 'yearly' = 年一（ファンクラブの年会費など） */
export type PlanFrequency = 'monthly' | 'yearly';

/** 確定している定期の出費だけを置く。買うか未定のものは貯金目標（Goal）側で扱う */
export interface PlanItem {
  id: string;
  name: string;
  category: PlanCategory;
  estimatedCost: number;
  frequency: PlanFrequency;
  month: number;            // 支払い月 1-12, 0 = 未設定。frequency が yearly のときだけ使う
  dayOfMonth: number;       // 支払い日 1-31, 0 = 未設定
  walletId: string;         // 支払い元の口座, '' = 未設定
  genreId: string;
  tagIds: string[];
  memo: string;
  order: number;
}

/** 'once' = 一度きりのタスク, 'daily' = 毎日の繰り返しタスク */
export type TaskRepeat = 'once' | 'daily';

export interface Task {
  id: string;
  name: string;
  bonusAmount: number;      // 達成するたびに貯まる「つもり貯金」の額
  repeat: TaskRepeat;
  timerMinutes: number;     // 0 = タイマーなし。1以上なら達成に計測が必要
  completedDates: string[]; // YYYY-MM-DD の達成履歴。連続日数と分析の材料
  icon: string;             // 絵文字。'' = 既定のアイコン（ウィッシュと同じく自分で選ぶ。ジャンルとは別）
  color: string;            // #rrggbb。'' = テーマ色
  goalId: string;           // 貯めた分の行き先。'' = 指定なし
  order: number;
  /** 登録した日（YYYY-MM-DD）。全期間の達成率の分母に使う。これより前に作ったタスクには無い */
  createdAt?: string;
  /** 完了予定日（YYYY-MM-DD）。一度きりのタスクだけ。決めたときだけ持つ */
  dueDate?: string;
}

/** 貯金目標に実績を足した表示用の行。'' は行き先を決めていない分 */
export interface GoalRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  targetAmount: number;
  tagIds: string[];
  /** 達成予定日（YYYY-MM-DD）。'' = 未定 */
  dueDate: string;
  earned: number;
  withdrawn: number;
  kept: number;
}

/** 貯金目標の編集内容 */
export interface GoalDraft {
  id: string | null;
  name: string;
  icon: string;
  color: string;
  targetAmount: number;
  tagIds: string[];
  /** 達成予定日（YYYY-MM-DD）。'' = 未定 */
  dueDate: string;
}

/** つもり貯金の行き先。緊急用・一人暮らし初期費用など */
export interface Goal {
  id: string;
  name: string;
  icon: string;
  color: string;
  targetAmount: number;  // 0 = 上限なし
  order: number;
  /** タグ（#推しの名前 など）。付けたときだけ持つ。叶えたときの家計簿の記録にも同じタグを付ける */
  tagIds?: string[];
  /** 達成予定日（YYYY-MM-DD）。決めたときだけ持つ */
  dueDate?: string;
  /** 叶えた日（YYYY-MM-DD）。入っていれば「達成済み」で、一覧や計算には出さず履歴にだけ出す */
  fulfilledAt?: string;
  /** 達成時に家計簿に記録した支出額（記録時点の値） */
  spentAmount?: number;
  /** 達成時に取り崩したつもり貯金の額 */
  usedSavings?: number;
  /** 達成時に作った家計簿の記録。取り消しはできないので、訂正はこの記録を直す */
  entryId?: string;
}

/** 達成済みウィッシュの表示用の行 */
export interface FulfilledWish {
  id: string;
  name: string;
  icon: string;
  color: string;
  targetAmount: number;
  tagIds: string[];
  /** 達成予定日（YYYY-MM-DD）。'' = 決めていなかった */
  dueDate: string;
  fulfilledAt: string;
  /** 家計簿の記録が残っていればその今の額、消されていれば達成時の額 */
  spentAmount: number;
  usedSavings: number;
  entryId: string;
  /** 家計簿の記録がまだあるか */
  entryExists: boolean;
}

/**
 * つもり貯金の発生ログ。分析>貯金履歴の月別棒グラフはこれを集計する。
 * amount が負なら取り崩し。
 */
export interface SavingsEvent {
  id: string;
  date: string;       // YYYY-MM-DD
  amount: number;
  taskId: string;     // '' = 移行分・手動追加
  goalId: string;     // '' = 貯金先の指定なし
  label: string;
  /** 貯金先どうしの付け替え（達成で余った分を行き先なしへ移すなど）。貯めた額・取り崩した額の集計には入れない */
  transfer?: boolean;
}

export interface ActiveTimer {
  taskId: string;
  totalSeconds: number;
  remaining: number;  // seconds
}
