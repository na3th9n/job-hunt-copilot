"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  BASE_DAMAGE, DESK_ITEMS, ENEMIES, FLOORS, OUTREACH_DAILY_CAP, SUITS, ENERGY_PER_TURN, levelProgress, type CardKind,
} from "@jhc/core/game";
import { useHydrated } from "@/lib/use-hydrated";
import { setLeadStatus } from "../leads/actions";
import { setOutreachStatus } from "../outreach/actions";
import { buyItem, claimCard, endTurnAction, quitRun, refreshGame, savePrefs, startRun, toggleDesk, wearSuit } from "./actions";
import { PALETTE, cardIcon, deskSprite, enemySprite, floorTilesSprite, playerSprite, skylineSprite } from "./sprites";
import { setSoundEnabled, sfx } from "./sounds";
import type { ApplyRow, Deck, FollowRow, GameStateDto, OutreachRowDto, PlayResult, ProfileDto, RunDto } from "./types";
import "./play.css";

const INK = PALETTE.ink;
type Tab = "b" | "m" | "o";
const KIND_META: Record<CardKind, { name: string; col: string; btn: string; title: string; hint: string }> = {
  apply: { name: "Apply", col: PALETTE.blue, btn: "I applied", title: "LEADS.EXE", hint: "x lead score" },
  outreach: { name: "Outreach", col: PALETTE.orange, btn: "I sent it", title: "CONTACTS.EXE", hint: "Warms up Apply" },
  followup: { name: "Follow-up", col: PALETTE.green, btn: "I followed up", title: "FOLLOW-UPS.EXE", hint: "x days quiet" },
};
/** Keeps a list of table cells as plain nodes (RowPair adds the keys). */
const cs = (...n: ReactNode[]) => n;
const FLOOR_NAMES = ENEMIES.map((e) => e.name);

function Px({ x, y, w, h, className = "", style, id, children, html }: { x?: number; y?: number; w?: number; h?: number; className?: string; style?: CSSProperties; id?: string; children?: ReactNode; html?: string }) {
  const st: CSSProperties = { left: x, top: y, width: w, height: h, ...style };
  if (html !== undefined) return <div id={id} className={`ot-px ${className}`} style={st} dangerouslySetInnerHTML={{ __html: html }} />;
  return <div id={id} className={`ot-px ${className}`} style={st}>{children}</div>;
}

type Num = { id: number; text: string; x: number; y: number; color: string };
type Conf = { id: number; x: number; color: string; dx: number; dy: number };
let uid = 0;

