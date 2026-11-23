/**
 * HR Dashboard — one-glance view of people, attendance, leave, payroll and
 * upcoming HR events. Data comes from a single GET /employees/hr-dashboard.
 */
import { useState, useEffect, useCallback } from 'react'
import { Link } from 'react-router-dom'
import {
  Users, UserCheck, Clock, CalendarX, CalendarClock, Wallet, Cake, Award, UserPlus,
  LogOut as LogOutIcon, ClipboardList, AlertCircle, RefreshCw,
} from 'lucide-react'
import { hrApi } from '../api/hrApi'
import { PageHeader, StatCard, Spinner, Empty, Bar, ORANGE, NAVY, inr, fmtDate, unwrap, errMsg } from '../components/HrUi'

const dayLabel = (n) => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `in ${n} days`)

function Panel({ title, icon: Icon, to, linkLabel, children, count }) {
  return (
    <div className="card" style={{ padding: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="card-header">
        <span className="card-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          {Icon && <Icon size={15} color={ORANGE} />} {title}
          {count != null && <span className="badge badge-gray">{count}</span>}
        </span>
        {to && <Link to={to} style={{ fontSize: 12, fontWeight: 700, color: ORANGE }}>{linkLabel || 'View all'} →</Link>}
      </div>
      <div style={{ padding: '4px 0', flex: 1 }}>{children}</div>
    </div>
  )
}

const Row = ({ primary, secondary, right }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 18px', borderBottom: '1px solid #F1F5F9' }}>
    <div style={{ minWidth: 0, flex: 1 }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: NAVY, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{primary}</div>
      {secondary && <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>{secondary}</div>}
    </div>
    {right && <div style={{ fontSize: 12, fontWeight: 700, color: '#64748B', whiteSpace: 'nowrap' }}>{right}</div>}
  </div>
)

export default function HrDashboard() {
  const [d, setD] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true); setError('')
    try { setD(unwrap(await hrApi.getHrDashboard())) }
    catch (e) { setError(errMsg(e, 'Could not load the HR dashboard.')) }
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])

  const refresh = <button className="btn btn-secondary" onClick={load} disabled={loading}><RefreshCw size={14} /> Refresh</button>

  if (loading && !d) return <><PageHeader title="HR Dashboard" desc="People, attendance, leave and payroll at a glance" /><Spinner /></>
  if (error) return (
    <><PageHeader title="HR Dashboard" actions={refresh} />
      <div className="alert alert-danger"><AlertCircle /> {error}</div></>
  )

  const a = d.attendance_today
  const totalActive = d.headcount.active || 1
  const present = a.present + a.late + a.half_day
  const maxDept = Math.max(1, ...d.departments.map(x => x.count))

  return (
    <>
      <PageHeader title="HR Dashboard" desc="People, attendance, leave and payroll at a glance" actions={refresh} />

      <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', marginBottom: 18 }}>
        <StatCard icon={Users} color="blue" label="Active Employees" value={d.headcount.active}
          sub={`${d.headcount.on_probation} on probation · ${d.headcount.on_notice} on notice`} />
        <StatCard icon={UserCheck} color="green" label="Present Today" value={present}
          sub={`${a.not_marked} not marked yet`} />
        <StatCard icon={CalendarClock} color="orange" label="On Leave Today" value={d.leave.on_leave_today.length}
          sub={`${d.leave.pending_requests} request(s) awaiting approval`} />
        <StatCard icon={Wallet} color="purple" label="Monthly Payroll Cost" value={inr(d.payroll.pending_monthly_cost)}
          sub={d.payroll.records ? `${d.payroll.paid}/${d.payroll.records} paid this month` : 'Not processed this month'} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', gap: 14 }}>
        <Panel title="Today's attendance" icon={ClipboardList} to="/hr/attendance" linkLabel="Open attendance">
          <div style={{ padding: '14px 18px' }}>
            {[
              ['Present', a.present, '#059669'], ['Late', a.late, '#D97706'], ['Half day', a.half_day, '#2563EB'],
              ['On leave', a.on_leave, '#7C3AED'], ['Marked absent', a.absent_marked, '#DC2626'], ['Not marked', a.not_marked, '#94A3B8'],
            ].map(([label, n, color]) => (
              <div key={label} style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                  <span style={{ fontWeight: 600 }}>{label}</span><b>{n}</b>
                </div>
                <Bar percent={(n / totalActive) * 100} color={color} />
              </div>
            ))}
          </div>
        </Panel>

        <Panel title="Headcount by department" icon={Users} count={d.departments.length}>
          {d.departments.length === 0 ? <Empty title="No employees yet" /> : (
            <div style={{ padding: '10px 18px' }}>
              {d.departments.map(x => (
                <div key={x.name} style={{ marginBottom: 9 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                    <span style={{ fontWeight: 600 }}>{x.name}</span><b>{x.count}</b>
                  </div>
                  <Bar percent={(x.count / maxDept) * 100} color={NAVY} />
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Who's on leave today" icon={CalendarX} to="/hr/leave" linkLabel="Leave requests" count={d.leave.on_leave_today.length}>
          {d.leave.on_leave_today.length === 0 ? <Empty title="Everyone is in" /> :
            d.leave.on_leave_today.map((l, i) => <Row key={i} primary={l.name} secondary={l.department} right={l.type} />)}
        </Panel>

        <Panel title="Probation ending (30 days)" icon={Clock} to="/hr/onboarding" linkLabel="Onboarding" count={d.probation_ending.length}>
          {d.probation_ending.length === 0 ? <Empty title="No probation ending soon" /> :
            d.probation_ending.map(p => (
              <Row key={p._id} primary={p.name} secondary={`${p.designation || '—'} · ${p.department || '—'}`}
                right={p.days_left < 0 ? `${-p.days_left}d overdue` : p.days_left === 0 ? 'Today' : `${p.days_left}d left`} />
            ))}
        </Panel>

        <Panel title="Birthdays (30 days)" icon={Cake} count={d.birthdays.length}>
          {d.birthdays.length === 0 ? <Empty title="No upcoming birthdays" hint="Add date of birth in Employee Records." /> :
            d.birthdays.map(b => <Row key={b._id} primary={b.name} secondary={b.department} right={dayLabel(b.in_days)} />)}
        </Panel>

        <Panel title="Work anniversaries (30 days)" icon={Award} count={d.anniversaries.length}>
          {d.anniversaries.length === 0 ? <Empty title="No upcoming anniversaries" /> :
            d.anniversaries.map(b => <Row key={b._id} primary={b.name} secondary={`${b.years} year${b.years > 1 ? 's' : ''} with the company`} right={dayLabel(b.in_days)} />)}
        </Panel>

        <Panel title="New joiners (30 days)" icon={UserPlus} to="/hr/onboarding" linkLabel="Onboarding" count={d.new_joiners.length}>
          {d.new_joiners.length === 0 ? <Empty title="No new joiners" /> :
            d.new_joiners.map(n => <Row key={n._id} primary={n.name} secondary={`${n.designation || '—'} · ${n.department || '—'}`} right={fmtDate(n.join_date)} />)}
          {d.onboarding.hired_without_case > 0 && (
            <div className="alert alert-warning" style={{ margin: '10px 14px' }}>
              <AlertCircle /> {d.onboarding.hired_without_case} new joiner(s) have no onboarding checklist yet.
            </div>
          )}
        </Panel>

        <Panel title="Exits in progress" icon={LogOutIcon} to="/hr/exit" linkLabel="Exit management" count={d.exits_in_progress.length}>
          {d.exits_in_progress.length === 0 ? <Empty title="No one is leaving" /> :
            d.exits_in_progress.map(x => <Row key={x._id} primary={x.name} secondary={x.department} right={`LWD ${fmtDate(x.last_working_day)}`} />)}
        </Panel>
      </div>
    </>
  )
}
