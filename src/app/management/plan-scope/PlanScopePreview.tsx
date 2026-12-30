import { PROPOSED_SCOPE, PROPOSED_SCOPE_NOTES, PROPOSED_TIERS } from "@/lib/proposed-plan-scope";

/** Static commercial-review presentation; no activation or write controls. */
export function PlanScopePreview() {
  return (
    <main className="psc-page">
      <header className="psc-top">
        <img src="/brand/sewsiness-wordmark.png" width="156" height="96" alt="Sewsiness" />
        <div><p className="psc-eyebrow">Management review</p><a href="/management" className="psc-back">Back to management</a></div>
      </header>
      <section className="psc-hero" aria-labelledby="scope-title">
        <div className="psc-hero-top"><span className="psc-status">Draft · CEO approval pending</span><span className="psc-small">Read-only review</span></div>
        <h1 id="scope-title">Proposed plan scope</h1>
        <p>Everyday studio work in Starter. Design and advanced operations in Pro. Studio-managed learning in Enterprise.</p>
        <div className="psc-lock">Nothing is activated. Current studio access, trial dates, prices and billing remain unchanged.</div>
      </section>
      <section aria-labelledby="tier-title" className="psc-section">
        <div className="psc-heading"><h2 id="tier-title">Plans at a glance</h2><span>Proposed member limits</span></div>
        <div className="psc-tier-grid">
          {PROPOSED_TIERS.map(tier => <article key={tier.key} className={`psc-tier psc-tier-${tier.key}`}>
            <p className="psc-eyebrow">{tier.subtitle}</p><h3>{tier.label}</h3>
            <strong className="psc-seats">{tier.seats}</strong><p>{tier.detail}</p>
          </article>)}
        </div>
      </section>
      <section aria-labelledby="scope-matrix" className="psc-section">
        <div className="psc-heading"><h2 id="scope-matrix">Feature comparison</h2><span>Proposed inclusion only</span></div>
        <div className="psc-legend" aria-label="Legend"><span className="psc-included">Included</span><span className="psc-limited">Limited / conditional</span><span className="psc-view">View existing</span><span className="psc-excluded">Not included</span></div>
        {PROPOSED_SCOPE.map(group => <section key={group.name} className="psc-group" aria-label={group.name}>
          <h3>{group.name}</h3>
          <div role="table" aria-label={`${group.name} by proposed plan`} className="psc-table">
            <div role="row" className="psc-table-header"><span role="columnheader">Feature</span>{PROPOSED_TIERS.map(t => <span role="columnheader" key={t.key}>{t.label}</span>)}</div>
            {group.rows.map(r => <div role="row" className="psc-row" key={r.title}>
              <div role="rowheader" className="psc-feature"><strong>{r.title}</strong><span>{r.description}</span></div>
              {PROPOSED_TIERS.map(t => <div role="cell" className="psc-cell" key={t.key}><span className="psc-mobile-label" aria-hidden="true">{t.label}</span><span className={`psc-value psc-${r.tiers[t.key].kind}`}>{r.tiers[t.key].text}</span></div>)}
            </div>)}
          </div>
        </section>)}
      </section>
      <section aria-labelledby="scope-safety" className="psc-review">
        <h2 id="scope-safety">Before implementation</h2>
        <ul>{PROPOSED_SCOPE_NOTES.map(note => <li key={note}>{note}</li>)}</ul>
        <p className="psc-footnote">* Proposed advanced features and fair-use terms require an entitlement audit; this preview does not verify backend enforcement.</p>
      </section>
      <footer className="psc-footer">Sewsiness · Fashion Atelier Management · Confidential management preview</footer>
    </main>
  );
}
