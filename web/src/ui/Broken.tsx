import { Component, createContext, type ReactNode } from 'react'
import { Title } from './Title.tsx'

/** Retrying in this document keeps drafts even if the browser blocked storage. */
export class Broken extends Component<{ children: ReactNode }, { broken: boolean; retry: boolean }> {
  override state = { broken: false, retry: false }
  static getDerivedStateFromError() { return { broken: true, retry: true } }
  override render() {
    if (!this.state.broken) return <Retrying value={this.state.retry}>{this.props.children}</Retrying>
    return (
      <main className="min-h-screen bg-pale-sky p-4 md:p-12">
        <div className="card grid max-w-[34rem] gap-4">
          <Title lines={['This page', 'did not load']} />
          <p className="m-0" role="alert">Keep this tab open. Try again to reopen your work.</p>
          <button type="button" className="button justify-self-start" onClick={() => this.setState({ broken: false })}>Try again</button>
        </div>
      </main>
    )
  }
}

export const Retrying = createContext(false)
