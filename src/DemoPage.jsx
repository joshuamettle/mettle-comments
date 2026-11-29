// A sample page to comment on. Replace it with your own app, or render
// <MettleComments /> inside an existing React app instead.
export function DemoPage({ drawer, setDrawer }) {
  const onTeam = window.location.pathname.startsWith("/team");
  return (
    <div className="demo">
      <nav className="demo-nav">
        <a href="/" className="demo-logo">Lumen</a>
        <div>
          <a href="/#features">Features</a>
          <a href="/#pricing">Pricing</a>
          <a href="/team">Team</a>
          <button className="demo-btn small" onClick={() => setDrawer("signup")}>Get started</button>
        </div>
      </nav>

      {drawer && (
        <>
          <div className="demo-scrim" onClick={() => setDrawer(null)} />
          <aside className="demo-drawer" aria-label="Sign-up drawer">
            <button className="demo-close" onClick={() => setDrawer(null)} aria-label="Close">×</button>
            <h3>Start your free trial</h3>
            <p>14 days free. No card needed.</p>
            <label>Work email<input placeholder="you@company.com" /></label>
            <label>Team size<select><option>Just me</option><option>2–10</option><option>11–50</option></select></label>
            <button className="demo-btn">Create account</button>
            <p className="demo-fine">By continuing you agree to the terms.</p>
          </aside>
        </>
      )}

      {onTeam ? <TeamPage /> : <HomePage setDrawer={setDrawer} />}

      <footer className="demo-footer">© 2026 Lumen (sample page for Mettle Comments)</footer>
    </div>
  );
}

function TeamPage() {
  const people = [
    ["Ava Chen", "Product"],
    ["Ben Ortiz", "Design"],
    ["Chloe Park", "Engineering"],
    ["Dev Mehta", "Marketing"],
  ];
  return (
    <section className="demo-features">
      <h2>The team behind Lumen</h2>
      <div className="demo-grid">
        {people.map(([name, role]) => (
          <article key={name}>
            <h3>{name}</h3>
            <p>{role}</p>
          </article>
        ))}
      </div>
      <details className="demo-faq">
        <summary>Are you hiring?</summary>
        <p>Yes. We're looking for a senior designer and a support lead.</p>
      </details>
    </section>
  );
}

function HomePage({ setDrawer }) {
  return (
    <>

      <header className="demo-hero">
        <p className="demo-eyebrow">Homepage draft · v3</p>
        <h1>Plan your week in the time it takes to make coffee.</h1>
        <p className="demo-lede">
          Lumen turns your scattered tasks, notes and meetings into one calm daily plan, so you spend less time
          organising and more time doing.
        </p>
        <div className="demo-cta">
          <button className="demo-btn" onClick={() => setDrawer("signup")}>Start free trial</button>
          <a href="#features" className="demo-btn ghost">See how it works</a>
        </div>
        <div className="demo-shot" aria-label="Product screenshot placeholder">
          <div className="demo-shot-bar"><i /><i /><i /></div>
          <div className="demo-shot-body">
            <div className="demo-col"><b /><b /><b /><b /></div>
            <div className="demo-col wide"><b /><b /><b /></div>
          </div>
        </div>
      </header>

      <section id="features" className="demo-features">
        <h2>Everything in one place</h2>
        <div className="demo-grid">
          <article>
            <h3>Smart inbox</h3>
            <p>Capture anything from email, chat or your phone. Lumen sorts it for you.</p>
          </article>
          <article>
            <h3>Daily plan</h3>
            <p>Each morning you get a realistic plan that fits around your meetings.</p>
          </article>
          <article>
            <h3>Focus mode</h3>
            <p>Hide everything except the one task that matters right now.</p>
          </article>
        </div>
      </section>

      <section id="pricing" className="demo-pricing">
        <h2>Simple pricing</h2>
        <div className="demo-grid">
          <article>
            <h3>Personal</h3>
            <p className="demo-price">$0</p>
            <p>For individuals getting organised.</p>
          </article>
          <article className="featured">
            <h3>Pro</h3>
            <p className="demo-price">$8<span>/mo</span></p>
            <p>Unlimited projects, calendar sync and focus mode.</p>
          </article>
          <article>
            <h3>Team</h3>
            <p className="demo-price">$14<span>/user/mo</span></p>
            <p>Shared plans, admin controls and priority support.</p>
          </article>
        </div>
      </section>

    </>
  );
}
