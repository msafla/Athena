import './fonts.css';
import './styles.css';
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { Gate } from './Gate.tsx';
import { SERVED } from './shelf.ts';

/** A fault in one screen must not leave the learner in front of an empty page. */
class Net extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main>
        <h1>This screen could not be shown</h1>
        <p className="lead">Your progress is intact.</p>
        <button type="button" className="button" onClick={() => { location.hash = ''; location.reload(); }}>Back to the home screen</button>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(<Net>{SERVED ? <Gate><App /></Gate> : <App />}</Net>);