export function PlayView({ initial }: { initial: GameStateDto }) {
  const hydrated = useHydrated();
  const [profile, setProfile] = useState<ProfileDto>(initial.profile);
  const [run, setRun] = useState<RunDto | null>(initial.run);
  const [deck, setDeck] = useState<Deck>(initial.deck);
  const [outreachToday, setOutreachToday] = useState(initial.outreachToday);
  const [tab, setTab] = useState<Tab>("b");
  const [pop, setPop] = useState<CardKind | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState("Pick a card. Do the real thing, then mark it done.");
  const [done, setDone] = useState<Record<string, true>>({});
  const [rowMsg, setRowMsg] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [nums, setNums] = useState<Num[]>([]);
  const [confs, setConfs] = useState<Conf[]>([]);
  const [stamp, setStamp] = useState<{ text: string; kind: "clear" | "won" | "out" } | null>(null);
  const [summary, setSummary] = useState<{ coins: number; xp: number } | null>(null);
  const [dying, setDying] = useState<number | null>(null);
  const [mapSel, setMapSel] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [scale, setScale] = useState(1);

  const vpRef = useRef<HTMLDivElement>(null);
  const shakerRef = useRef<HTMLDivElement>(null);
  const meRef = useRef<HTMLDivElement>(null);
  const enRef = useRef<HTMLDivElement>(null);
  const cmbRef = useRef<HTMLSpanElement>(null);

  const calm = profile.calmMode;
  useEffect(() => setSoundEnabled(profile.soundOn && !profile.calmMode), [profile.soundOn, profile.calmMode]);

  useEffect(() => {
    const el = vpRef.current;
    if (!el) return;
    const fit = () => setScale((el.clientWidth - 8) / 480);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const flash = useCallback((el: HTMLElement | null, cls: string, ms: number) => {
    if (!el || calm) return;
    el.classList.add(cls);
    setTimeout(() => el.classList.remove(cls), ms);
  }, [calm]);
  const say = useCallback((m: string) => {
    setToast(m);
    setTimeout(() => setToast((t) => (t === m ? null : t)), 1800);
  }, []);
  const later = (ms: number, fn: () => void) => setTimeout(fn, ms);
  function pushNum(text: string, x: number, y: number, color: string) {
    const n = { id: ++uid, text, x, y, color };
    setNums((a) => [...a, n]);
    later(900, () => setNums((a) => a.filter((q) => q.id !== n.id)));
  }
  function burst(x: number, y: number) {
    if (calm) return;
    const cs = Array.from({ length: 12 }, (_, k) => ({ id: ++uid, x: x + k * 3, color: [PALETTE.gold, PALETTE.red, PALETTE.blue, PALETTE.green, "#fff"][k % 5]!, dx: -50 + Math.random() * 100, dy: -60 + Math.random() * 90 }));
    setConfs((a) => [...a, ...cs.map((c) => ({ ...c, y }))] as Conf[]);
    later(750, () => setConfs((a) => a.filter((c) => !cs.some((d) => d.id === c.id))));
  }

  // ---------- playing a card ----------
  const energy = run?.energy ?? 0;
  const capReached = outreachToday >= OUTREACH_DAILY_CAP;

  async function playRow(kind: CardKind, id: string, quietDays = 0) {
    try {
      await playRowInner(kind, id, quietDays);
    } catch {
      setLog("Something went wrong talking to the server. Check the Classic view, then refresh.");
      setPop(null);
      setBusy(false);
    }
  }
  async function playRowInner(kind: CardKind, id: string, quietDays: number) {
    if (busy || !run) return;
    setBusy(true);
    setRowMsg(null);
    sfx("click");
    // 1. The real action, exactly as the normal pages do it.
    const today = new Date().toLocaleDateString("en-CA");
    const real = kind === "apply" ? await setLeadStatus(id, "applied") : await setOutreachStatus(id, "sent", today);
    if (real.error) {
      setRowMsg(real.error);
      setBusy(false);
      return;
    }
    setDone((d) => ({ ...d, [`${kind}:${id}`]: true }));
    // 2. The game scores it (the server re-checks the real record and pays once).
    const res = await claimCard({ kind, refId: id, quietDays });
    if ("error" in res) {
      setLog(`Saved in your tracker, but the game couldn't score it: ${res.error}`);
      setPop(null);
      setBusy(false);
      return;
    }
    if ("already" in res) {
      setLog("Saved. That one already scored before, so no damage this time.");
      setPop(null);
      setBusy(false);
      return;
    }
    if ("capped" in res) {
      setLog(`Saved. Today's Outreach cap (${OUTREACH_DAILY_CAP}) is reached, so it didn't score.`);
      setOutreachToday(OUTREACH_DAILY_CAP);
      setPop(null);
      setBusy(false);
      return;
    }
    setPop(null);
    animateHit(res.result, res.run, res.profile);
    setOutreachToday(res.outreachToday);
  }

  function animateHit(r: PlayResult, next: RunDto, nextProfile: ProfileDto) {
    const prevFloor = run!.floor;
    const big = r.damage >= 14 || r.crit;
    sfx("hit");
    if (r.crit) sfx("crit");
    const me = meRef.current;
    if (me && !calm) {
      me.style.transform = "translateX(60px)";
      later(180, () => { me.style.transform = ""; });
    }
    later(170, () => {
      flash(enRef.current, "ot-flash", 130);
      flash(big ? shakerRef.current : enRef.current, "ot-shake", big ? 260 : 200);
      pushNum(`${r.crit ? "CRIT " : ""}${r.damage}`, 370, 92, r.crit || r.referral ? PALETTE.gold : { apply: "#8fc0ff", outreach: "#FFB27A", followup: "#8fe3a6" }[r.kind]);
      burst(376, 120);
      flash(cmbRef.current, "ot-pulse", 250);
      sfx("coin");
      if (r.leveledUp) later(300, () => sfx("lvl"));
      setProfile(nextProfile);
      if (r.floorCleared) setDying(prevFloor);
      setRun(r.floorCleared ? { ...next, enemyHp: 0, floor: prevFloor, state: "active" } : next);
    });
    const text = `${KIND_META[r.kind].name}: ${r.damage} damage${r.notes.length ? ` (${r.notes.join(", ")})` : ""}.`;
    setLog(r.leveledUp ? `${text} LEVEL UP!` : text);
    if (r.floorCleared) {
      later(700, () => {
        sfx("clear");
        const last = r.runWon;
        setStamp({ text: last ? "YOU'RE HIRED" : ENEMIES[prevFloor]!.stamp, kind: last ? "won" : "clear" });
        if (last) {
          setSummary({ coins: next.coinsEarned, xp: next.xpEarned });
          later(300, () => sfx("lvl"));
          burst(200, 120); burst(300, 100);
        }
      });
      if (!r.runWon) {
        later(2400, () => {
          setStamp(null);
          setDying(null);
          setRun(next);
          setBusy(false);
          setLog(`The elevator dings. Floor ${next.floor + 1}: ${FLOOR_NAMES[next.floor]}.`);
        });
      } else {
        later(2600, () => {
          setStamp(null);
          setDying(null);
          setRun(next);
          setBusy(false);
        });
      }
    } else {
      later(700, () => { setRun(next); setBusy(false); });
    }
  }

  async function clockOut() {
    try {
      await clockOutInner();
    } catch {
      setLog("Something went wrong talking to the server. Try again.");
      setBusy(false);
    }
  }
  async function clockOutInner() {
    if (busy || !run) return;
    setBusy(true);
    setPop(null);
    const e = ENEMIES[run.floor]!;
    setLog(`${e.name} uses a long meeting...`);
    flash(enRef.current, "ot-lunge", 520);
    const res = await endTurnAction();
    if ("error" in res) {
      setLog(res.error);
      setBusy(false);
      return;
    }
    later(420, () => {
      sfx("ouch");
      flash(meRef.current, "ot-flash", 160);
      flash(shakerRef.current, "ot-shake", 260);
      pushNum(`-${res.moraleLost}`, 110, 92, PALETTE.red);
      setRun(res.run);
      setProfile(res.profile);
      if (res.clockedOut) {
        setStamp({ text: "CLOCKED OUT EARLY", kind: "out" });
        setSummary({ coins: res.run.coinsEarned, xp: res.run.xpEarned });
        later(2200, () => setStamp(null));
      } else setLog(`Morale -${res.moraleLost}. Energy refilled.`);
      setBusy(false);
    });
  }

  async function newRun() {
    setBusy(true);
    const res = await startRun().catch(() => ({ error: "Couldn't reach the server." }));
    if ("error" in res) setLog(res.error);
    else {
      setRun(res.run);
      setStamp(null); setSummary(null); setDying(null);
      setLog("New run. Pick a card.");
      sfx("click");
    }
    setBusy(false);
  }

  async function refresh() {
    const g = await refreshGame();
    setProfile(g.profile);
    setRun(g.run);
    setDeck(g.deck);
    setOutreachToday(g.outreachToday);
  }

  async function quit() {
    if (busy || !run || run.state !== "active") return;
    if (!window.confirm("Quit this run? Your coins and XP so far are kept.")) return;
    const r = await quitRun();
    if ("error" in r) return setLog(r.error);
    setRun(null);
    setPop(null);
    setLog("Run ended. Start a new one any time.");
  }

  async function prefs(p: { calmMode?: boolean; soundOn?: boolean }) {
    setProfile((x) => ({ ...x, ...p }));
    const r = await savePrefs(p);
    if ("profile" in r) setProfile(r.profile);
  }

  // ---------- derived ----------
  const shownFloor = run ? run.floor : 0;
  const enemy = ENEMIES[Math.min(shownFloor, FLOORS - 1)]!;
  const hpPct = run ? Math.max(0, (dying !== null ? 0 : run.enemyHp) / enemy.hp) * 100 : 100;
  const ended = !run || run.state !== "active";
  const finalScreen = !stamp && summary && run && (run.state === "won" || run.state === "clocked_out");
  const showStart = !run || (run.state !== "active" && !stamp && !summary);
  const warmKeys = run?.warm ?? [];

  return (
    <div className={`ot${calm ? " calm" : ""}`} data-testid="play" data-busy={busy ? "1" : "0"} data-hydrated={hydrated ? "" : undefined} data-floor={run ? run.floor + 1 : 0} data-state={run?.state ?? "none"}>
      <div className="ot-bar">
        <h1 style={{ color: "inherit" }}>Play</h1>
        {(["b", "m", "o"] as Tab[]).map((t) => (
          <button key={t} className={`ot-btn${tab === t ? " on" : ""}`} data-testid={`tab-${t}`} onClick={() => { setTab(t); setPop(null); sfx("click"); if (t === "m") setMapSel(null); }}>
            {{ b: "Battle", m: "Tower map", o: "Your office" }[t]}
          </button>
        ))}
        <span className="ot-spacer" />
        {run?.state === "active" && <button className="ot-btn" data-testid="quit-run" onClick={quit}>Quit run</button>}
        <button className="ot-btn" data-testid="sound-toggle" aria-pressed={profile.soundOn} onClick={() => prefs({ soundOn: !profile.soundOn })}>Sound {profile.soundOn ? "on" : "off"}</button>
        <button className={`ot-btn${calm ? " on" : ""}`} data-testid="calm-toggle" aria-pressed={calm} onClick={() => prefs({ calmMode: !calm })} title="No shake, flash or confetti, and no sound">Calm mode {calm ? "on" : "off"}</button>
        <Link className="ot-btn" href="/today" data-testid="classic-view">Classic view</Link>
      </div>

      <div className="ot-vp" ref={vpRef} style={{ height: 270 * scale + 8 }}>
        <div className="ot-stage" style={{ transform: `scale(${scale})` }}>
          <div className="ot-shaker" ref={shakerRef}>
            {tab === "b" && (
              <Battle {...{ run, profile, enemy, hpPct, dying, calm, warmKeys, energy, busy, ended, capReached, outreachToday, log, nums, confs, meRef, enRef, cmbRef }}
                onCard={(k) => { if (busy || ended) return; if (energy < 1) { setLog("Out of energy. Clock out of turn to refill."); sfx("bonk"); return; } sfx("click"); setRowMsg(null); setOpen(null); setPop(k); }}
                onClock={clockOut} />
            )}
            {tab === "m" && <TowerMap run={run} profile={profile} sel={mapSel ?? (run ? run.floor : 0)} onSel={(f) => { sfx("click"); setMapSel(f); }} />}
            {tab === "o" && <Office profile={profile} onMsg={say} onProfile={setProfile} />}
          </div>
          {toast && <Px x={140} y={150} w={200} className="ot-bev ot-toast">{toast}</Px>}
          {stamp && (
            <div className={`ot-px ot-stamp${stamp.kind === "won" ? " win" : ""}`} data-testid="stamp"><span className="s">{stamp.text}</span></div>
          )}
          {finalScreen && !stamp && tab === "b" && (
            <div className={`ot-px ot-stamp${run!.state === "won" ? " win" : ""}`} data-testid="final">
              <span className="s">{run!.state === "won" ? "YOU'RE HIRED" : "CLOCKED OUT EARLY"}</span>
              <div style={{ fontSize: 11 }}>This run: +{run!.state === "won" ? summary!.coins : Math.floor(summary!.coins * 0.9)} coins, +{summary!.xp} XP{run!.state === "clocked_out" ? " (you kept 90% of the coins)" : ""}</div>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="ot-go big" data-testid="climb-again" onClick={newRun}>Climb again</button>
                <Link className="ot-go big" href="/today" style={{ textDecoration: "none" }}>Classic view</Link>
              </div>
            </div>
          )}
          {showStart && tab === "b" && !busy && !stamp && !finalScreen && (
            <div className="ot-px ot-stamp" data-testid="start">
              <span className="s" style={{ color: INK, borderColor: INK, fontSize: 22, transform: "none" }}>OFFICE TOWER</span>
              <div style={{ fontSize: 10, maxWidth: 320 }}>Climb 5 floors from HR to the CEO. Play a card, do the real thing in your tracker, tap the button, and it turns into damage. The game never sends or applies anything.</div>
              <button className="ot-go big" data-testid="start-run" onClick={newRun}>Start a run</button>
            </div>
          )}
        </div>

        {pop && run && (
          <Popup kind={pop} deck={deck} run={run} done={done} open={open} setOpen={setOpen} busy={busy} msg={rowMsg}
            capReached={capReached} outreachToday={outreachToday} energy={energy}
            onClose={() => setPop(null)} onPlay={playRow} />
        )}
      </div>
      <p className="ot-note">The game never sends or applies anything. Marking a card done changes your real record, exactly as the normal pages do. <button className="underline" onClick={refresh}>Refresh</button></p>
    </div>
  );
}

// ---------- Battle screen ----------

function Battle({ meRef, enRef, cmbRef, ...p }: {
  run: RunDto | null; profile: ProfileDto; enemy: (typeof ENEMIES)[number]; hpPct: number; dying: number | null; calm: boolean; warmKeys: string[];
  energy: number; busy: boolean; ended: boolean; capReached: boolean; outreachToday: number; log: string; nums: Num[]; confs: Conf[];
  meRef: React.RefObject<HTMLDivElement | null>; enRef: React.RefObject<HTMLDivElement | null>; cmbRef: React.RefObject<HTMLSpanElement | null>;
  onCard: (k: CardKind) => void; onClock: () => void;
}) {
  const { run, profile, enemy, hpPct } = p;
  const floor = run?.floor ?? 0;
  const morale = run?.morale ?? 100;
  const skyline = useMemo(() => skylineSprite(), []);
  const tiles = useMemo(() => floorTilesSprite(), []);
  const chips: ReactNode[] = [];
  (["apply", "outreach", "followup"] as CardKind[]).forEach((k) => {
    const m = enemy.traits[k];
    if (m !== 1) chips.push(<span key={k} className="ot-chip" style={{ background: m > 1 ? "#2B9150" : "#A32D2D" }}>{KIND_META[k].name.toUpperCase()} x{m}</span>);
  });
  if (enemy.shield) chips.push(<span key="sh" className="ot-chip" style={{ background: PALETTE.purple }}>SHIELD</span>);
  if (!chips.length) chips.push(<span key="n" className="ot-chip" style={{ background: PALETTE.grey }}>NO TRAITS</span>);
  return (
    <div className="ot-scr" data-testid="battle">
      <Px x={0} y={20} html={skyline} />
      {[0, 120, 240, 360, 476].map((x) => <Px key={x} x={x} y={20} w={4} h={132} className="ot-bev" style={{ background: "#3a3a66", borderWidth: "0 1px" }} />)}
      <Px x={0} y={20} w={480} h={5} style={{ background: "#3a3a66" }} />
      <Px x={0} y={148} w={480} h={6} style={{ background: "#8a7a50", borderTop: `2px solid ${INK}` }} />
      <Px x={0} y={154} html={tiles} />
      <Px x={0} y={200} w={480} h={70} style={{ background: INK, borderTop: "3px solid #fff4d6" }} />
      <Px x={5} y={28} w={24} style={{ display: "flex", flexDirection: "column-reverse", gap: 2 }}>
        {Array.from({ length: FLOORS }, (_, i) => (
          <div key={i} style={{ height: 12, border: `2px solid ${INK}`, background: i < floor ? PALETTE.green : i === floor ? PALETTE.gold : PALETTE.grey, fontSize: 7, display: "flex", alignItems: "center", justifyContent: "center", color: INK }}>{i + 1}</div>
        ))}
      </Px>
      <Px x={30} y={162} html={deskSprite(profile.desk, 3)} />
      <div ref={meRef} className={`ot-px${p.calm ? "" : " ot-bobbing"}`} style={{ left: 92, top: 96, transition: "transform .18s steps(3)" }} dangerouslySetInnerHTML={{ __html: playerSprite(profile.suit, 4) }} />
      <div ref={enRef} data-testid="enemy" className={`ot-px${p.dying !== null ? " ot-dying" : p.calm ? "" : " ot-bobbing"}`} style={{ left: 344, top: 84 }} dangerouslySetInnerHTML={{ __html: enemySprite(enemy.key, 5) }} />
      <Px x={98} y={186} w={68} h={6} style={{ background: "rgba(0,0,0,.28)" }} />
      <Px x={352} y={186} w={84} h={6} style={{ background: "rgba(0,0,0,.28)" }} />
      <Px x={84} y={62} w={100}>
        <div className="ot-lab" style={{ marginBottom: 2 }}>MORALE <span data-testid="morale">{morale}</span>/100</div>
        <div className="ot-bar9 ot-bev"><u style={{ width: `${morale}%` }} /><i style={{ width: `${morale}%`, background: PALETTE.teal }} /></div>
      </Px>
      <Px x={338} y={36} w={122}>
        <div className="ot-lab" data-testid="enemy-name" style={{ marginBottom: 2 }}>FLOOR {floor + 1}: {enemy.name.toUpperCase()}</div>
        <div className="ot-bar9 ot-bev"><u style={{ width: `${hpPct}%` }} /><i data-testid="enemy-hp" data-hp={run && p.dying === null ? run.enemyHp : 0} style={{ width: `${hpPct}%`, background: PALETTE.red }} /></div>
        <div style={{ marginTop: 3 }}>{chips}</div>
      </Px>
      <Px x={196} y={66} w={132} className="ot-bev ot-lab" style={{ whiteSpace: "normal", lineHeight: 1.2, textAlign: "center", zIndex: 2 }}>Next: {enemy.intent}</Px>
      <Px x={40} y={27} w={290} className="ot-bev ot-lab" style={{ textAlign: "center", zIndex: 3, background: "#fff9e3", whiteSpace: "normal" }}><span data-testid="log">{p.log}</span></Px>
      <div className="ot-px ot-hud">
        <span>FLOOR <b>{floor + 1}/{FLOORS}</b></span>
        <span>LV <b data-testid="level">{profile.level}</b> <span className="ot-bar9" style={{ display: "inline-block", width: 40, height: 7, verticalAlign: "middle", borderWidth: 1 }}><i style={{ background: PALETTE.purple, width: `${levelProgress(profile.xp)}%` }} /></span></span>
        <span>ENERGY {Array.from({ length: ENERGY_PER_TURN }, (_, i) => <span key={i} className={`ot-pip${i < p.energy ? "" : " off"}`} />)}</span>
        <span ref={cmbRef} style={{ display: "inline-block" }}>COMBO <b data-testid="combo">x{run?.combo ?? 1}</b></span>
        <span style={{ marginLeft: "auto" }}>OUTREACH <b>{p.outreachToday}/{OUTREACH_DAILY_CAP}</b></span>
        <span>COINS <b data-testid="coins">{profile.coins}</b></span>
      </div>
      <Px x={362} y={206} w={112} h={60} className="ot-bev" style={{ background: "#26264f", color: PALETTE.cream, padding: "3px 5px", fontSize: 8, lineHeight: 1.3 }}>
        <b style={{ color: PALETTE.gold }}>WARMED COMPANIES</b><br />
        {p.warmKeys.length ? <>{p.warmKeys.map((c) => <span key={c} className="ot-chip" style={{ background: PALETTE.orange, color: INK }} data-testid="warm-chip">{c}</span>)}<br /><span style={{ color: "#9a9ac4" }}>Apply there for x1.5 Referral</span></> : <span style={{ color: "#9a9ac4" }}>Reach out to a company, then Apply there for a x1.5 Referral bonus.</span>}
      </Px>
      {(["apply", "outreach", "followup"] as CardKind[]).map((k, i) => (
        <button key={k} className={`ot-card ot-bev${p.energy < 1 || p.ended ? " dim" : ""}`} data-testid={`card-${k}`} style={{ left: 14 + i * 92 }} onClick={() => p.onCard(k)}>
          <div className="band" style={{ background: KIND_META[k].col }}><span>{KIND_META[k].name}</span><span className="ot-cost" /></div>
          <div className="body"><span dangerouslySetInnerHTML={{ __html: cardIcon(k) }} /><div style={{ marginTop: 2 }}><b>{BASE_DAMAGE[k]} dmg</b><br />{KIND_META[k].hint}</div></div>
        </button>
      ))}
      <button className="ot-endb ot-bev" data-testid="clock-out" onClick={p.onClock}>CLOCK OUT<br />of turn</button>
      {p.nums.map((n) => <div key={n.id} className="ot-num" data-testid="num" style={{ left: n.x, top: n.y, color: n.color }}>{n.text}</div>)}
      {p.confs.map((c) => <div key={c.id} className="ot-conf" style={{ left: c.x, top: (c as Conf & { y: number }).y, background: c.color, ["--dx" as string]: `${c.dx}px`, ["--dy" as string]: `${c.dy}px` }} />)}
    </div>
  );
}

// ---------- Tower map ----------

function TowerMap({ run, profile, sel, onSel }: { run: RunDto | null; profile: ProfileDto; sel: number; onSel: (f: number) => void }) {
  const cur = run?.state === "active" ? run.floor : -1;
  const e = ENEMIES[sel]!;
  const stars = Array.from({ length: 40 }, (_, i) => <Px key={i} x={(i * 97) % 480} y={(i * 53) % 200} w={2} h={2} style={{ background: PALETTE.cream, opacity: 0.7 }} />);
  return (
    <div className="ot-scr" data-testid="map">
      <Px x={0} y={0} w={480} h={270} style={{ background: "#1a1a4a" }} />
      <Px x={0} y={90} w={480} h={180} style={{ background: "#2c2c6e" }} />
      <Px x={0} y={170} w={480} h={100} style={{ background: "#3b3a80" }} />
      {stars}
      <Px x={168} y={10} w={5} h={28} style={{ background: "#3a3a66" }} />
      <Px x={168} y={8} w={5} h={5} className="ot-blink" style={{ background: PALETTE.red }} />
      <Px x={200} y={36} w={160} h={14} className="ot-bev" style={{ background: "#4a4a80", color: PALETTE.cream, textAlign: "center", fontSize: 8, lineHeight: "11px" }}>ROOFTOP: later floors</Px>
      {Array.from({ length: FLOORS }, (_, k) => FLOORS - 1 - k).map((f) => {
        const top = 52 + (FLOORS - 1 - f) * 38;
        const cleared = cur >= 0 ? f < cur : false;
        const here = f === cur;
        return (
          <div key={f}>
            <Px x={200} y={top} w={160} h={36} className="ot-bev" style={{ background: cleared ? "#d8c690" : here ? "#e8d9b0" : "#4a4a6a", borderColor: sel === f ? PALETTE.gold : INK, borderWidth: sel === f ? 3 : 2, cursor: "pointer" }}>
              <button data-testid={`floor-${f + 1}`} aria-label={`Floor ${f + 1}: ${ENEMIES[f]!.name}`} onClick={() => onSel(f)} style={{ position: "absolute", inset: 0, background: "none", border: 0, cursor: "pointer" }} />
              {[0, 1, 2, 3, 4].map((w) => <div key={w} className="ot-px" style={{ left: 8 + w * 28, top: 8, width: 20, height: 16, background: cleared ? PALETTE.gold : here ? PALETTE.cream : "#2a2a4a", border: `2px solid ${INK}`, pointerEvents: "none" }} />)}
            </Px>
            <Px x={104} y={top + 10} w={92} className="ot-lab" style={{ textAlign: "right", background: here ? PALETTE.gold : PALETTE.cream }}>{f + 1}. {ENEMIES[f]!.name}{cleared ? " (done)" : ""}</Px>
          </div>
        );
      })}
      <Px x={200} y={244} w={160} h={10} style={{ background: "#14143a" }} />
      <Px x={204} y={246} className="ot-lab">LOBBY: start here</Px>
      {cur >= 0 && <Px x={326} y={52 + (FLOORS - 1 - cur) * 38 - 8} className={"ot-bobbing"} html={playerSprite(profile.suit, 1.5)} />}
      <Px x={368} y={30} w={106} h={224} className="ot-bev" style={{ background: PALETTE.cream, padding: 6, fontSize: 8, lineHeight: 1.35 }}>
        <div style={{ textAlign: "center" }} dangerouslySetInnerHTML={{ __html: enemySprite(e.key, 3.2) }} />
        <b style={{ fontSize: 10 }}>{sel + 1}. {e.name}</b><br />HP {e.hp}<br />
        <span style={{ color: "#2B7A4B" }}>{e.info}</span><br /><i>{e.joke}</i><br /><br />
        <span style={{ color: "#555" }}>{cur < 0 ? "Start a run to climb." : sel < cur ? "Cleared." : sel === cur ? "You are here." : "Locked until you clear the floor below."}</span>
      </Px>
      <Px x={6} y={30} w={84} h={110} className="ot-bev" style={{ background: PALETTE.cream, padding: 5, fontSize: 8, lineHeight: 1.5 }}>
        <b>THIS RUN</b><br />{run && run.state === "active" ? <>Floor {run.floor + 1} of {FLOORS}<br />Morale {run.morale}<br />Run coins {run.coinsEarned}</> : <>No run yet</>}<br />Coins {profile.coins}<br />Level {profile.level}
      </Px>
      <div className="ot-px ot-hud"><span><b>TOWER MAP</b></span><span style={{ marginLeft: "auto", color: "#9a9ac4" }}>Click a floor to see its enemy</span></div>
    </div>
  );
}

// ---------- Your office ----------

function Office({ profile, onMsg, onProfile }: { profile: ProfileDto; onMsg: (m: string) => void; onProfile: (p: ProfileDto) => void }) {
  async function act(fn: () => Promise<{ profile: ProfileDto } | { error: string }>, sound: "buy" | "click") {
    const r = await fn();
    if ("error" in r) { sfx("bonk"); onMsg(r.error); return; }
    sfx(sound);
    onProfile(r.profile);
  }
  return (
    <div className="ot-scr" data-testid="office">
      <Px x={0} y={0} w={480} h={270} style={{ background: "#6a8fb0" }} />
      <Px x={0} y={0} w={480} h={170} style={{ background: "#e8dcae" }} />
      <Px x={0} y={170} w={480} h={100} style={{ background: "#8a6a40" }} />
      <Px x={0} y={166} w={480} h={6} style={{ background: "#5a4220" }} />
      <Px x={340} y={30} w={110} h={70} className="ot-bev" style={{ background: PALETTE.teal }} />
      <Px x={40} y={34} html={playerSprite(profile.suit, 5.5)} />
      <Px x={50} y={214} className="ot-lab">Cosmetics only</Px>
      <Px x={176} y={30} w={150}>
        {SUITS.map((s) => {
          const own = profile.owned.includes(s.key);
          return (
            <button key={s.key} data-testid={`suit-${s.key}`} className={`ot-sw ot-bev${profile.suit === s.key ? " on" : ""}`} onClick={() => act(() => (own ? wearSuit(s.key) : buyItem(s.key)), own ? "click" : "buy")}>
              <span>{s.name}</span><span>{profile.suit === s.key ? "WEARING" : own ? "OWNED" : `${s.price} c`}</span>
            </button>
          );
        })}
      </Px>
      <Px x={176} y={140} w={150} h={104} className="ot-bev" style={{ background: PALETTE.cream, padding: 4, fontSize: 8, lineHeight: 1.3 }}>
        <b>DESK</b><br />
        {DESK_ITEMS.map((it) => {
          const own = profile.owned.includes(it.key);
          const on = profile.desk.includes(it.key);
          return (
            <button key={it.key} data-testid={`item-${it.key}`} className={`ot-sw ot-bev${on ? " on" : ""}`} style={{ width: "100%", margin: "0 0 2px", padding: "0 4px", fontSize: 8 }} onClick={() => act(() => (own ? toggleDesk(it.key) : buyItem(it.key)), own ? "click" : "buy")}>
              <span>{it.name}</span><span>{on ? "ON DESK" : own ? "OWNED" : `${it.price} c`}</span>
            </button>
          );
        })}
      </Px>
      <Px x={340} y={128} html={deskSprite(profile.desk, 5)} />
      <Px x={336} y={206} w={130} className="ot-lab" style={{ whiteSpace: "normal" }}>Your desk follows you into every fight</Px>
      <div className="ot-px ot-hud"><span><b>YOUR OFFICE</b></span><span style={{ marginLeft: "auto" }}>COINS <b data-testid="office-coins">{profile.coins}</b></span></div>
    </div>
  );
}

// ---------- Card popup: the app's real records ----------

function Popup(p: {
  kind: CardKind; deck: Deck; run: RunDto; done: Record<string, true>; open: string | null; setOpen: (k: string | null) => void;
  busy: boolean; msg: string | null; capReached: boolean; outreachToday: number; energy: number;
  onClose: () => void; onPlay: (k: CardKind, id: string, quiet?: number) => void;
}) {
  const m = KIND_META[p.kind];
  const toggle = (id: string) => p.setOpen(p.open === id ? null : id);
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  function Btn({ id, quiet, extraDisabled, why }: { id: string; quiet?: number; extraDisabled?: boolean; why?: string }) {
    const isDone = p.done[`${p.kind}:${id}`];
    return (
      <button className="ot-go" data-testid={`play-${p.kind}`} disabled={p.busy || p.energy < 1 || !!isDone || extraDisabled} title={why}
        onClick={(e) => { stop(e); p.onPlay(p.kind, id, quiet); }}>{isDone ? "Done" : m.btn}</button>
    );
  }
  const bandColor = (b: number | null) => (b === 1 ? "#2B9150" : b === 2 ? PALETTE.blue : b === 3 ? "#BA7517" : PALETTE.grey);
  let head: string[] = [];
  let rows: ReactNode = null;
  let empty = "";
  if (p.kind === "apply") {
    head = ["Company", "Role", "Where", "Track", "Source", "Score", "Posted", "Pay", "Experience", ""];
    empty = "No open leads waiting. Ask your AI for a new search, or use the Leads page.";
    rows = p.deck.apply.map((r: ApplyRow) => (
      <RowPair key={r.id} id={r.id} open={p.open} toggle={toggle} cols={10}
        cells={cs(
          <>{r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="underline" onClick={stop}>{r.company}</a> : r.company}{p.run.warm.includes(r.ckey) && <span className="ot-warmchip" data-testid="warm-row">WARM</span>}</>, r.role, [r.location, r.remote !== "unknown" ? r.remote : null].filter(Boolean).join(" · ") || "-", r.track ?? "-", r.source,
          r.score == null ? "-" : <span className="ot-fit" style={{ background: bandColor(r.band) }}>{Math.round(r.score)}</span>, r.posted ? r.posted.slice(0, 10) : "-", r.comp ?? "-", r.experience ?? "-",
          <Btn id={r.id} />,
        )}
        detail={<>{r.why ?? "No note on why it fits."}{r.visa && <><br />Visa: {r.visa}</>}{r.url && <><br /><a href={r.url} target="_blank" rel="noreferrer" className="underline" onClick={stop}>Open the posting</a></>}</>} />
    ));
  } else if (p.kind === "outreach") {
    head = ["Contact", "Title", "Company", "Type", "Warmth", "Channel", "About role", "Status", ""];
    empty = "Nothing drafted to send. Use the Outreach page to ask your AI for drafts.";
    rows = p.deck.outreach.map((r: OutreachRowDto) => (
      <RowPair key={r.id} id={r.id} open={p.open} toggle={toggle} cols={9}
        cells={cs(r.contact, r.title ?? "-", r.company, r.contactType.replace("_", " "), r.warmth, r.channel, r.role ?? "-", r.status.replace("_", " "), <Btn id={r.id} extraDisabled={p.capReached} why={p.capReached ? `Daily cap of ${OUTREACH_DAILY_CAP} Outreach cards reached` : undefined} />)}
        detail={<>
          <Contact linkedin={r.linkedin} email={r.email} />
          {r.note ? <Copyable label="Connection note" text={r.note} /> : <p>No draft note.</p>}
          {r.followMsg && <Copyable label="After they accept" text={r.followMsg} />}
          {(r.subject || r.body) && <Copyable label="Email" text={`${r.subject ?? ""}\n\n${r.body ?? ""}`.trim()} />}
          {r.notes && <p>Your notes: {r.notes}</p>}
          {!r.confirmed && <p><b>This contact came from your AI and isn&apos;t confirmed yet.</b> Check them on the Outreach page before you send.</p>}
        </>} />
    ));
  } else {
    head = ["Contact", "Company", "About role", "Channel", "Sent", "Quiet for", "Due", ""];
    empty = "No follow-ups are due yet.";
    rows = p.deck.followup.map((r: FollowRow) => (
      <RowPair key={r.id} id={r.id} open={p.open} toggle={toggle} cols={8}
        cells={cs(r.contact, r.company, r.role ?? "-", r.channel, r.sent ?? "-", `${r.quietDays} days`, r.due ?? "-", <Btn id={r.id} quiet={r.quietDays} />)}
        detail={<><Contact linkedin={r.linkedin} email={r.email} />{r.followMsg && <Copyable label="Follow-up message" text={r.followMsg} />}<p>{r.notes ?? "No notes."}</p></>} />
    ));
  }
  const count = p.kind === "apply" ? p.deck.apply.length : p.kind === "outreach" ? p.deck.outreach.length : p.deck.followup.length;
  return (
    <div className="ot-pop" role="dialog" aria-label={m.title} data-testid={`popup-${p.kind}`} style={{ borderColor: m.col }}>
      <div className="t"><span>{m.title} ({count})</span><button data-testid="popup-close" aria-label="Close" onClick={p.onClose}>[X]</button></div>
      <div className="sc">
        {count === 0 ? <p style={{ padding: 14 }}>{empty}</p> : <table><thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead><tbody>{rows}</tbody></table>}
      </div>
      {p.msg && <div className="ot-msg" role="alert">{p.msg}</div>}
      <div className="foot">Click a row for details. The game never sends anything: you do it, then tap the button.{p.kind === "outreach" ? ` Outreach today: ${p.outreachToday}/${OUTREACH_DAILY_CAP}.` : ""}</div>
    </div>
  );
}

function RowPair({ id, open, toggle, cells, detail, cols }: { id: string; open: string | null; toggle: (id: string) => void; cells: ReactNode[]; detail: ReactNode; cols: number }) {
  return (
    <>
      <tr className="r" data-testid="deck-row" onClick={() => toggle(id)}>{cells.map((c, i) => <td key={i}>{c}</td>)}</tr>
      {open === id && <tr className="det" data-testid="deck-detail"><td colSpan={cols}>{detail}</td></tr>}
    </>
  );
}

function Contact({ linkedin, email }: { linkedin: string | null; email: string | null }) {
  return (
    <p>
      {linkedin ? <a href={linkedin} target="_blank" rel="noreferrer" className="underline" onClick={(e) => e.stopPropagation()}>LinkedIn profile</a> : "No LinkedIn link saved"}
      {" · "}
      {email ? <>Email: {email}</> : "no email saved"}
    </p>
  );
}

function Copyable({ label, text }: { label: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ margin: "6px 0" }}>
      <b>{label}</b>{" "}
      <button className="ot-go" onClick={(e) => { e.stopPropagation(); void navigator.clipboard?.writeText(text).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }); }}>{copied ? "Copied" : "Copy"}</button>
      <div style={{ whiteSpace: "pre-wrap" }}>{text}</div>
    </div>
  );
}
