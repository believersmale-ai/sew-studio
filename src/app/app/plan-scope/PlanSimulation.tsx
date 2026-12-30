"use client";
import {useState} from "react";
import {PROPOSED_SCOPE,PROPOSED_TIERS,type ProposedTier} from "@/lib/proposed-plan-scope";
export function PlanSimulation({initialTier="starter"}:{initialTier?:ProposedTier}) {
 const [tier,setTier] = useState<ProposedTier>(initialTier);
 const current = PROPOSED_TIERS.find(t => t.key===tier)!;
 return <main className="psc-page">
  <header className="psc-top"><img src="/brand/sewsiness-wordmark.png" width="156" height="96" alt="Sewsiness"/><div><p className="psc-eyebrow">Studio owner preview</p><a className="psc-back" href="/app">Back to studio</a></div></header>
  <section className="psc-hero"><div className="psc-hero-top"><span className="psc-status">Simulation · CEO approval pending</span><span className="psc-small">No changes to your studio</span></div><h1>Explore proposed plans</h1><p>Choose a plan to preview the proposed features and limits. This does not switch your actual plan, affect your work or lock any current features.</p><div className="psc-lock">Preview only · No pricing, charges, upgrades or changes to your trial.</div></section>
  <section className="psc-section"><div className="psc-heading"><h2>Choose a simulation</h2><span>Proposed plan catalogue</span></div><div className="psc-tier-grid" aria-label="Plan simulations">{PROPOSED_TIERS.map(t=><button type="button" className={"psc-tier psc-choice"+(tier===t.key?" psc-selected":"")} aria-pressed={tier===t.key} key={t.key} onClick={()=>setTier(t.key)}><p className="psc-eyebrow">{t.subtitle}</p><h3>{t.label}</h3><strong className="psc-seats">{t.seats}</strong><p>{tier===t.key?"Selected for simulation":"Preview this plan"}</p></button>)}</div></section>
  <section className="psc-section" aria-live="polite"><div className="psc-heading"><h2>{current.label} · Proposed features</h2><span>{current.detail}</span></div>{PROPOSED_SCOPE.map(group=><section className="psc-group" key={group.name}><h3>{group.name}</h3>{group.rows.map(r=><div className="psc-sim-row" key={r.title}><div className="psc-feature"><strong>{r.title}</strong><span>{r.description}</span></div><span className={"psc-value psc-"+r.tiers[tier].kind}>{r.tiers[tier].text}</span></div>)}</section>)}</section>
  <footer className="psc-footer">Sewsiness · Owner-only simulation · Existing role permissions and studio access remain unchanged.</footer>
 </main>
}
