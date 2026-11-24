import { Link } from 'react-router-dom';
import { Page } from '../components/Layout';

export default function NotFound() {
  return (
    <Page title="Not found">
      <div className="panel center stack" style={{ padding: '32px 18px' }}>
        <div style={{ fontSize: '3rem' }}>🃏</div>
        <h2>That page folded.</h2>
        <p className="muted">The link may be old. Pick a mode to keep going.</p>
        <div className="row center">
          <Link to="/" className="btn primary">
            🎯 Practice
          </Link>
          <Link to="/learn" className="btn">
            📚 Learn
          </Link>
        </div>
      </div>
    </Page>
  );
}
