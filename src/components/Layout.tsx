import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { isSafeRef } from '../api/client';
import { TENANTS, type Tenant } from '../api/types';
import { GuideDrawer } from '../guide/GuideDrawer';
import { TourProvider, useTour } from '../guide/TourProvider';
import { needsDecision } from '../lib/describe';
import { prefs, useTracked } from '../lib/store';
import { TENANT_NAMES, useTenant } from '../lib/tenant';
import { isSimActive, useSim, useSimPruning } from '../lib/simState';
import { setView, useView, type View } from '../lib/view';

export function Layout() {
  return (
    <TourProvider>
      <Shell />
      <GuideDrawer />
    </TourProvider>
  );
}

function Shell() {
  const tenant = useTenant();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { setGuideOpen, start, seen, active } = useTour();
  const { view } = useView();
  const items = useTracked();
  const waiting = items.filter((i) => i.tenant === tenant && i.kind !== 'recon' && needsDecision(i, view)).length;
  const section = pathname.split('/')[2] ?? '';
  const simState = useSim(tenant);
  useSimPruning(tenant, simState);
  const simItems = Object.values(simState.rules).map((r) => r.title);

  useEffect(() => prefs.set('tenant', tenant), [tenant]);

  // First visit: start the tour from the home page.
  useEffect(() => {
    if (!active && section === '' && !seen('main')) {
      const t = setTimeout(() => start('main'), 600);
      return () => clearTimeout(t);
    }
  }, [active, section, seen, start]);

  function switchTenant(next: Tenant) {
    // Detail pages belong to one bank, so switching goes to the other bank's equivalent section.
    const rest = pathname.split('/').slice(2);
    const list = ['apply', 'requests', 'reconciliation', 'demo'].includes(rest[0] ?? '') && rest.length === 1;
    navigate(`/${next}${list || rest[0] === 'ops' ? `/${rest.join('/')}` : ''}`);
  }

  const link = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' active' : ''}`;

  return (
    <div className={`app view-${view}`}>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to={`/${tenant}`} className="brand">
            <span className="brand-mark" aria-hidden>
              ▣
            </span>
            <span className="brand-name">Card Issuance</span>
          </Link>

          <nav className="nav" aria-label="Main">
            <NavLink to={`/${tenant}`} end className={link}>
              Home
            </NavLink>
            {view === 'operator' ? (
              <>
                <NavLink to={`/${tenant}/ops`} end className={link} data-tour="nav-queue">
                  Queue {waiting > 0 && <span className="nav-count">{waiting}</span>}
                </NavLink>
                <NavLink to={`/${tenant}/ops/production`} className={link}>
                  Production
                </NavLink>
                <NavLink to={`/${tenant}/ops/renewals`} className={link}>
                  Renewals
                </NavLink>
                <NavLink to={`/${tenant}/reconciliation`} className={link} data-tour="nav-recon">
                  Reconciliation
                </NavLink>
                <NavLink to={`/${tenant}/demo`} className={link} data-tour="nav-sim">
                  Simulator
                </NavLink>
              </>
            ) : (
              <>
                <NavLink to={`/${tenant}/apply`} className={link} data-tour="new-card">
                  Apply
                </NavLink>
                <NavLink to={`/${tenant}/requests`} className={link} data-tour="nav-requests">
                  My requests {waiting > 0 && <span className="nav-count">{waiting}</span>}
                </NavLink>
              </>
            )}
          </nav>

          <div className="topbar-right">
            <div className="view-switch segmented" role="radiogroup" aria-label="View" data-tour="view">
              {(['customer', 'operator'] as View[]).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={view === v} className={view === v ? 'selected' : ''} onClick={() => setView({ view: v })}>
                  {v === 'customer' ? 'Customer' : 'Operator'}
                </button>
              ))}
            </div>
            {view === 'operator' && <ActingAs />}
            <Pace />
            <label className="tenant-switch" data-tour="bank">
              <span className="tenant-label">Bank</span>
              <select value={tenant} onChange={(e) => switchTenant(e.target.value as Tenant)} aria-label="Bank">
                {TENANTS.map((t) => (
                  <option key={t} value={t}>
                    {TENANT_NAMES[t]}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="btn btn-ghost btn-sm help-btn"
              onClick={() => setGuideOpen(true)}
              data-tour="guide-button"
              aria-label="Open guide"
              title="Guide (?)"
            >
              ? <span className="help-label">Guide</span>
            </button>
          </div>
        </div>
      </header>

      {isSimActive(simState) && section !== 'demo' && (
        <div className="sim-banner" role="status">
          <div className="sim-banner-inner">
            <span>
              <strong>Simulator on for {TENANT_NAMES[tenant]}:</strong> {simItems.join(' · ')}. New requests may not behave normally.
            </span>
            <Link to={`/${tenant}/demo`} className="btn btn-ghost btn-xs">
              Manage
            </Link>
          </div>
        </div>
      )}

      <main className="main">
        <Outlet />
      </main>
    </div>
  );
}

/** No login: the operator acts under this name. The backend refuses approving a request the same name raised. */
function ActingAs() {
  const { actingAs } = useView();
  const [draft, setDraft] = useState(actingAs);
  useEffect(() => setDraft(actingAs), [actingAs]);
  const ok = isSafeRef(draft);
  return (
    <label className="tenant-switch" title="A demo honour system: there is no login">
      <span className="tenant-label">Acting as</span>
      <input
        className={`input-sm${ok ? '' : ' input-error'}`}
        aria-label="Acting as"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value.trim());
          if (isSafeRef(e.target.value.trim())) setView({ actingAs: e.target.value.trim() });
        }}
        onBlur={() => !ok && setDraft(actingAs)}
      />
    </label>
  );
}

function Pace() {
  const { pace } = useView();
  return (
    <label className="tenant-switch" title="Pause before each automatic step, for new requests">
      <span className="tenant-label">Pace</span>
      <select aria-label="Demo pace" value={pace} onChange={(e) => setView({ pace: Number(e.target.value) as 0 | 1 | 3 })}>
        <option value={0}>0 s</option>
        <option value={1}>1 s</option>
        <option value={3}>3 s</option>
      </select>
    </label>
  );
}
