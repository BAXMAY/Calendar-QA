import type { VM } from '../useScheduler';
import { css, HButton } from '../ui';
import { ThemeSwap } from './ThemeSwap';

export function Header({ vm }: { vm: VM }) {
  const user = vm.currentUser;
  const userName = user?.name || user?.username || 'Signed in';
  const userInitials = (userName.split(' ').map((w) => w[0]).join('') || userName.slice(0, 2)).toUpperCase();
  const userRole = user?.role === 'admin' ? 'QA Admin' : (user?.role ? user.role : 'QA Planner');
  const userSubtext = user?.username ? `ID: ${user.username}` : '';

  return (
    <header style={css('height:58px;flex-shrink:0;display:flex;align-items:center;gap:14px;padding:0 14px 0 16px;background:#fff;border-bottom:1px solid #d8dcd4;z-index:30;position:relative;min-width:0')}>
      <div style={css('display:flex;align-items:center;gap:11px;flex-shrink:0')}>
        <img
          src="/utac-logo.jpg"
          alt="UTAC Logo"
          style={{ width: '32px', height: '32px', borderRadius: '6px', objectFit: 'contain', flexShrink: 0 }}
        />
        <div style={css('line-height:1.05')}>
          <div style={css('font-size:14.5px;font-weight:700;letter-spacing:-.2px')}>Calendar Auditor</div>
          <div style={css("font-family:'IBM Plex Mono',monospace;font-size:10px;color:#8a9088;letter-spacing:.3px;margin-top:1px")}>UTAC</div>
        </div>
      </div>

      {/* On phones the pages move to the bottom tab bar (BottomNav). */}
      {!vm.isMobile && (
      <nav aria-label="Main" className="nav-scroll" style={css('display:flex;background:#f1f3ee;border:1px solid #e0e3dc;border-radius:8px;padding:2px;gap:2px;margin-left:2px;min-width:0;overflow-x:auto;flex-shrink:1')}>
        <button className="tap" onClick={vm.goSchedule} style={vm.navSchedStyle}>Schedule</button>
        <button className="tap" onClick={vm.goTable} style={vm.navTableStyle}>Table</button>
        <button className="tap" onClick={vm.goSummary} style={vm.navSummaryStyle}>Summary</button>
        {vm.canManage && (
          <button className="tap" onClick={vm.goAdmin} style={vm.navAdminStyle}>Manage</button>
        )}
        <button className="tap" onClick={vm.goHistory} style={vm.navHistoryStyle}>History</button>
      </nav>
      )}

      <div style={css('flex:1')} />

      <div style={css('display:flex;align-items:center;gap:8px;flex-shrink:0')}>
        <a
          href="/docs/index.html"
          target="_blank"
          rel="noopener noreferrer"
          className="header-icon-btn tap-square"
          title="Open documentation & user guide"
          aria-label="Open documentation & user guide"
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
        </a>
        <ThemeSwap />
      </div>

      <div style={css('position:relative')}>
        <HButton
          onClick={vm.toggleUserMenu}
          aria-haspopup="menu"
          aria-expanded={vm.userMenuOpen}
          aria-label={`Account menu for ${userName}`}
          className="tap"
          style={css("display:flex;align-items:center;gap:9px;cursor:pointer;padding:4px 8px 4px 4px;border-radius:9px;background:none;border:none;font-family:'Archivo',sans-serif;text-align:left;color:inherit")}
          hover={{ background: '#f4f6f1' }}
        >
          <div style={css("width:30px;height:30px;border-radius:8px;background:#15191e;color:#fff;display:flex;align-items:center;justify-content:center;font-family:'IBM Plex Mono',monospace;font-size:11px;font-weight:600;flex-shrink:0")}>
            {userInitials}
          </div>
          {vm.showPresence && (
            <>
              <div style={css('line-height:1.1')}>
                <div style={css('font-size:12px;font-weight:600;color:#23282a')}>{userName}</div>
                <div style={css('font-size:10px;color:#8a9088')}>{userRole}</div>
              </div>
              <span aria-hidden="true" style={css('color:#a6aca2;font-size:10px')}>▾</span>
            </>
          )}
        </HButton>
        {vm.userMenuOpen && (
          <div style={css('position:absolute;right:0;top:48px;width:212px;background:#fff;border:1px solid #e2e5de;border-radius:11px;box-shadow:0 10px 30px rgba(20,25,30,.13);padding:7px;z-index:40;animation:fadeUp .14s ease')}>
            <div style={css('padding:8px 10px 9px')}>
              <div style={css('font-size:12.5px;font-weight:600;color:#23282a')}>{userName}</div>
              <div style={css('font-size:11px;color:#8a9088')}>{userSubtext}</div>
            </div>
            <div style={css('height:1px;background:#eef1ea;margin:2px 0')} />
            <HButton onClick={vm.goProfile} style={css("width:100%;text-align:left;background:none;border:none;cursor:pointer;padding:8px 10px;border-radius:7px;font-size:12.5px;color:#3c423d;font-family:'Archivo',sans-serif")} hover={{ background: '#f4f6f1' }}>Your profile</HButton>
            <HButton onClick={vm.signOut} style={css("width:100%;text-align:left;background:none;border:none;cursor:pointer;padding:8px 10px;border-radius:7px;font-size:12.5px;color:#b32f2f;font-family:'Archivo',sans-serif")} hover={{ background: '#fdeeee' }}>Sign out</HButton>
          </div>
        )}
      </div>
    </header>
  );
}
