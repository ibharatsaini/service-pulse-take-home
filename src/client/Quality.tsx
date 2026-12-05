import { defaults, policyOptions, type CleanedUsage, type Policies } from '../shared/usage.js';

const controls = {
  duplicates: { label: 'Exact duplicates', remove: 'Remove repeated rows', keep: 'Keep repeated rows' },
  negative: { label: 'Negative cost', exclude: 'Exclude cost only', absolute: 'Use absolute value' },
  latency: { label: 'Missing latency', skip: 'Keep row, skip latency', drop: 'Drop the row' },
  clash: { label: 'Name clash', exclude: 'Exclude conflicting row', assign: 'Assign when exactly one service is missing' },
} as const;

const keys = Object.keys(policyOptions) as (keyof Policies)[];
export const hasOverrides = (policies: Policies) => keys.some(key => policies[key] !== defaults[key]);

export function Quality({ quality, policies, setPolicy }: {
  quality?: CleanedUsage['quality'];
  policies: Policies;
  setPolicy: <K extends keyof Policies>(key: K, value: string) => void;
}) {
  const descriptions = {
    duplicate: { label: 'Exact duplicates', action: policies.duplicates === 'remove'
      ? 'Kept one copy of each exact row.' : 'Included repeated copies in all applicable metrics.' },
    negative: { label: 'Negative cost', action: policies.negative === 'exclude'
      ? 'Excluded negative cost from spend and cost per 1,000 requests. Kept traffic and latency.'
      : 'Used the absolute cost. Kept traffic and latency.' },
    latency: { label: 'Missing or invalid latency', action: policies.latency === 'skip'
      ? 'Kept affected rows and skipped their unavailable latency values.' : 'Removed affected rows from every metric.' },
    clash: { label: 'Conflicting service names', action: policies.clash === 'exclude'
      ? 'Kept the unambiguous canonical row and excluded conflicting rows.'
      : 'Assigned a conflicting spelling only when one candidate and one missing service shared the date.' },
    order: { label: 'Rows out of date order', action: 'Sorted the cleaned rows by date.' },
    gap: { label: 'Missing service-days', action: 'Left gaps unfilled. Weekday comparisons skip unmatched pairs.' },
    invalid: { label: 'Other invalid data', action: 'Excluded invalid identities or traffic counts. Unavailable costs contribute no spend.' },
  };

  return <details className="panel quality">
    <summary>Data quality{quality ? ' · ' + quality.used + ' of ' + quality.received + ' rows used' : ' and policies'}</summary>
    <div className="quality-body">
      <h2 className="section-title">Cleanup policies</h2>
      <div className="policy-controls">{keys.map(key => {
        const labels = controls[key] as Record<string, string>;
        return <label key={key}>{labels.label}
          <select value={policies[key]} onChange={event => setPolicy(key, event.currentTarget.value)}>
            {policyOptions[key].map(option => <option key={option} value={option}>{labels[option]}</option>)}
          </select>
        </label>;
      })}</div>
      {quality ? <>
        {Object.keys(quality.issues).length === 0 && <p>No data issues found under these policies.</p>}
        <ul className="issue-list">{(Object.keys(descriptions) as (keyof typeof descriptions)[]).map(key => {
          const issue = quality.issues[key];
          if (!issue) return null;
          const { label, action } = descriptions[key];
          return <li key={key}><strong>{label} · {issue.count}</strong><p>{action}</p>
            <p className="examples">{issue.examples.join(' • ')}</p></li>;
        })}</ul>
        {!!quality.reassignments.length && <p><strong>Reassigned rows</strong> · {quality.reassignments.join(' • ')}</p>}
      </> : <p>Issue counts appear when usage data is available.</p>}
    </div>
  </details>;
}
