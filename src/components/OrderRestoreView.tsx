"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { adminSupabase } from "@/lib/supabase/adminClient";
import {
  describe,
  FIELD_LABEL,
  formatTime,
  formatValue,
  HISTORY_TABLE,
  HistoryEntry,
  isResetEntry,
} from "@/lib/orderHistory";
import { formatMinguoSlash, formatOrderNumber, Order } from "@/types/order";
import StatusBadge from "@/components/StatusBadge";
import InfoTip from "@/components/InfoTip";

const ORDERS_TABLE = "JHDN_orders";
const ADMINS_TABLE = "JHDN_admins";

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface Props {
  initialDate: string;
  initialNumber: string;
}

// Admin page: look up one order, see every change to it, and put it back
// the way it was at any point. Sign-in is a Supabase Auth user listed in
// JHDN_admins; the everyday pages don't need (or see) this login.
export default function OrderRestoreView({ initialDate, initialNumber }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [adminName, setAdminName] = useState<string | null>(null);
  const [adminChecked, setAdminChecked] = useState(false);

  useEffect(() => {
    void adminSupabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data } = adminSupabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    void (async () => {
      const { data } = await adminSupabase
        .from(ADMINS_TABLE)
        .select("display_name")
        .eq("user_id", session.user.id)
        .maybeSingle();
      if (cancelled) return;
      setAdminName(data?.display_name ?? null);
      setAdminChecked(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [session]);

  async function handleLogout() {
    await adminSupabase.auth.signOut();
    setAdminName(null);
    setAdminChecked(false);
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL) {
    return (
      <Shell>
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          這個網址沒有設定 Supabase 連線（NEXT_PUBLIC_SUPABASE_URL），請到 Vercel 的環境變數設定。
        </p>
      </Shell>
    );
  }

  if (!authReady) {
    return <Shell><p className="text-neutral-400">載入中…</p></Shell>;
  }
  if (!session) {
    return <Shell><LoginForm /></Shell>;
  }
  if (!adminChecked) {
    return <Shell><p className="text-neutral-400">確認權限中…</p></Shell>;
  }
  if (!adminName) {
    return (
      <Shell>
        <div className="mx-auto max-w-md rounded-xl border border-neutral-200 bg-white p-6">
          <p className="mb-4">這個帳號（{session.user.email}）沒有管理員權限。</p>
          <button type="button" onClick={handleLogout} className="rounded-md border border-neutral-300 px-4 py-2 text-sm hover:bg-neutral-50">
            登出
          </button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell
      right={
        <div className="flex items-center gap-3 text-sm text-neutral-600">
          <span>管理員：{adminName}</span>
          <button type="button" onClick={handleLogout} className="rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 hover:bg-neutral-50">
            登出
          </button>
        </div>
      }
    >
      <RestorePanel adminName={adminName} initialDate={initialDate} initialNumber={initialNumber} />
    </Shell>
  );
}

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-neutral-50 px-4 py-8 text-neutral-900 sm:px-6">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold">訂單紀錄與復原</h1>
            <Link href="/daily" className="text-sm text-neutral-500 underline hover:text-neutral-800">
              回每日訂單管理
            </Link>
          </div>
          {right}
        </div>
        {children}
      </div>
    </main>
  );
}

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await adminSupabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (error) {
      setError(
        error.message === "Invalid login credentials"
          ? "登入失敗，請確認 Email 和密碼。"
          : `登入失敗：${error.message}`
      );
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto flex w-full max-w-sm flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-8">
      <div>
        <h2 className="text-xl font-bold">管理員登入</h2>
        <p className="mt-1 text-sm text-neutral-500">登入後才能看修改紀錄和復原訂單</p>
      </div>
      <label className="flex flex-col gap-1.5 text-sm text-neutral-700">
        Email
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm text-neutral-700">
        密碼
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className="input" />
      </label>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className="h-12 rounded-md bg-neutral-900 font-medium text-white hover:bg-neutral-700 disabled:opacity-50">
        {busy ? "登入中…" : "登入"}
      </button>
    </form>
  );
}

function priceText(o: Record<string, unknown>): string {
  for (const f of ["order_price", "cash_sale_price", "invoice_price"]) {
    if (o[f] !== null && o[f] !== undefined && o[f] !== "") {
      return `${FIELD_LABEL[f]} ${Number(o[f]).toLocaleString()}`;
    }
  }
  return "（空）";
}

function RestorePanel({
  adminName,
  initialDate,
  initialNumber,
}: {
  adminName: string;
  initialDate: string;
  initialNumber: string;
}) {
  const [dateInput, setDateInput] = useState(initialDate || localToday());
  const [numberInput, setNumberInput] = useState(initialNumber);
  const [query, setQuery] = useState<{ date: string; no: number } | null>(() => {
    const n = parseInt(initialNumber, 10);
    return initialDate && n > 0 ? { date: initialDate, no: n } : null;
  });
  const [order, setOrder] = useState<Order | null>(null);
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<HistoryEntry | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async (q: { date: string; no: number }) => {
    setLoading(true);
    setError(null);
    const [orderRes, historyRes] = await Promise.all([
      adminSupabase.from(ORDERS_TABLE).select("*").eq("order_date", q.date).eq("order_number", q.no).maybeSingle(),
      adminSupabase
        .from(HISTORY_TABLE)
        .select("*")
        .eq("order_date", q.date)
        .eq("order_number", q.no)
        .order("changed_at", { ascending: false })
        .order("id", { ascending: false }),
    ]);
    setLoading(false);
    if (orderRes.error || historyRes.error) {
      setError((orderRes.error ?? historyRes.error)!.message);
      return;
    }
    setOrder((orderRes.data as Order) ?? null);
    setEntries(historyRes.data as HistoryEntry[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (query) void load(query);
  }, [query, load]);

  function openOrder(date: string, no: number) {
    setDateInput(date);
    setNumberInput(String(no));
    setNotice(null);
    setError(null);
    setQuery({ date, no });
    window.history.replaceState(null, "", `/history?date=${date}&no=${no}`);
  }

  function handleShiftDate(days: number) {
    const next = shiftDate(dateInput || localToday(), days);
    setDateInput(next);
    if (query) openOrder(next, query.no);
  }

  function backToList() {
    setQuery(null);
    setEntries(null);
    setOrder(null);
    setNotice(null);
    setError(null);
    window.history.replaceState(null, "", "/history");
  }

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const n = parseInt(numberInput, 10);
    if (!dateInput || !(n > 0)) {
      setError("請輸入日期和單號");
      return;
    }
    setNotice(null);
    setQuery({ date: dateInput, no: n });
    window.history.replaceState(null, "", `/history?date=${dateInput}&no=${n}`);
  }

  async function handleRestore(entry: HistoryEntry) {
    const { error } = await adminSupabase.rpc("jhdn_restore_order_version", { p_history_id: entry.id });
    if (error) throw new Error(error.message);
    setConfirming(null);
    setNotice(`已復原成 ${formatTime(entry.changed_at)} 的樣子。`);
    if (query) await load(query);
  }

  const current = order as unknown as Record<string, unknown> | null;
  const latestId = entries?.[0]?.id;

  return (
    <>
      <form onSubmit={handleSearch} className="flex flex-wrap items-end gap-3 rounded-xl border border-neutral-200 bg-white p-5">
        <label className="flex flex-col gap-1.5 text-sm text-neutral-600">
          日期
          <span className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => handleShiftDate(-1)}
              aria-label="前一天"
              className="h-11 w-11 rounded-md border border-neutral-300 bg-white text-lg hover:bg-neutral-50"
            >
              ‹
            </button>
            <input type="date" value={dateInput} onChange={(e) => setDateInput(e.target.value)} className="input h-11" />
            <button
              type="button"
              onClick={() => handleShiftDate(1)}
              aria-label="後一天"
              className="h-11 w-11 rounded-md border border-neutral-300 bg-white text-lg hover:bg-neutral-50"
            >
              ›
            </button>
          </span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm text-neutral-600">
          單號
          <input type="text" inputMode="numeric" value={numberInput} onChange={(e) => setNumberInput(e.target.value)} placeholder="例如 5" className="input h-11 w-32" />
        </label>
        <button type="submit" className="h-11 rounded-md bg-neutral-900 px-6 font-medium text-white hover:bg-neutral-700">
          查詢
        </button>
      </form>

      {error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {notice && <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
      {loading && <p className="text-neutral-400">載入中…</p>}

      {!query && <RecentChanges date={dateInput || localToday()} adminName={adminName} onOpen={openOrder} />}

      {query && (
        <button
          type="button"
          onClick={backToList}
          className="self-start text-sm text-neutral-600 underline hover:text-neutral-900"
        >
          ← 看 {formatMinguoSlash(dateInput || localToday())} 被修改過的單
        </button>
      )}

      {query && entries && !loading && (
        <>
          <section className="flex flex-col gap-4 rounded-xl border border-neutral-200 bg-white p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">
                <span className="font-mono text-2xl">{formatOrderNumber(query.no)}</span>
                　{formatMinguoSlash(query.date)}　目前內容
              </h2>
              {order?.updated_by && (
                <span className="text-sm text-neutral-500">
                  最後修改：{order.updated_by}　{formatTime(order.updated_at)}
                </span>
              )}
            </div>
            {current ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Field label="狀態">{order?.status ? <StatusBadge status={order.status} /> : "（空）"}</Field>
                <Field label="司機">{formatValue("driver_name", current.driver_name)}</Field>
                <Field label="外縣市">{formatValue("out_of_county", current.out_of_county)}</Field>
                <Field label="價格">{priceText(current)}</Field>
                <Field label="回單日期">{formatValue("unreturned_date", current.unreturned_date)}</Field>
              </div>
            ) : (
              <p className="text-neutral-500">這個單號目前不存在（可能被刪除了）。</p>
            )}
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              修改紀錄
              <InfoTip label="修改紀錄說明">
                <span className="block">・最新的在最上面。</span>
                <span className="block">・按「復原成這個樣子」會把這張單改回那次修改完後的內容。</span>
                <span className="block">
                  ・復原後會多一筆「還原（{adminName}）」的紀錄，復原錯了也可以再復原回來。
                </span>
                <span className="block">・紀錄從 115/11/24 下午開始保存，之前的修改查不到。</span>
              </InfoTip>
            </h2>
            {entries.length === 0 ? (
              <p className="rounded-xl border border-neutral-200 bg-white p-5 text-neutral-500">
                這張單還沒有紀錄。
              </p>
            ) : (
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
                {entries.map((entry) => {
                  const reset = isResetEntry(entry);
                  const isCurrent = entry.id === latestId && entry.op !== "DELETE" && !!order;
                  return (
                    <li
                      key={entry.id}
                      className={`flex flex-wrap items-center gap-4 px-5 py-4 ${
                        entry.op === "DELETE" ? "bg-red-50" : reset ? "bg-orange-50" : ""
                      }`}
                    >
                      <div className="flex w-36 flex-col">
                        <span className="font-medium">{formatTime(entry.changed_at)}</span>
                        <span className="text-sm text-neutral-600">{entry.device ?? "未知"}</span>
                      </div>
                      <div className="min-w-0 flex-1 basis-72 leading-relaxed">
                        {reset && (
                          <span className="mb-1 inline-block rounded bg-orange-200 px-2 text-xs text-orange-900">
                            改回原始狀態
                          </span>
                        )}
                        {describe(entry).map((line, i) => (
                          <div key={i}>{line}</div>
                        ))}
                      </div>
                      {isCurrent ? (
                        <span className="rounded-full bg-neutral-100 px-3.5 py-1.5 text-sm text-neutral-600">目前的樣子</span>
                      ) : entry.op === "DELETE" ? null : (
                        <button
                          type="button"
                          onClick={() => setConfirming(entry)}
                          className="h-10 rounded-full border border-neutral-900 bg-white px-4 text-sm hover:bg-neutral-100"
                        >
                          復原成這個樣子
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}

      {confirming && (
        <ConfirmRestoreModal
          entry={confirming}
          current={current}
          adminName={adminName}
          onCancel={() => setConfirming(null)}
          onConfirm={() => handleRestore(confirming)}
        />
      )}
    </>
  );
}

// Orders changed on `date` (by when the change happened), latest first,
// one row per order. Skips the system's automatic creation of each day's
// blank orders, which would otherwise fill the list.
// One bulk change = rows written by the same statement: same device, same
// exact timestamp (Postgres stamps a whole statement with one now()).
const BATCH_MIN = 5;

interface Batch {
  key: string;
  changedAt: string;
  device: string;
  ids: number[];
  orderDates: string[];
  summary: string[];
}

function summarizeBatch(entries: HistoryEntry[]): string[] {
  const byField = new Map<string, Set<string>>();
  for (const e of entries) {
    for (const f of Object.keys(FIELD_LABEL)) {
      const before = e.old_row?.[f] ?? null;
      const after = e.new_row?.[f] ?? null;
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      if (!byField.has(f)) byField.set(f, new Set());
      byField.get(f)!.add(formatValue(f, after));
    }
  }
  return [...byField.entries()].map(([f, values]) => {
    const list = [...values];
    const shown = list.slice(0, 3).join("、") + (list.length > 3 ? " 等" : "");
    return `${FIELD_LABEL[f]} → ${shown}`;
  });
}

function findBatches(entries: HistoryEntry[]): Batch[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of entries) {
    if (e.op !== "UPDATE") continue;
    const key = `${e.device ?? ""}|${e.changed_at}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(e);
  }
  const batches: Batch[] = [];
  for (const [key, list] of groups) {
    if (list.length < BATCH_MIN) continue;
    batches.push({
      key,
      changedAt: list[0].changed_at,
      device: list[0].device ?? "未知",
      ids: list.map((e) => e.id),
      orderDates: [...new Set(list.map((e) => e.order_date))].sort(),
      summary: summarizeBatch(list),
    });
  }
  return batches.sort((a, b) => b.changedAt.localeCompare(a.changedAt));
}

const PAGE = 1000;

function RecentChanges({
  date,
  adminName,
  onOpen,
}: {
  date: string;
  adminName: string;
  onOpen: (date: string, no: number) => void;
}) {
  const [rows, setRows] = useState<HistoryEntry[] | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [restoring, setRestoring] = useState<Batch | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setRows(null);
      setError(null);
      const start = new Date(`${date}T00:00:00`).toISOString();
      const end = new Date(`${shiftDate(date, 1)}T00:00:00`).toISOString();
      // A busy day with bulk changes can pass 1000 rows: page through.
      const all: HistoryEntry[] = [];
      for (let from = 0; from < 20 * PAGE; from += PAGE) {
        const { data, error } = await adminSupabase
          .from(HISTORY_TABLE)
          .select("*")
          .gte("changed_at", start)
          .lt("changed_at", end)
          .neq("device", "系統")
          .order("changed_at", { ascending: false })
          .order("id", { ascending: false })
          .range(from, from + PAGE - 1);
        if (cancelled) return;
        if (error) {
          setError(error.message);
          return;
        }
        all.push(...(data as HistoryEntry[]));
        if (data.length < PAGE) break;
      }
      setBatches(findBatches(all));
      const seen = new Set<string>();
      const latest: HistoryEntry[] = [];
      for (const entry of all) {
        const key = `${entry.order_date}#${entry.order_number}`;
        if (seen.has(key)) continue;
        seen.add(key);
        latest.push(entry);
      }
      setRows(latest);
    })();
    return () => {
      cancelled = true;
    };
  }, [date, reloadKey]);

  return (
    <>
    {notice && <p className="rounded-md bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
    {batches.length > 0 && (
      <section className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          {formatMinguoSlash(date)} 的批次修改
          <span className="text-sm font-normal text-neutral-500">（{batches.length} 次）</span>
          <InfoTip label="批次修改說明">
            <span className="block">・同一台電腦一次改了 {BATCH_MIN} 張以上的單，就會列在這裡。</span>
            <span className="block">・「復原這批」只改回那次動到的欄位，而且只改還是那次設定值的單；之後有人手動改過的不會動。</span>
            <span className="block">・同一張單被連續批次改了好幾次，請從最上面（最新的）開始復原。</span>
            <span className="block">・復原也會留紀錄，萬一錯了可以再復原回來。</span>
          </InfoTip>
        </h2>
        <ul className="divide-y divide-orange-100 rounded-xl border border-orange-200 bg-orange-50">
          {batches.map((b) => (
            <li key={b.key} className="flex flex-wrap items-center gap-4 px-5 py-3">
              <span className="w-32 text-sm">
                <span className="block font-medium">{formatTime(b.changedAt).split(" ")[1]}</span>
                <span className="block text-neutral-600">{b.device}</span>
              </span>
              <span className="min-w-0 flex-1 basis-60 text-sm">
                <span className="block font-medium">
                  一次改了 {b.ids.length} 張（{b.orderDates.map(formatMinguoSlash).join("、")} 的單）
                </span>
                <span className="block text-neutral-700">{b.summary.join("　")}</span>
                {b.device.startsWith("還原") && (
                  <span className="block text-xs text-neutral-500">這是一次復原</span>
                )}
              </span>
              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setRestoring(b);
                }}
                className="h-10 rounded-full border border-neutral-900 bg-white px-4 text-sm hover:bg-neutral-100"
              >
                復原這批
              </button>
            </li>
          ))}
        </ul>
      </section>
    )}
    {restoring && (
      <BatchRestoreModal
        batch={restoring}
        adminName={adminName}
        onCancel={() => setRestoring(null)}
        onDone={(n) => {
          setRestoring(null);
          setNotice(`已整批復原 ${n} 張單。`);
          setReloadKey((k) => k + 1);
        }}
      />
    )}
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {formatMinguoSlash(date)} 被修改過的單
        {rows && <span className="text-sm font-normal text-neutral-500">（{rows.length} 張）</span>}
        <InfoTip label="清單說明">
          <span className="block">・列出這一天有人修改過的單，最近改的在最上面。</span>
          <span className="block">・每張單只列最後一次修改，點一下就能看完整紀錄和復原。</span>
          <span className="block">・用日期旁的 ‹ › 換天。系統每天自動建立空白單號不算在內。</span>
        </InfoTip>
      </h2>
      {error ? (
        <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      ) : rows === null ? (
        <p className="text-neutral-400">載入中…</p>
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-neutral-200 bg-white p-5 text-neutral-500">這天沒有修改紀錄。</p>
      ) : (
        <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200 bg-white">
          {rows.map((entry) => {
            const lines = describe(entry);
            const reset = isResetEntry(entry);
            return (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => onOpen(entry.order_date, entry.order_number)}
                  className={`flex w-full flex-wrap items-center gap-4 px-5 py-3 text-left hover:bg-neutral-50 ${
                    entry.op === "DELETE" ? "bg-red-50" : reset ? "bg-orange-50" : ""
                  }`}
                >
                  <span className="w-28">
                    <span className="block font-mono text-lg font-semibold">{formatOrderNumber(entry.order_number)}</span>
                    <span className="block text-xs text-neutral-500">{formatMinguoSlash(entry.order_date)} 的單</span>
                  </span>
                  <span className="w-32 text-sm">
                    <span className="block font-medium">{formatTime(entry.changed_at).split(" ")[1]}</span>
                    <span className="block text-neutral-600">{entry.device ?? "未知"}</span>
                  </span>
                  <span className="min-w-0 flex-1 basis-60 truncate text-sm text-neutral-700">
                    {reset ? "改回原始狀態" : lines[0]}
                    {!reset && lines.length > 1 && ` 等 ${lines.length} 項`}
                  </span>
                  <span className="text-neutral-400" aria-hidden="true">›</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
    </>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <span className="text-xs text-neutral-500">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function ConfirmRestoreModal({
  entry,
  current,
  adminName,
  onCancel,
  onConfirm,
}: {
  entry: HistoryEntry;
  current: Record<string, unknown> | null;
  adminName: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const target = entry.new_row ?? {};
  const rows = Object.keys(FIELD_LABEL)
    .map((f) => ({
      field: f,
      label: FIELD_LABEL[f],
      before: current ? formatValue(f, current[f]) : "（不存在）",
      after: formatValue(f, target[f]),
      changed: !current || JSON.stringify(current[f] ?? null) !== JSON.stringify(target[f] ?? null),
    }))
    .filter((r) => r.changed);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16" onClick={onCancel}>
      <div role="dialog" aria-modal="true" className="flex w-full max-w-xl flex-col gap-5 rounded-xl bg-white p-7 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="flex items-start gap-2 text-xl font-bold">
            <span>
              把單號 {formatOrderNumber(entry.order_number)} 復原成 {formatTime(entry.changed_at)} 的樣子？
            </span>
            <InfoTip label="復原說明" align="right">
              <span className="block">・表格只列出會變動的欄位。</span>
              <span className="block">
                ・復原會留下一筆「還原（{adminName}）」的紀錄，之後可以再復原回來。
              </span>
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            {formatMinguoSlash(entry.order_date)}　{entry.device ?? "未知"} 在這個時間改完後的內容
          </p>
        </div>
        {rows.length === 0 ? (
          <p className="rounded-md bg-neutral-50 px-4 py-3 text-neutral-600">內容跟現在一樣，不需要復原。</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-neutral-200">
            <table className="w-full border-collapse text-left">
              <thead className="bg-neutral-50 text-sm text-neutral-600">
                <tr>
                  <th className="px-4 py-2.5 font-medium">欄位</th>
                  <th className="px-4 py-2.5 font-medium">目前</th>
                  <th className="px-4 py-2.5 font-medium">復原後</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.field} className="border-t border-neutral-100 bg-orange-50">
                    <td className="px-4 py-2.5">{r.label}</td>
                    <td className="px-4 py-2.5">{r.before}</td>
                    <td className="px-4 py-2.5 font-semibold">{r.after}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} className="h-11 rounded-md border border-neutral-300 px-5 hover:bg-neutral-50">
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || rows.length === 0}
            className="h-11 rounded-md bg-neutral-900 px-5 font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            {busy ? "復原中…" : "確定復原"}
          </button>
        </div>
      </div>
    </div>
  );
}

interface BatchPreview {
  restored: number;
  skipped: number;
  changes: { field: string; from: string | null; to: string | null; count: number }[];
}

function BatchRestoreModal({
  batch,
  adminName,
  onCancel,
  onDone,
}: {
  batch: Batch;
  adminName: string;
  onCancel: () => void;
  onDone: (restored: number) => void;
}) {
  const [preview, setPreview] = useState<BatchPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const { data, error } = await adminSupabase.rpc("jhdn_restore_batch", {
        p_history_ids: batch.ids,
        p_dry_run: true,
      });
      if (cancelled) return;
      if (error) setError(error.message);
      else setPreview(data as BatchPreview);
    })();
    return () => {
      cancelled = true;
    };
  }, [batch]);

  async function handleConfirm() {
    setBusy(true);
    setError(null);
    const { data, error } = await adminSupabase.rpc("jhdn_restore_batch", {
      p_history_ids: batch.ids,
      p_dry_run: false,
    });
    if (error) {
      setError(error.message);
      setBusy(false);
      return;
    }
    onDone((data as BatchPreview).restored);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16" onClick={onCancel}>
      <div role="dialog" aria-modal="true" className="flex w-full max-w-xl flex-col gap-5 rounded-xl bg-white p-7 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="flex items-start gap-2 text-xl font-bold">
            <span>整批復原 {formatTime(batch.changedAt)} 這次修改？</span>
            <InfoTip label="整批復原說明" align="right">
              <span className="block">・只改回這次批次動到的欄位，其他欄位不動。</span>
              <span className="block">・之後有人手動改過的單會略過，保留手動的值。</span>
              <span className="block">・會留下「還原（{adminName}）」的紀錄，可以再復原回來。</span>
            </InfoTip>
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            {batch.device} 一次改了 {batch.ids.length} 張（{batch.orderDates.map(formatMinguoSlash).join("、")} 的單）
          </p>
        </div>

        {error && <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
        {!preview && !error && <p className="text-neutral-400">計算中…</p>}
        {preview && (
          <>
            {preview.restored === 0 ? (
              <p className="rounded-md bg-neutral-50 px-4 py-3 text-neutral-600">
                沒有需要改回的單（可能已經復原過，或之後都被手動改過了）。
              </p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-neutral-200">
                <table className="w-full border-collapse text-left">
                  <thead className="bg-neutral-50 text-sm text-neutral-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">欄位</th>
                      <th className="px-4 py-2.5 font-medium">現在</th>
                      <th className="px-4 py-2.5 font-medium">改回</th>
                      <th className="px-4 py-2.5 text-right font-medium">張數</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.changes.map((c, i) => (
                      <tr key={i} className="border-t border-neutral-100">
                        <td className="px-4 py-2.5">{FIELD_LABEL[c.field] ?? c.field}</td>
                        <td className="px-4 py-2.5">{formatValue(c.field, c.from)}</td>
                        <td className="px-4 py-2.5 font-semibold">{formatValue(c.field, c.to)}</td>
                        <td className="px-4 py-2.5 text-right">{c.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-sm text-neutral-700">
              會改回 <b>{preview.restored}</b> 張
              {preview.skipped > 0 && `，略過 ${preview.skipped} 張（之後有人手動改過或已經復原）`}。
            </p>
          </>
        )}

        <div className="flex justify-end gap-3">
          <button type="button" onClick={onCancel} className="h-11 rounded-md border border-neutral-300 px-5 hover:bg-neutral-50">
            取消
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={busy || !preview || preview.restored === 0}
            className="h-11 rounded-md bg-neutral-900 px-5 font-medium text-white hover:bg-neutral-700 disabled:opacity-50"
          >
            {busy ? "復原中…" : `確定復原 ${preview?.restored ?? ""} 張`}
          </button>
        </div>
      </div>
    </div>
  );
}
